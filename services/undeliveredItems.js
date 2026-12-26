/** اقلامِ تحویل‌نشده‌ی همه‌ی سفارش‌ها برای مودالِ صفحه‌ی سفارشات پنل. */
import Order from "../models/Order.js";
import { ORDER_LINE_POPULATE, attachOrderLines } from "./userOrderLines.js";
import { deliveryRows, filterDelivery } from "../src/components/admin/users/userOrderReport.js";

/** ردیف‌های DeliveryTable، جدیدترین سفارش اول؛ اگر انبار در دسترس نباشد null. */
export async function undeliveredItems() {
  // سفارشِ «تحویل داده شد» حتی بدون بارکد (سفارش‌های قدیمی) کامل تحویل شده؛ لغوشده هم تحویلی ندارد.
  // ponytail: بدون صفحه‌بندی؛ تعدادِ سفارش‌های باز محدود است. اگر زیاد شد صفحه‌بندی لازم است.
  const orders = await Order.find({ fulfillmentStatus: { $nin: ["DELIVERED", "CANCELED"] } })
    .select("trackingCode user items createdAt")
    .sort({ createdAt: -1, _id: -1 })
    .populate([{ path: "user", select: "name lastName phone" }, ...ORDER_LINE_POPULATE])
    .lean();
  await attachOrderLines(orders, true);

  const rows = deliveryRows(orders);
  // «نامعلوم» نباید به شکلِ «همه تحویل شده‌اند» دیده شود
  if (rows.some((row) => row.status === "unavailable")) return null;
  return filterDelivery(rows, "pending").map(({ order, line, status, quantity }) => ({
    order: { _id: order._id, trackingCode: order.trackingCode, user: order.user },
    line: { name: line.name, image: line.image, variant: line.variant, isSelection: line.isSelection },
    status,
    quantity,
  }));
}
