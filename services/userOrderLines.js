import { lineTracking, trackingQuantities, MANUAL_TRACKING_STATUSES } from "../src/lib/manualTracking.js";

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
      const statuses = [];
      if (unavailable) {
        statuses.push(unavailable);
      } else {
        const records = lineTracking(item, index, nodeId, tracked, used);
        for (const record of records) {
          statuses.push(`${record.trackingId || record.barcode} · ${labels[record.status] || record.status}`);
        }
        const { manualTracking, remainingCount } = trackingQuantities(line, quantity, records.length);
        for (const row of manualTracking) {
          statuses.push(`${row.quantity} عدد بدون کد (دستی) · ${labels[row.status] || row.status}`);
        }
        if (remainingCount) statuses.push(`${remainingCount} عدد بدون کد رهگیری`);
      }
      return {
        name: product?.name || line.selectedProductName || "محصول نامشخص",
        image: product?.mainImage || product?.images?.[0] || null,
        quantity, statuses, isSelection: Boolean(nodeId),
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
