import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { orderWorkbook } from "../src/components/admin/users/orderWorkbook.js";
import { userOrderLines } from "../services/userOrderLines.js";
import { orderPayment, itemRows } from "../src/components/admin/users/userOrderReport.js";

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


function sample() {
  const order = {
    _id: "a", trackingCode: "001", itemCount: 5,
    paymentsEUR: [{ amount: 200, payment: "p" }], priceEUR: 250,
    items: [{ product: { name: "کالا" }, quantity: 5, manualTracking: [{ quantity: 2, status: "IR_WAREHOUSE" }] }],
  };
  order.lines = userOrderLines(order, [
    { orderItemIndex: 0, trackingId: "A", status: "DELIVERED" },
    { orderItemIndex: 0, trackingId: "B", status: "IN_TRANSIT" },
  ], []);
  return order;
}

test("both filters apply to the same unit, not sibling quantities", () => {
  const order = sample();
  const count = (code, status) => itemRows([order], code, status).reduce((n, r) => n + r.part.quantity, 0);
  assert.equal(count(), 5);
  assert.equal(count("yes", "iran"), 0);
  assert.equal(count("no", "iran"), 2);
  assert.equal(count("no", "unknown"), 1);
  assert.equal(count("yes", "delivered"), 1);
  assert.equal(count("yes", "transit"), 1);
  assert.equal(count("all", "pending"), 3);
  order.lines = userOrderLines(order, [], [], "قطع ارتباط");
  assert.equal(count("no", "unknown"), 0);
  assert.equal(count(), 5);
  order.lines = userOrderLines(order, [
    { orderItemIndex: 0, trackingId: "T", status: "READY_TO_SHIP", currentWarehouse: { locationType: "FRANCE" } },
    { orderItemIndex: 0, trackingId: "C", status: "CUSTOMS_HOLD" },
  ], []);
  assert.equal(count("yes", "france"), 1);
  assert.equal(count("yes", "transit"), 1);
});

test("xlsx round trip preserves item quantities, RTL layout, receipt links and numeric amounts", async () => {
  const order = sample();
  const rows = [order, { ...order, _id: "b", trackingCode: "002", priceEUR: null, paymentsEUR: [] }]
    .map(o => ({ order: o, payment: orderPayment(o), fulfillment: { label: "ارسال شده" } }));
  const urls = ["https://example.com/1", "https://example.com/2"];
  const payments = [{ _id: "p", order: "a", amount: 123, method: "BANK_RECEIPT", bankReceipt: { imageUrls: urls } }];
  const build = () => orderWorkbook(ExcelJS, rows, payments, "کاربر", "https://example.com");
  const bytes = await build().xlsx.writeBuffer();
  const book = await new ExcelJS.Workbook().xlsx.load(bytes);
  const [items, orders, receipts, euros] = book.worksheets;
  assert.equal(items.name, "اقلام");
  assert.equal(items.rowCount, 13);
  assert.equal(items.getCell("B6").value, "کالا");
  assert.equal(items.getCell("C8").value, 2);
  assert.equal(items.getCell("A6").value.text, "001");
  assert.equal(items.views[0].rightToLeft, true);
  assert.equal(items.views[0].ySplit, 5);
  assert.ok(items.autoFilter);
  assert.equal(orders.getCell("F7").value, "—");
  assert.equal(orders.getCell("H6").value, 50);
  assert.equal(receipts.getCell("F6").value, 200);
  assert.equal(receipts.getCell("H6").value.hyperlink, urls[1]);
  assert.equal(euros.getCell("C6").value, 200);
  order.lines = [];
  assert.throws(build, /ITEM_COUNT/);
});
