import { eurPaidByLink, eurSummary } from "../../../../services/orderEurRecalc.js";

export function receiptAmounts(orders) {
  return new Map(orders.map(order => [order._id, eurPaidByLink(order.paymentsEUR, "payment")]));
}

const euroNumber = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
export const formatEuroAmount = amount => amount == null ? "—" : euroNumber.format(amount);

export function orderPayment(order) {
  const summary = eurSummary(order);
  const { paidEUR, remainingEUR } = summary;
  if (paidEUR > 0 && remainingEUR !== null && remainingEUR <= 0) {
    return { ...summary, label: "پرداخت شد", cls: "text-emerald-700 bg-emerald-50" };
  }
  if (paidEUR > 0) {
    return { ...summary, label: "پرداخت جزئی", cls: "text-amber-700 bg-amber-50", partial: true };
  }
  return { ...summary, label: "پرداخت نشده", cls: "text-red-600 bg-red-50" };
}

// The workbook keeps raw tracking rows. The two on-screen tables group units by delivery.
export function itemRows(orders) {
  return orders.flatMap(order => (order.lines || []).flatMap(line =>
    line.parts.map(part => ({ order, line, part }))
  ));
}

export function deliveryRows(orders, filter = "all") {
  return orders.flatMap(order => (order.lines || []).flatMap(line => {
    const quantities = new Map();
    for (const part of line.parts) {
      const status = part.unavailable ? "unavailable" : part.status === "DELIVERED" ? "delivered" : "pending";
      if (filter !== "all" && filter !== status) continue;
      quantities.set(status, (quantities.get(status) || 0) + part.quantity);
    }
    return Array.from(quantities, ([status, quantity]) => ({ order, line, status, quantity }));
  }));
}
