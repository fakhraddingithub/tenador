import { eurPaidByLink } from "../../../../services/orderEurRecalc.js";
import { itemRows } from "./userOrderReport.js";

const methods = { ONLINE: "آنلاین", BANK_RECEIPT: "فیش بانکی", WALLET: "کیف پول", INSTALLMENT: "اقساطی" };
const states = { PAID: "موفق", PENDING: "در انتظار", FAILED: "ناموفق", REJECTED: "رد شده" };
const date = value => value ? new Date(value).toLocaleString("fa-IR", { timeZone: "Asia/Tehran", dateStyle: "short", timeStyle: "short" }) : "—";
const fill = color => ({ type: "pattern", pattern: "solid", fgColor: { argb: "FF" + color } });
const font = (color, bold = false, size = 10) => ({ name: "Tahoma", size, bold, color: { argb: "FF" + color } });
const link = (text, url) => /^https?:\/\//i.test(url) ? { text, hyperlink: url } : text;
const euro = '#,##0.00" €";[Red](#,##0.00" €");0.00" €"';
const toman = '#,##0;[Red](#,##0);0';

function table(book, name, color, owner, subtitle, columns, data) {
  const sheet = book.addWorksheet(name, {
    properties: { tabColor: { argb: "FF" + color } },
    views: [{ rightToLeft: true, showGridLines: false, state: "frozen", ySplit: 5, xSplit: 1 }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "1:5" },
  });
  columns.forEach(([, width], i) => { sheet.getColumn(i + 1).width = width; });
  function banner(row, text, background, foreground, size) {
    sheet.mergeCells(row, 1, row, columns.length);
    const cell = sheet.getCell(row, 1);
    cell.value = text;
    cell.fill = fill(background);
    cell.font = font(foreground, true, size);
    cell.alignment = { horizontal: "right", vertical: "middle", indent: 1, readingOrder: "rtl" };
    sheet.getRow(row).height = size + 14;
  }
  banner(1, "تنادور     /     گزارش مشتری     •     " + owner, "192D42", "FFFFFF", 10);
  banner(2, name, color, "FFFFFF", 14);
  banner(3, subtitle, "EAF0F5", "30465C", 10);
  sheet.getRow(4).height = 6;
  const header = sheet.getRow(5);
  header.values = columns.map(([label]) => label);
  header.height = 30;
  header.eachCell(cell => {
    cell.fill = fill("334B61");
    cell.font = font("FFFFFF", true);
    cell.alignment = { horizontal: "center", vertical: "middle" };
  });
  data.forEach((values, i) => {
    const row = sheet.addRow(values.map(v => v ?? "—"));
    row.height = 36;
    row.eachCell((cell, c) => {
      const [, width, format] = columns[c - 1];
      const value = cell.value;
      const good = ["پرداخت شد", "موفق", "تحویل داده شده"].includes(value);
      const warn = ["در انتظار", "پرداخت جزئی", "نامشخص"].includes(value);
      const bad = ["ناموفق", "رد شده", "پرداخت نشده", "لغو شده"].includes(value);
      cell.fill = fill(good ? "DCFCE7" : warn ? "FEF3C7" : bad ? "FEE2E2" : i % 2 ? "F0F5F9" : "FFFFFF");
      cell.font = font(good ? "166534" : warn ? "92400E" : bad ? "991B1B" : value?.hyperlink ? "0369A1" : "243B52", c === 1 || good || warn || bad);
      if (value?.hyperlink) cell.font = { ...cell.font, underline: true };
      cell.alignment = { horizontal: width >= 35 ? "right" : "center", vertical: "middle", wrapText: true };
      if (format) cell.numFmt = format;
      if (typeof value === "string") row.height = Math.min(400, Math.max(row.height, 16 * Math.ceil(value.length / (width * 0.8))));
    });
  });
  sheet.autoFilter = { from: { row: 5, column: 1 }, to: { row: 5 + data.length, column: columns.length } };
  if (!data.length) banner(6, "موردی ثبت نشده است", "F0F5F9", "475569", 10);
}

export function orderWorkbook(ExcelJS, rows, payments, owner, origin) {
  const book = new ExcelJS.Workbook();
  book.creator = "Tenador";
  const orders = rows.map(r => r.order);
  const items = itemRows(orders);
  const code = o => link(String(o.trackingCode || o._id), origin + "/p-admin/admin-orders/" + o._id);
  const count = orders.reduce((n, o) => n + o.itemCount, 0);
  for (const order of orders) {
    const actual = order.lines?.reduce((n, line) => n + (line.isSelection ? 0 : line.quantity), 0);
    if (!order.lines || actual !== order.itemCount || order.lines.some(line =>
      line.parts.reduce((n, part) => n + part.quantity, 0) !== line.quantity
    )) throw new Error("ITEM_COUNT");
  }
  const byId = new Map(orders.map(o => [o._id, o]));
  const paid = new Map(orders.map(o => [o._id, eurPaidByLink(o.paymentsEUR, "payment")]));
  const orderCol = ["کد سفارش", 25];
  table(book, "اقلام", "116C67", owner,
    `${count} عدد کالای اصلی در ${orders.length} سفارش   •   هر کد رهگیری یک ردیف دارد. اقلام جانبی در قیمت کالای اصلی لحاظ شده‌اند.`,
    [orderCol, ["کالا", 42], ["تعداد", 12], ["وضعیت", 29], ["کد رهگیری کالا", 28], ["نوع ثبت", 18],
      ["مشخصات", 35], ["شناسه کالا", 23], ["نوع قلم", 18], ["فی (تومان)", 21, toman], ["جمع (تومان)", 21, toman], ["تاریخ سفارش", 26]],
    items.map(({ order, line, part }) => [
      code(order), line.name, part.quantity, part.label, part.code,
      part.unavailable ? "در دسترس نیست" : part.code ? "انبار" : part.status ? "دستی" : "ثبت نشده",
      line.variant || "—", line.sku, line.isSelection ? "جانبی" : line.secondHand ? "دست دوم" : "اصلی",
      line.unitPrice, line.unitPrice == null ? null : line.unitPrice * part.quantity, date(order.createdAt || order.orderDate),
    ]));
  table(book, "سفارش‌ها", "28558A", owner,
    `${orders.length} سفارش   •   مانده منفی نشان‌دهنده اضافه‌پرداخت است. خط تیره یعنی مبلغ ثبت نشده است.`,
    [orderCol, ["تاریخ سفارش", 26], ["تعداد اصلی", 16], ["وضعیت سفارش", 24], ["پرداخت یورویی", 23],
      ["مبلغ یورو", 19, euro], ["واریزی یورو", 19, euro], ["مانده یورو", 19, euro], ["روش پرداخت", 20],
      ["جمع اولیه (تومان)", 24, toman], ["تخفیف (تومان)", 22, toman], ["کوپن (تومان)", 21, toman], ["نهایی (تومان)", 23, toman]],
    rows.map(({ order: o, payment: p, fulfillment }) => [
      code(o), date(o.createdAt || o.orderDate), o.itemCount, fulfillment.label, p.label,
      p.priceEUR, p.paidEUR, p.remainingEUR, methods[o.paymentMethod], o.subtotalPrice, o.discountAmount, o.couponDiscount, o.totalPrice,
    ]));
  const maxImages = Math.max(1, ...payments.map(p => p.bankReceipt?.imageUrls?.length || 0));
  table(book, "رسیدها و تراکنش‌ها", "80552E", owner,
    `${payments.length} تراکنش   •   برای مشاهده تصویر روی لینک رسید کلیک کنید. مبلغ یورو فقط برای رسیدهای دارای پیوند ثبت‌شده نمایش داده می‌شود.`,
    [orderCol, ["تاریخ ثبت", 26], ["روش", 19], ["وضعیت", 19], ["مبلغ (تومان)", 21, toman], ["معادل یورو", 20, euro],
      ...Array.from({ length: maxImages }, (_, i) => ["تصویر " + (i + 1), 20]),
      ["کد مرجع", 25], ["درگاه", 18], ["زمان بررسی یا پرداخت", 30], ["علت رد", 36], ["شناسه تراکنش", 33]],
    payments.map(p => [
      code(byId.get(p.order)), date(p.createdAt), methods[p.method], states[p.status], p.amount, paid.get(p.order)?.[p._id],
      ...Array.from({ length: maxImages }, (_, i) => {
        const url = p.bankReceipt?.imageUrls?.[i];
        return url ? link("مشاهده رسید", url) : null;
      }),
      p.onlinePayment?.refId, p.onlinePayment?.gateway, date(p.bankReceipt?.reviewedAt || p.onlinePayment?.paidAt), p.bankReceipt?.rejectReason, p._id,
    ]));
  table(book, "پرداخت‌های یورویی", "60498B", owner,
    "هر پرداخت یورویی یک بار در این برگه آمده است. معادل یورویی رسیدها را دوباره جمع نکنید.",
    [orderCol, ["تاریخ ثبت", 26], ["مبلغ یورو", 21, euro], ["منبع", 23], ["شناسه رسید یا چک", 34], ["یادداشت", 52]],
    orders.flatMap(o => (o.paymentsEUR || []).map(p => [
      code(o), date(p.confirmedAt || p.createdAt), p.amount, p.payment ? "رسید" : p.installmentCheck ? "چک قسط" : "بدون پیوند",
      p.payment || p.installmentCheck, p.note,
    ])));
  return book;
}
