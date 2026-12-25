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

// null = no value was recorded in the column at all (shown as a dash, not as zero).
function sum(values) {
  const known = values.filter(value => value != null);
  return known.length ? Math.round(known.reduce((total, value) => total + Number(value), 0) * 100) / 100 : null;
}

function countBy(values) {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) || 0) + 1);
  return [...counts];
}

// Canceled orders are not a debt, so amounts skip them, like the financial analytics.
export function orderTotals(rows) {
  const active = rows.filter(row => row.order.fulfillmentStatus !== "CANCELED");
  return {
    totalPrice: sum(active.map(row => row.order.totalPrice)),
    priceEUR: sum(active.map(row => row.payment.priceEUR)),
    paidEUR: sum(active.map(row => row.payment.paidEUR)),
    remainingEUR: sum(active.map(row => row.payment.remainingEUR)),
    partial: active.length < rows.length,
    statuses: countBy(rows.map(row => row.order.fulfillmentStatus)),
  };
}

// Only successful payments are money received.
export function paymentTotals(payments, receiptEUR) {
  const paid = payments.filter(payment => payment.status === "PAID");
  return {
    amount: sum(paid.map(payment => payment.amount)),
    amountEUR: sum(paid.map(payment => receiptEUR.get(payment.order)?.[payment._id])),
    partial: paid.length < payments.length,
    statuses: countBy(payments.map(payment => payment.status)),
  };
}

// The workbook keeps raw tracking rows. The two on-screen tables group units by delivery.
export function itemRows(orders) {
  return orders.flatMap(order => (order.lines || []).flatMap(line =>
    line.parts.map(part => ({ order, line, part }))
  ));
}

// An in-transit item (customer rows only) is not delivered yet; an unknown one is in neither filter.
export function filterDelivery(rows, filter) {
  if (filter === "delivered") return rows.filter(row => row.status === "delivered");
  if (filter === "pending") return rows.filter(row => row.status === "pending" || row.status === "inTransit");
  return rows;
}

export function deliveryRows(orders) {
  return orders.flatMap(order => (order.lines || []).flatMap(line => {
    const quantities = new Map();
    for (const part of line.parts) {
      const status = part.unavailable ? "unavailable" : part.status === "DELIVERED" ? "delivered" : "pending";
      quantities.set(status, (quantities.get(status) || 0) + part.quantity);
    }
    return Array.from(quantities, ([status, quantity]) => ({ order, line, status, quantity }));
  }));
}
