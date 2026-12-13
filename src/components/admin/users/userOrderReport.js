import { eurSummary } from "../../../../services/orderEurRecalc.js";

export function orderPayment(order) {
  const summary = eurSummary(order);
  const { paidEUR, remainingEUR } = summary;
  if (remainingEUR !== null && remainingEUR <= 0) {
    return { ...summary, label: "پرداخت شد", cls: "text-emerald-700 bg-emerald-50" };
  }
  if (paidEUR > 0) {
    return { ...summary, label: "پرداخت جزئی", cls: "text-amber-700 bg-amber-50", partial: true };
  }
  return { ...summary, label: "پرداخت نشده", cls: "text-red-600 bg-red-50" };
}

export function itemRows(orders, code = "all", status = "all") {
  return orders.flatMap(order => (order.lines || []).flatMap(line =>
    line.parts.filter(part => {
      if (part.unavailable) return code === "all" && status === "all";
      if (code !== "all" && Boolean(part.code) !== (code === "yes")) return false;
      switch (status) {
        case "all": return true;
        case "unknown": return !part.status && !part.code;
        case "delivered": return part.status === "DELIVERED";
        case "pending": return Boolean(part.status) && part.status !== "DELIVERED";
        case "transit": return ["IN_TRANSIT", "CUSTOMS_HOLD"].includes(part.status);
        case "france":
        case "iran": {
          const country = { FR_WAREHOUSE: "FRANCE", IR_WAREHOUSE: "IRAN" }[part.status]
            || (["READY_TO_SHIP", "RETURNED", "SOLD"].includes(part.status) && part.warehouse);
          return country === status.toUpperCase();
        }
        default: return false;
      }
    }).map(part => ({ order, line, part }))
  ));
}
