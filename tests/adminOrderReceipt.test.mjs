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
  await Promise.all([Order.deleteMany({}), Payment.deleteMany({})]);
});
after(async () => { await mongoose.disconnect(); await server?.stop(); });

const IMG = "https://ik.imagekit.io/tenador/receipts/a.png";
const makeOrder = (extra = {}) => Order.create({
  user: new mongoose.Types.ObjectId(), paymentMethod: "BANK_RECEIPT", subtotalPrice: 500000, totalPrice: 500000,
  items: [{ product: new mongoose.Types.ObjectId(), quantity: 1, unitPrice: 500000 }], ...extra,
});
const post = (orderId, body) => route.POST({ json: async () => body }, { params: Promise.resolve({ orderId: String(orderId) }) });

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
