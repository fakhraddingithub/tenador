import { lineTracking, trackingQuantities, MANUAL_TRACKING_STATUSES } from "../src/lib/manualTracking.js";
import { connectWarehouseDB, getItemTrackingModel, getUsedItemTrackingModel, getWarehouseModel } from "../src/lib/warehouseDb.js";

// محصولِ حذف‌شده شناسه‌اش را نگه می‌دارد تا بارکدهایش هنوز پیدا شوند.
const transform = (doc, id) => doc || (id ? { _id: id } : null);
export const ORDER_LINE_POPULATE = [
  { path: "items.product", select: "name mainImage sku", transform },
  { path: "items.usedProduct", select: "name images sku warehouseTrackingId assignedBarcode assignedTrackingCode", transform },
  { path: "items.flowSelections.selectedProduct", select: "name mainImage sku", transform },
];

const labels = {
  ...MANUAL_TRACKING_STATUSES,
  SOLD: "فروخته شده",
  READY_TO_SHIP: "آماده ارسال (هنوز ارسال نشده)",
  IN_TRANSIT: "ارسال شده، در مسیر",
};

export function userOrderLines(order, tracked, used, unavailable) {
  return order.items.flatMap((item, index) => {
    const secondHand = item.itemType === "used_product";
    function describe(line, product, quantity, nodeId) {
      const parts = [];
      function add(quantity, status, code, warehouse) {
        const label = labels[status] || status || "نامشخص";
        const text = code ? `${code} · ${label}` :
          `${quantity} عدد بدون کد رهگیری${status ? " (دستی) · " + label : ""}`;
        parts.push({ quantity, status, code, label, text, warehouse });
      }
      if (unavailable) {
        parts.push({ quantity, unavailable: true, text: unavailable, label: unavailable });
      } else {
        const records = lineTracking(item, index, nodeId, tracked, used);
        for (const record of records) {
          add(1, record.status, record.trackingId || record.barcode, record.currentWarehouse?.locationType);
        }
        const { manualTracking, remainingCount } = trackingQuantities(line, quantity, records.length);
        for (const row of manualTracking) add(row.quantity, row.status);
        if (remainingCount) add(remainingCount, null);
      }
      return {
        name: product?.name || line.selectedProductName || "محصول نامشخص",
        image: product?.mainImage || product?.images?.[0] || null,
        sku: product?.sku,
        variant: line.selectedVariantLabel || (line.variantSnapshot || [])
          .map(v => [v?.label || v?.name, v?.units ? Object.values(v.units).filter(Boolean).join("، ") : v?.value]
            .filter(Boolean).join(" ")).join("، "),
        unitPrice: line.unitPrice,
        secondHand: !nodeId && secondHand,
        quantity, parts, statuses: parts.map(p => p.text), isSelection: Boolean(nodeId),
      };
    }
    return [
      describe(item, secondHand ? item.usedProduct : item.product, secondHand ? 1 : item.quantity, null),
      ...(item.flowSelections || [])
        .filter(s => s.nodeType === "category" && s.selectedProduct)
        .map(s => describe(s, s.selectedProduct, item.quantity, s.nodeId)),
    ];
  });
}

/** روی هر سفارش `lines` می‌گذارد؛ سفارش‌ها باید با ORDER_LINE_POPULATE خوانده شده باشند. */
export async function attachOrderLines(orders, canTrack) {
  if (!orders.length) return;
  const byOrder = new Map();
  let used = [];
  let unavailable = canTrack ? null : "دسترسی به رهگیری ندارید";
  if (canTrack) {
    try {
      const db = await connectWarehouseDB();
      const ids = orders.map(o => String(o._id));
      const usedIds = orders.flatMap(o => o.items
        .filter(i => i.usedProduct).map(i => String(i.usedProduct._id)));
      const warehouse = { path: "currentWarehouse", model: getWarehouseModel(db), select: "locationType" };
      const [records, usedRecords] = await Promise.all([
        getItemTrackingModel(db).find({ tenadorOrderId: { $in: ids } })
          .select("tenadorOrderId status trackingId barcode productRef variantRef orderItemIndex flowNodeId currentWarehouse").populate(warehouse).lean(),
        usedIds.length ? getUsedItemTrackingModel(db).find({ usedProductRef: { $in: usedIds } })
          .select("usedProductRef trackingId status currentWarehouse").populate(warehouse).lean() : [],
      ]);
      used = usedRecords;
      for (const record of records) {
        if (!byOrder.has(record.tenadorOrderId)) byOrder.set(record.tenadorOrderId, []);
        byOrder.get(record.tenadorOrderId).push(record);
      }
    } catch (error) {
      console.error("[user orders] warehouse", error);
      unavailable = "وضعیت رهگیری در دسترس نیست";
    }
  }
  for (const order of orders) {
    order.lines = userOrderLines(order, byOrder.get(String(order._id)) || [], used, unavailable);
  }
}
