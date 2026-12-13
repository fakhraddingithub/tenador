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

export function orderWorkbook(XLSX, rows) {
  const book = XLSX.utils.book_new();
  book.Workbook = { Views: [{ RTL: true }] };
  function sheet(name, data, widths, euroColumns = []) {
    const ws = XLSX.utils.aoa_to_sheet(data);
    ws["!cols"] = widths.map(wch => ({ wch }));
    ws["!autofilter"] = { ref: ws["!ref"] };
    for (let r = 1; r < data.length; r++) {
      for (const c of euroColumns) {
        const cell = ws[XLSX.utils.encode_cell({ r, c })];
        if (cell?.t === "n") cell.z = '#,##0.00" €"';
      }
    }
    XLSX.utils.book_append_sheet(book, ws, name);
  }
  sheet("سفارش‌ها", [
    ["کد سفارش", "تاریخ", "مبلغ (تومان)", "مبلغ (یورو)", "پرداختی (یورو)", "مانده (یورو)", "وضعیت پرداخت", "وضعیت سفارش"],
    ...rows.map(({ order, date, payment, fulfillment }) => [
      order.trackingCode || order._id, date, order.totalPrice, payment.priceEUR ?? "—",
      payment.paidEUR ?? "—", payment.remainingEUR ?? "—", payment.label, fulfillment.label,
    ]),
  ], [26, 18, 22, 18, 20, 18, 22, 24], [3, 4, 5]);
  sheet("اقلام", [
    ["کد سفارش", "نوع قلم", "نام محصول", "تعداد", "کد و وضعیت رهگیری"],
    ...rows.flatMap(({ order }) => (order.lines || []).map(line => [
      order.trackingCode || order._id, line.isSelection ? "انتخاب فرایند" : "اصلی",
      line.name, line.quantity, line.statuses.join("  |  "),
    ])),
  ], [26, 20, 55, 12, 85]);
  return book;
}
