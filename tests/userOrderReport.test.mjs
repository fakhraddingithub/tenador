import test from "node:test";
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { userOrderLines } from "../services/userOrderLines.js";
import { orderPayment, orderWorkbook } from "../src/components/admin/users/userOrderReport.js";

test("settlement uses only the order total and recorded EUR payments", () => {
  const order = { items: [{ priceEUR: 20 }], paymentStatus: "PAID", totalPrice: 1000 };
  assert.equal(orderPayment(order).label, "پرداخت نشده");
  order.paymentsEUR = [{ amount: 150 }, { amount: 50 }];
  const partial = orderPayment(order);
  assert.equal(partial.priceEUR, null);
  assert.equal(partial.paidEUR, 200);
  assert.equal(partial.label, "پرداخت جزئی");
  assert.equal(orderPayment({ ...order, priceEUR: 205 }).partial, true);
  for (const priceEUR of [200, 199]) {
    assert.equal(orderPayment({ ...order, priceEUR, paymentStatus: "UNPAID" }).label, "پرداخت شد");
  }
  assert.equal(orderPayment({ priceEUR: 0.3, paymentsEUR: [{ amount: 0.1 }, { amount: 0.2 }] }).remainingEUR, 0);
});

test("main, manual, flow and used tracking stay separate, including uncovered quantities", () => {
  const order = { items: [
    { product: { name: "A" }, quantity: 3, manualTracking: [{ quantity: 1, status: "DELIVERED" }],
      flowSelections: [{ nodeType: "category", nodeId: "n", selectedProduct: { name: "B" } }] },
    { itemType: "used_product", usedProduct: { _id: "u", name: "C" } },
  ] };
  const lines = userOrderLines(order, [
    { orderItemIndex: 0, trackingId: "T1", status: "IN_TRANSIT" },
    { orderItemIndex: 0, flowNodeId: "n", trackingId: "T2", status: "READY_TO_SHIP" },
  ], [{ usedProductRef: "u", trackingId: "T3", status: "DELIVERED" }]);
  assert.match(lines[0].statuses[0], /T1.*ارسال شده/);
  assert.match(lines[0].statuses[1], /دستی/);
  assert.match(lines[0].statuses[2], /1 عدد بدون/);
  assert.match(lines[1].statuses[0], /T2.*ارسال نشده/);
  assert.match(lines[2].statuses[0], /T3.*تحویل/);
  assert.deepEqual(userOrderLines(order, [], [], "خطا")[0].statuses, ["خطا"]);
});

test("xlsx contains all orders, numeric euro amounts and separate item rows", () => {
  const rows = [null, 250].map((priceEUR, i) => {
    const order = { trackingCode: "00" + i, priceEUR, paymentsEUR: [{ amount: 200 }],
      lines: [{ name: "قلم", quantity: 2, statuses: ["T1"] }] };
    return { order, payment: orderPayment(order), fulfillment: { label: "ارسال شده" } };
  });
  const bytes = XLSX.write(orderWorkbook(XLSX, rows), { type: "buffer", bookType: "xlsx" });
  const book = XLSX.read(bytes);
  const sheet = book.Sheets["سفارش‌ها"];
  assert.equal(sheet.D2.v, "—");
  assert.equal(sheet.D3.v, 250);
  assert.equal(sheet.E2.v, 200);
  assert.equal(sheet.F3.v, 50);
  assert.equal(book.Sheets["اقلام"].A3.v, "001");
  assert.equal(book.Workbook.Views[0].RTL, true);
});
