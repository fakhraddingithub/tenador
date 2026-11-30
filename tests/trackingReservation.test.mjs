// قاعده‌ی رزرو انبار برای هر دو نوع کالا، روی MongoDB واقعی (in-memory).
// npm run test:tracking-reservation
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import * as warehouse from "../src/lib/warehouseDb.js";

const oid = () => new mongoose.Types.ObjectId();
let server, conn, Tracking, UsedTracking, R;

before(async () => {
  server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  conn = await mongoose.createConnection(server.getUri(), { dbName: "reservation-test" }).asPromise();
  Tracking = warehouse.getItemTrackingModel(conn);
  UsedTracking = warehouse.getUsedItemTrackingModel(conn);
  await Promise.all([Tracking.createCollection(), UsedTracking.createCollection()]);
  const context = vm.createContext({ console });
  const mod = new vm.SourceTextModule(
    await readFile(new URL("../src/lib/trackingReservation.js", import.meta.url), "utf8"),
    { context },
  );
  await mod.link(() => new vm.SyntheticModule(["connectWarehouseDB", "getUsedItemTrackingModel"], function () {
    this.setExport("connectWarehouseDB", async () => conn);
    this.setExport("getUsedItemTrackingModel", warehouse.getUsedItemTrackingModel);
  }, { context }));
  await mod.evaluate();
  R = mod.namespace;
}, { timeout: 180000 });

beforeEach(async () => {
  await Promise.all([
    Tracking.deleteMany({}),
    UsedTracking.deleteMany({}),
    conn.collection("reservationsets").deleteMany({}),
  ]);
});

after(async () => {
  await conn?.close();
  await server?.stop();
});

const SET = oid();
const RESERVED = "این کد رهگیری در مجموعه‌ی «فروش ویژه» رزرو شده و قابل اختصاص به سفارش نیست";

async function item(extra = {}) {
  const code = String(oid());
  const doc = await Tracking.create({
    productRef: oid(), trackingId: code, barcode: `B-${code}`, currentWarehouse: oid(),
    tenadorOrderId: extra.tenadorOrderId ?? null,
  });
  // reservationSet را سیستم انبار می‌نویسد؛ تست هم مستقیم روی کالکشن می‌نویسد
  if ("reservationSet" in extra) {
    await Tracking.collection.updateOne({ _id: doc._id }, { $set: { reservationSet: extra.reservationSet } });
  }
  return Tracking.collection.findOne({ _id: doc._id });
}
const claim = (doc, orderId, opts) => R.claimTracking(conn, Tracking, doc._id, {
  $set: { tenadorOrderId: orderId, relatedOrder: oid() },
  $push: { history: { status: "IR_WAREHOUSE", locationName: "سفارش پنل ادمین تنادور", note: "اختصاص به سفارش X", createdAt: new Date() } },
}, opts);
const raw = (doc) => Tracking.collection.findOne({ _id: doc._id });

test("regular item, free (field missing / null): assigned with exactly one history entry", async () => {
  for (const extra of [{}, { reservationSet: null }]) {
    const doc = await item(extra);
    assert.equal(await claim(doc, "order-1"), null);
    const saved = await raw(doc);
    assert.equal(saved.tenadorOrderId, "order-1");
    assert.equal(saved.history.length, 1);
    assert.equal("reservationSet" in saved, "reservationSet" in extra, "reservationSet is never written");
  }
});

test("regular item, reserved: refused with the set name; nothing written", async () => {
  await conn.collection("reservationsets").insertOne({ _id: SET, name: "فروش ویژه" });
  const doc = await item({ reservationSet: SET });
  assert.equal(await claim(doc, "order-1"), RESERVED);
  assert.deepEqual(await raw(doc), doc);
  // مجموعه‌ی حذف‌شده یا بی‌نام: باز هم رد، با پیامِ عمومی
  const orphan = await item({ reservationSet: oid() });
  assert.equal(await claim(orphan, "order-1"), "این کد رهگیری رزرو شده و قابل اختصاص به سفارش نیست");
  assert.deepEqual(await raw(orphan), orphan);
});

test("regular item, already on an order: refused, nothing written; empty-string order counts as free", async () => {
  const taken = await item({ tenadorOrderId: "order-1" });
  assert.equal(await claim(taken, "order-2"), "این آیتم قبلاً به سفارش order-1 اختصاص داده شده");
  assert.deepEqual(await raw(taken), taken);
  // اختصاصِ دوباره به همان سفارش فقط با sameOrderId (مسیرهای دست دوم) مجاز است
  assert.notEqual(await claim(taken, "order-1"), null);
  assert.equal(await claim(taken, "order-1", { sameOrderId: "order-1" }), null);
  const blank = await item({ tenadorOrderId: "" });
  assert.equal(await claim(blank, "order-3"), null);
});

test("regular item, concurrent claims: exactly one order wins, one history entry", async () => {
  const doc = await item();
  const results = await Promise.all(["a", "b", "c", "d"].map((o) => claim(doc, `order-${o}`)));
  assert.equal(results.filter((r) => r === null).length, 1);
  assert.equal((await raw(doc)).history.length, 1);
});

test("regular item, reserved between the pre-check and the write: the conditional update still refuses", async () => {
  await conn.collection("reservationsets").insertOne({ _id: SET, name: "فروش ویژه" });
  const doc = await item();
  assert.equal(await R.reservationError(conn, doc), null); // پیش‌چک: آزاد
  await Tracking.collection.updateOne({ _id: doc._id }, { $set: { reservationSet: SET } }); // انبار رزرو می‌کند
  assert.equal(await claim(doc, "order-1"), RESERVED);
  assert.equal((await raw(doc)).tenadorOrderId, null);
});

test("used item: free, null, reserved, already ordered, and no warehouse record", async () => {
  await conn.collection("reservationsets").insertOne({ _id: SET, name: "فروش ویژه" });
  const mk = async (ref, extra = {}) => {
    const code = String(oid());
    await UsedTracking.collection.insertOne({
      usedProductRef: ref, trackingId: code, barcode: `U-${code}`,
      productSnapshot: { name: "x" }, history: [], tenadorOrderId: null, ...extra,
    });
  };
  const free = String(oid()), freeNull = String(oid()), reserved = String(oid()), ordered = String(oid());
  await mk(free);
  await mk(freeNull, { reservationSet: null });
  await mk(reserved, { reservationSet: SET });
  await mk(ordered, { tenadorOrderId: "order-9" });
  assert.equal(await R.usedProductsReservationError([free]), null);
  assert.equal(await R.usedProductsReservationError([freeNull]), null);
  assert.equal(await R.usedProductsReservationError([ordered]), null, "an order alone is not a reservation");
  assert.equal(await R.usedProductsReservationError([String(oid())]), null, "no warehouse record → not reserved");
  // ObjectId هم پذیرفته می‌شود (order.items[].usedProduct)
  assert.equal(await R.usedProductsReservationError([free, new mongoose.Types.ObjectId(reserved)]), RESERVED);
  assert.equal(await R.usedProductsReservationError([]), null);
});

test("filter shape matches the spec", () => {
  const id = oid();
  // JSON: آبجکت‌های ساخته‌شده در vm پروتوتایپِ realm دیگری دارند
  assert.deepEqual(JSON.parse(JSON.stringify(R.assignableFilter(id))), JSON.parse(JSON.stringify({
    _id: id,
    $or: [{ reservationSet: null }, { reservationSet: { $exists: false } }],
    tenadorOrderId: { $in: [null, ""] },
  })));
});
