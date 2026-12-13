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
