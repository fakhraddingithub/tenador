// Admin registers a bank receipt on an order: the real route → real Order/Payment schemas on
// a replica set, then the real approve route on the receipt it created (the page opens that
// modal right after). Run: npm run test:admin-order-receipt
import test, { before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";

process.env.IMAGEKIT_URL_ENDPOINT = "https://ik.imagekit.io/tenador";
const { default: Order } = await import("../models/Order.js");
const { default: Payment } = await import("../models/Payment.js");
const { default: Installment } = await import("../models/Installment.js");
const receiptImages = await import("../src/lib/receiptImages.js");

let server, route, approve, denied, permissions;

async function load(path, deps) {
  const context = vm.createContext({ console: { ...console, error() {}, warn() {} }, Date, URL, process });
  const modules = new Map();
  const dependency = async (name) => {
    if (modules.has(name)) return modules.get(name);
    if (!deps[name]) throw new Error(`Missing dependency: ${name}`);
    const m = new vm.SyntheticModule(Object.keys(deps[name]), function () {
      for (const [key, value] of Object.entries(deps[name])) this.setExport(key, value);
    }, { context });
    modules.set(name, m);
    await m.link(() => {});
    await m.evaluate();
    return m;
  };
  const source = new vm.SourceTextModule(await readFile(new URL(path, import.meta.url), "utf8"), { context, importModuleDynamically: dependency });
  await source.link(dependency);
  await source.evaluate();
  return source.namespace;
}

before(async () => {
  server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(server.getUri(), { dbName: "admin-order-receipt" });
  await Promise.all([Order.createCollection(), Payment.createCollection()]);
  const deps = {
    mongoose: { default: mongoose },
    "next/server": { NextResponse: { json: (body, options = {}) => ({ body: JSON.parse(JSON.stringify(body)), status: options.status || 200 }) } },
    "base/configs/db": { default: async () => {} },
    "base/models/registerModels": {},
    "base/models/Order": { default: Order },
    "base/models/Payment": { default: Payment },
    "base/models/Installment": { default: Installment },
    "@/lib/receiptImages": receiptImages,
    "@/lib/revalidate": { revalidateContent() {} },
    "@/lib/requireAdminPermission": { default: async (permission) => {
      permissions.push(permission);
      return { denied, actor: { userId: new mongoose.Types.ObjectId() } };
    } },
    "base/services/coachWallet.service": { grantAutomaticCoachCredit: async () => {} },
    "base/services/notificationService": { notifyNewPayment: async () => {} },
    "@/lib/usedProductOrderStatus": { markOrderUsedProductsSold: async () => 0 },
  };
  route = await load("../src/app/api/admin/orders/[orderId]/payments/route.js", deps);
  approve = await load("../src/app/api/admin/payments/[id]/approve/route.js", deps);
}, { timeout: 180000 });

beforeEach(async () => {
  denied = null;
  permissions = [];
  await Promise.all([Order.deleteMany({}), Payment.deleteMany({}), Installment.deleteMany({})]);
});
after(async () => { await mongoose.disconnect(); await server?.stop(); });

const IMG = "https://ik.imagekit.io/tenador/receipts/a.png";
const makeOrder = (extra = {}) => Order.create({
  user: new mongoose.Types.ObjectId(), paymentMethod: "BANK_RECEIPT", subtotalPrice: 500000, totalPrice: 500000,
  items: [{ product: new mongoose.Types.ObjectId(), quantity: 1, unitPrice: 500000 }], ...extra,
});
const post = (orderId, body) => route.POST({ json: async () => body }, { params: Promise.resolve({ orderId: String(orderId) }) });

async function fixture(images = [IMG]) {
  const order = await makeOrder();
  const { body: { payment } } = await post(order._id, { receiptImageUrls: images });
  const remove = (changes = {}, orderId = order._id) => route.DELETE({ json: async () => ({
    paymentId: payment._id, amount: payment.amount, index: 0, images, status: "PENDING", action: "deleteReceipt",
    confirmImage: true, confirmReceipt: true, ...changes,
  }) }, { params: Promise.resolve({ orderId: String(orderId) }) });
  return { order, payment, remove, read: () => Payment.findById(payment._id).lean() };
}

test("deletes just one selected occurrence and refuses stale or unconfirmed actions", async () => {
  const images = [IMG, IMG + "?b", IMG, IMG + "?d", IMG + "?e"];
  const { remove, read } = await fixture(images);
  const request = { action: "image", index: 2, confirmReceipt: false };
  assert.equal((await remove({ ...request, confirmImage: false })).status, 400);
  assert.equal((await remove(request, new mongoose.Types.ObjectId())).status, 404);
  assert.equal((await remove(request)).status, 200);
  assert.equal((await remove(request)).status, 409);
  assert.deepEqual((await read()).bankReceipt.imageUrls, images.filter((_, i) => i !== 2));
  assert.equal(permissions.at(-1), "payments.edit");
});

test("last pending image requires both confirmations and removes only its receipt, preserving EUR", async () => {
  const { order, payment, remove, read } = await fixture();
  const other = await post(order._id, { receiptImageUrls: [IMG] });
  await Order.updateOne({ _id: order._id }, { $push: { paymentsEUR: { amount: 10, payment: payment._id } } });
  assert.equal((await remove({ confirmReceipt: false })).status, 400);
  assert.equal((await remove({ amount: 1 })).status, 409);
  assert.deepEqual((await read()).bankReceipt.imageUrls, [IMG]);
  const res = await remove();
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(await read(), null);
  const saved = await Order.findById(order._id).lean();
  assert.deepEqual(saved.payments.map(String), [other.body.payment._id]);
  assert.equal(saved.paymentsEUR[0].amount, 10);
  assert.ok(!saved.paymentsEUR[0].payment);
});

test("an approval during confirmation blocks stale deletion and preserves the settled receipt", async () => {
  const { order, payment, remove, read } = await fixture();
  await approve.POST({ json: async () => ({ confirmedAmount: 500000 }) }, { params: { id: payment._id } });
  assert.equal((await remove()).status, 409);
  assert.equal((await remove({ status: "PAID", action: "keepReceipt", confirmReceipt: false })).status, 200);
  const saved = await read();
  assert.equal(saved.status, "PAID");
  assert.equal(saved.amount, 500000);
  assert.deepEqual(saved.bankReceipt.imageUrls, []);
  assert.equal((await Order.findById(order._id)).paymentStatus, "PAID");
});

test("unapproved installment down payments must retain one image", async () => {
  const { order, payment, remove, read } = await fixture([IMG, IMG]);
  await Installment.collection.insertOne({ order: order._id, downPayment: new mongoose.Types.ObjectId(payment._id) });
  assert.equal((await remove({ action: "image" })).status, 200);
  assert.equal((await remove({ images: [IMG] })).status, 409);
  assert.deepEqual((await read()).bankReceipt.imageUrls, [IMG]);
});

test("legacy approved image cannot reappear and access denial leaves it untouched", async () => {
  const { payment, remove, read } = await fixture();
  await Payment.collection.updateOne({ _id: new mongoose.Types.ObjectId(payment._id) },
    { $set: { bankReceipt: { imageUrl: IMG, reviewStatus: "APPROVED" } } });
  denied = { status: 403 };
  assert.equal((await remove()).status, 403);
  denied = null;
  assert.equal((await remove()).status, 409);
  assert.equal((await remove({ action: "keepReceipt" })).status, 200);
  assert.deepEqual(receiptImages.receiptImages((await read()).bankReceipt), []);
});

test("creates a pending receipt for the remaining amount, linked to the order", async () => {
  const order = await makeOrder();
  await Payment.create({ order: order._id, method: "WALLET", amount: 100000, status: "PAID" }).then((p) =>
    Order.updateOne({ _id: order._id }, { $push: { payments: p._id } }));

  const res = await post(order._id, { receiptImageUrls: [IMG] });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.deepEqual(permissions, ["payments.approve"]);

  const payment = await Payment.findById(res.body.payment._id).lean();
  assert.equal(payment.method, "BANK_RECEIPT");
  assert.equal(payment.status, "PENDING");
  assert.equal(payment.amount, 400000);
  assert.deepEqual(payment.bankReceipt.imageUrls, [IMG]);
  assert.equal(payment.bankReceipt.reviewStatus, "PENDING");
  assert.ok(payment.meta.createdByAdmin);

  const saved = await Order.findById(order._id).lean();
  assert.equal(saved.payments.length, 2);
  assert.equal(saved.paymentStatus, "UNPAID", "registering a receipt changes no order status");
});

test("then the existing approve route settles the order", async () => {
  const order = await makeOrder();
  const res = await post(order._id, { receiptImageUrls: [IMG, IMG] });
  const out = await approve.POST({ json: async () => ({ confirmedAmount: 500000 }) }, { params: Promise.resolve({ id: res.body.payment._id }) });
  assert.equal(out.status, 200, JSON.stringify(out.body));
  const saved = await Order.findById(order._id).lean();
  assert.equal(saved.paymentStatus, "PAID");
  assert.equal(saved.fulfillmentStatus, "PROCESSING");
});

test("refuses bad input and writes nothing", async () => {
  const order = await makeOrder();
  const cases = [
    [{}, 400], [{ receiptImageUrls: [] }, 400],
    [{ receiptImageUrls: Array(6).fill(IMG) }, 400],
    [{ receiptImageUrls: ["https://evil.example/a.png"] }, 400],
    [{ receiptImageUrls: ["http://ik.imagekit.io/tenador/a.png"] }, 400],
  ];
  for (const [body, status] of cases) assert.equal((await post(order._id, body)).status, status, JSON.stringify(body));
  assert.equal((await post("nope", { receiptImageUrls: [IMG] })).status, 400);
  assert.equal((await post(new mongoose.Types.ObjectId(), { receiptImageUrls: [IMG] })).status, 404);
  assert.equal(await Payment.countDocuments(), 0);
});

test("refuses canceled, paid and fully covered orders", async () => {
  const canceled = await makeOrder({ fulfillmentStatus: "CANCELED" });
  assert.equal((await post(canceled._id, { receiptImageUrls: [IMG] })).status, 409);
  const paid = await makeOrder({ paymentStatus: "PAID" });
  assert.equal((await post(paid._id, { receiptImageUrls: [IMG] })).status, 400);
  const covered = await makeOrder({ paymentStatus: "PARTIALLY_PAID" });
  await Payment.create({ order: covered._id, method: "WALLET", amount: 500000, status: "PAID" });
  assert.equal((await post(covered._id, { receiptImageUrls: [IMG] })).status, 400);
  assert.equal(await Payment.countDocuments({ method: "BANK_RECEIPT" }), 0);
});

test("a denied gate stops before anything runs", async () => {
  const order = await makeOrder();
  denied = { body: { message: "forbidden" }, status: 403 };
  assert.equal((await post(order._id, { receiptImageUrls: [IMG] })).status, 403);
  assert.equal(await Payment.countDocuments(), 0);
});
