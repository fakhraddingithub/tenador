// Exercise the actual list and prev/next routes' MongoDB pipelines against an isolated database.
// Auth and connection setup are stubbed; no project database is accessed.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import * as search from "../src/lib/search.js";

let server, route, neighborsRoute, buyer, product;
let denied = null;
const User = mongoose.model("User", new mongoose.Schema({ name: String, lastName: String, phone: String, email: String, password: String }));
const Product = mongoose.model("Product", new mongoose.Schema({ name: String, mainImage: String, sku: String }));
mongoose.model("Payment", new mongoose.Schema({}, { strict: false }));
const { default: Order } = await import("../models/Order.js");

async function get(searchTerm, extra = {}) {
  return route.GET({ url: `http://localhost/api/admin/orders?${new URLSearchParams({ search: searchTerm, ...extra })}` });
}

before(async () => {
  server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri());
  const context = vm.createContext({ console, URL });
  const deps = {
    "base/models/registerModels": {},
    "base/models/Order": { default: Order },
    "base/configs/db": { default: async () => {} },
    "@/lib/search": search,
    "@/lib/requireAdminPermission": { default: async () => ({ denied }) },
    "next/server": { NextResponse: { json: (body, options = {}) => ({ body, status: options.status || 200 }) } },
    mongoose: { default: mongoose },
    // only used by POST (see adminOrderCreate.test.mjs)
    "@/lib/adminAuditScope": { markAuditHandled() {} },
    "base/models/User": { default: User },
    "base/services/priceEngine": { computeCartPrice() {} },
    "base/services/placeOrder": { placeOrder() {} },
    "base/services/adminOrderItemFlow": { validateAdminOrderLine() {}, mapAdminFlowSelection() {} },
  };
  const load = async (path) => {
    const mod = new vm.SourceTextModule(await readFile(new URL(path, import.meta.url), "utf8"), { context });
    await mod.link((name) => {
      assert.ok(deps[name], `Missing dependency: ${name}`);
      return new vm.SyntheticModule(Object.keys(deps[name]), function () {
        for (const [key, value] of Object.entries(deps[name])) this.setExport(key, value);
      }, { context });
    });
    await mod.evaluate();
    return mod.namespace;
  };
  deps["base/services/adminOrderList"] = await load("../services/adminOrderList.js");
  route = await load("../src/app/api/admin/orders/route.js");
  neighborsRoute = await load("../src/app/api/admin/orders/[orderId]/neighbors/route.js");
  buyer = await User.create({ name: "علی", lastName: "کریمی", phone: "09123456789", email: "ali.karimi+shop@example.com", password: "private" });
  product = await Product.create({ name: "راکت تست", sku: "RACKET-1" });
  const base = { user: buyer._id, items: [{ product: product._id, quantity: 1, unitPrice: 1000 }], subtotalPrice: 1000, totalPrice: 1000, paymentMethod: "BANK_RECEIPT", fulfillmentStatus: "WAITING" };
  await Order.create({ ...base, trackingCode: "123456789", paymentStatus: "PAID" });
  await Order.create({ ...base, user: new mongoose.Types.ObjectId(), trackingCode: "987654321" });
  for (let i = 0; i < 6; i++) {
    await Order.create({ ...base, trackingCode: `55500000${i}`, paymentStatus: "UNPAID" });
  }
}, { timeout: 180000 });

after(async () => {
  await mongoose.disconnect();
  await server?.stop();
});

test("tracking code, buyer name, phone and email return matching orders", async (t) => {
  for (const term of ["123456789", "۱۲۳۴۵۶۷۸۹", "١٢٣٤٥٦٧٨٩", "علی کریمی", "كريمي علي", "09123456789", "۰۹۱۲۳۴۵۶۷۸۹", "ali.karimi+shop@example.com", "ALI.KARIMI", "علی ۱۲۳۴۵۶۷۸۹"]) {
    await t.test(term, async () => {
      const result = await get(term, { paymentStatus: "PAID" });
      assert.equal(result.status, 200);
      assert.equal(result.body.pagination.total, 1);
      const [order] = result.body.orders;
      assert.equal(order.trackingCode, "123456789");
      assert.equal(order.user.name, "علی");
      assert.equal(order.user.password, undefined);
      assert.equal(order.items[0].product.name, product.name);
    });
  }
});

test("tracking searches preserve orders whose buyer no longer exists", async () => {
  const result = await get("987654321");
  assert.equal(result.status, 200);
  assert.equal(result.body.pagination.total, 1);
  assert.equal(result.body.orders[0].user, null);
});

test("search combines status filters and paginates with accurate totals", async () => {
  const result = await get("کریمی", { paymentStatus: "UNPAID", fulfillmentStatus: "WAITING", paymentMethod: "BANK_RECEIPT", limit: "5", page: "2" });
  assert.equal(result.status, 200);
  assert.equal(result.body.pagination.total, 6);
  assert.equal(result.body.pagination.totalPages, 2);
  assert.equal(result.body.orders.length, 1);
  const first = await get("کریمی", { paymentStatus: "UNPAID", limit: "5" });
  assert.equal(first.body.orders.length, 5);
  assert.ok(!first.body.orders.some((o) => String(o._id) === String(result.body.orders[0]._id)));
});

test("nonmatching and special-character queries do not fail", async () => {
  for (const term of ["missing@example.net", "[.*]نام‌ناموجود"]) {
    const result = await get(term);
    assert.equal(result.status, 200);
    assert.equal(result.body.pagination.total, 0);
    assert.equal(result.body.orders.length, 0);
  }
});

test("empty search still populates the ordinary order list", async () => {
  const result = await get("", { paymentStatus: "PAID" });
  assert.equal(result.status, 200);
  assert.equal(result.body.pagination.total, 1);
  assert.equal(result.body.orders[0].user.name, "علی");
  assert.equal(result.body.orders[0].items[0].product.name, product.name);
});

test("search respects admin authorization", async () => {
  denied = { status: 403 };
  try {
    assert.equal((await get("123456789")).status, 403);
  } finally {
    denied = null;
  }
});

/* ─── «قبلی / بعدی» صفحه‌ی سفارش ─── */

const neighbors = (id, params = {}) => neighborsRoute.GET(
  { url: `http://localhost/api/admin/orders/${id}/neighbors?${new URLSearchParams(params)}` },
  { params: Promise.resolve({ orderId: String(id) }) }
);
const ids = (orders) => orders.map((o) => String(o._id));

// Walks the whole list with «بعدی», then back with «قبلی».
async function walk(start, params) {
  const down = [String(start)];
  for (let next; (next = (await neighbors(down.at(-1), params)).body.next);) down.push(String(next._id));
  const up = [down.at(-1)];
  for (let previous; (previous = (await neighbors(up.at(-1), params)).body.previous);) up.push(String(previous._id));
  return { down, up: up.reverse() };
}

test("prev/next follows exactly the list it was opened from", async (t) => {
  // identical timestamps: only the _id tiebreaker keeps these in the list's order
  const tied = await Order.find({ paymentStatus: "UNPAID" }).limit(3).distinct("_id");
  await Order.collection.updateMany({ _id: { $in: tied } }, { $set: { createdAt: new Date("2026-01-01") } });

  for (const params of [
    {},
    { paymentStatus: "UNPAID" },
    { paymentStatus: "all", fulfillmentStatus: "WAITING", paymentMethod: "BANK_RECEIPT" },
    { search: "کریمی" },
    { search: "کریمی", paymentStatus: "UNPAID" },
  ]) {
    await t.test(JSON.stringify(params), async () => {
      const list = ids((await get("", { limit: "50", ...params })).body.orders);
      assert.ok(list.length > 1);
      const { down, up } = await walk(list[0], params);
      assert.deepEqual(down, list);
      assert.deepEqual(up, list);
    });
  }
});

test("opened from a user page, prev/next stays inside that user's orders", async () => {
  const mine = ids(await Order.find({ user: buyer._id }).sort({ createdAt: -1, _id: -1 }).lean());
  assert.ok(mine.length < await Order.countDocuments());
  const { down, up } = await walk(mine[0], { from: "user" });
  assert.deepEqual(down, mine);
  assert.deepEqual(up, mine);

  const other = await Order.findOne({ trackingCode: "987654321" });
  const alone = (await neighbors(other._id, { from: "user" })).body;
  assert.equal(alone.previous, null);
  assert.equal(alone.next, null);
});

test("an order that left the filter keeps its place in it", async () => {
  const params = { paymentStatus: "UNPAID", search: "کریمی" };
  const list = ids((await get("", { limit: "50", ...params })).body.orders);
  await Order.collection.updateOne({ _id: new mongoose.Types.ObjectId(list[2]) }, { $set: { paymentStatus: "PAID" } });
  const { body } = await neighbors(list[2], params);
  assert.equal(String(body.previous._id), list[1]);
  assert.equal(String(body.next._id), list[3]);
  assert.ok(body.next.trackingCode);
  assert.equal(body.next.userObj, undefined);
});

test("prev/next rejects bad ids, missing orders and unauthorized admins", async () => {
  assert.equal((await neighbors("nope")).status, 400);
  assert.equal((await neighbors(new mongoose.Types.ObjectId())).status, 404);
  denied = { status: 403 };
  try {
    assert.equal((await neighbors(product._id)).status, 403);
  } finally {
    denied = null;
  }
});
