/**
 * وضعیت ارسالِ هر قلم برای داشبورد مشتری: چند عدد تحویل شده و چند عدد در مسیر است.
 * بقیه‌ی وضعیت‌های انبار برای مشتری «هنوز اتفاقی نیفتاده» حساب می‌شوند.
 */
import { lineTracking } from "../src/lib/manualTracking.js";
import { connectWarehouseDB, getItemTrackingModel, getUsedItemTrackingModel } from "../src/lib/warehouseDb.js";

const IN_TRANSIT = new Set(["IN_TRANSIT", "CUSTOMS_HOLD"]);
const WAREHOUSE_TIMEOUT = 4000;

// تأیید پرداخت، سفارش را از WAITING خارج می‌کند؛ پس WAITING یعنی هنوز تأیید نشده.
const isConfirmed = (order) => !["WAITING", "CANCELED"].includes(order.fulfillmentStatus);

/** روی هر قلم و هر محصولِ انتخاب‌شده در فرایند، `delivery` می‌گذارد (اگر چیزی برای گفتن باشد). */
export function setOrderDelivery(order, tracked = [], used = []) {
  if (!isConfirmed(order)) return;
  for (const [index, item] of order.items.entries()) {
    const quantity = item.itemType === "used_product" ? 1 : item.quantity;
    const set = (line, nodeId) => {
      let delivered = 0;
      let inTransit = 0;
      const add = (status, count) => {
        if (status === "DELIVERED") delivered += count;
        else if (IN_TRANSIT.has(status)) inTransit += count;
      };
      // سفارشی که کامل تحویل شده، حتی بدون بارکد (سفارش‌های قدیمی)، همه‌ی اقلامش تحویل شده است.
      if (order.fulfillmentStatus === "DELIVERED") add("DELIVERED", quantity);
      else {
        for (const record of lineTracking(item, index, nodeId, tracked, used)) add(record.status, 1);
        for (const row of line.manualTracking || []) add(row.status, row.quantity);
      }
      // بارکدهای قدیمیِ بدون شماره‌ی ردیف ممکن است به دو ردیفِ یکسان بخورند.
      delivered = Math.min(delivered, quantity);
      inTransit = Math.min(inTransit, quantity - delivered);
      if (delivered || inTransit) line.delivery = { quantity, delivered, inTransit };
    };
    set(item, null);
    for (const selection of item.flowSelections || []) {
      if (selection.nodeType === "category" && selection.selectedProduct) set(selection, selection.nodeId);
    }
  }
}

async function loadTracking(orders) {
  const conn = await connectWarehouseDB();
  const usedIds = orders.flatMap((order) => order.items
    .filter((item) => item.usedProduct)
    .map((item) => String(item.usedProduct._id || item.usedProduct)));
  return Promise.all([
    getItemTrackingModel(conn).find({ tenadorOrderId: { $in: orders.map((order) => String(order._id)) } })
      .select("tenadorOrderId status productRef variantRef orderItemIndex flowNodeId trackingId barcode").lean(),
    usedIds.length
      ? getUsedItemTrackingModel(conn).find({ usedProductRef: { $in: usedIds } }).select("usedProductRef status").lean()
      : [],
  ]);
}

/**
 * قطعیِ انبار نباید لیست سفارش‌ها را خراب یا معطل کند؛ آن‌وقت وضعیت‌ها نوشته نمی‌شوند و
 * `deliveryUnavailable` می‌ماند تا جدولِ سفارش‌ها «نامعلوم» را «تحویل نشده» نشان ندهد.
 */
export async function attachOrderDelivery(orders) {
  const open = orders.filter((order) => isConfirmed(order) && order.fulfillmentStatus !== "DELIVERED");
  orders.filter((order) => order.fulfillmentStatus === "DELIVERED").forEach((order) => setOrderDelivery(order));
  if (!open.length) return;

  let timer;
  try {
    const [tracked, used] = await Promise.race([
      loadTracking(open),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("warehouse timeout")), WAREHOUSE_TIMEOUT);
      }),
    ]);
    for (const order of open) {
      setOrderDelivery(order, tracked.filter((t) => t.tenadorOrderId === String(order._id)), used);
    }
  } catch (error) {
    console.error("[order delivery] warehouse", error?.message);
    for (const order of open) order.deliveryUnavailable = true;
  } finally {
    clearTimeout(timer);
  }
}
