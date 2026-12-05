// «ارسال فوری» با کالای دست‌دوم: سرویسِ واقعی روی MongoDB واقعی (in-memory)، هر دو دیتابیس.
// npm run test:iran-stock
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
register("./aliasHooks.mjs", import.meta.url);
register("./listingFiltersHooks.mjs", import.meta.url);
mongoose.set("autoIndex", false);
process.env.MONGODB_URI_TENADOR = "mongodb://127.0.0.1:1/unused-test-placeholder";

const id = () => new mongoose.Types.ObjectId();
const brand = id(), sport = id(), racket = id(), active = id(), inactive = id(), variant = id();
const iran = id(), france = id();
const used = { free: id(), onOrder: id(), inFrance: id(), reserved: id(), sold: id(), inactiveBase: id(), orphan: id() };
let server, products;

before(async () => {
  server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri(), { dbName: "tenador" });
  global._mongooseCache = { conn: mongoose, promise: null };
  global._warehouseConn = { conn: await mongoose.createConnection(server.getUri(), { dbName: "warehouse" }).asPromise(), promise: null };

  const db = mongoose.connection.db;
  await db.collection("brands").insertOne({ _id: brand, name: "Wilson", title: "ویلسون", icon: "https://ik.imagekit.io/x/w.png" });
  await db.collection("sports").insertOne({ _id: sport, title: "تنیس", slug: "tennis" });
  await db.collection("categories").insertOne({ _id: racket, title: "راکت", sport, variantAttributes: [{ name: "grip", label: "گریپ" }] });
  await db.collection("products").insertMany([
    { _id: active, name: "Blade", slug: "blade", brand, sport, category: racket, isActive: true, basePrice: 200, attributes: { Weight: 305 }, variants: [variant] },
    { _id: inactive, name: "Old", slug: "old", brand, sport, category: racket, isActive: false, basePrice: 50, attributes: {} },
  ]);
  await db.collection("variants").insertOne({ _id: variant, productId: active, categoryId: racket, attributes: { grip: "L2" } });
  await db.collection("healthcards").insertOne({ category: racket, fields: [{ key: "frame", label: "قاب" }, { key: "grip", label: "دسته" }] });
  const usedDoc = (_id, extra = {}) => ({
    _id, name: `Blade used ${_id}`, slug: `u-${_id}`, baseProduct: active, baseVariant: variant, price: 90, status: "available", order: null,
    images: [], tested: true, overallScore: 8, healthScores: [{ key: "grip", rating: 7 }, { key: "frame", rating: 9 }], customFields: [], description: "", ...extra,
  });
  await db.collection("usedproducts").insertMany([
    usedDoc(used.free), usedDoc(used.onOrder), usedDoc(used.inFrance), usedDoc(used.reserved),
    usedDoc(used.sold, { status: "sold" }),
    usedDoc(used.inactiveBase, { baseProduct: inactive, baseVariant: null }),
    usedDoc(used.orphan, { baseProduct: id(), baseVariant: null }),
  ]);

  const wh = global._warehouseConn.conn.db;
  await wh.collection("warehouses").insertMany([{ _id: iran, name: "تهران", locationType: "IRAN" }, { _id: france, name: "Paris", locationType: "FRANCE" }]);
  await wh.collection("itemtrackings").insertOne({ productRef: active, variantRef: variant, status: "IR_WAREHOUSE", currentWarehouse: iran, tenadorOrderId: null, relatedOrder: null });
  const ut = (ref, extra = {}) => ({ usedProductRef: String(ref), status: "IR_WAREHOUSE", currentWarehouse: iran, tenadorOrderId: null, ...extra });
  await wh.collection("useditemtrackings").insertMany([
    ut(used.free), ut(used.onOrder, { tenadorOrderId: "o1" }), ut(used.inFrance, { currentWarehouse: france }),
    ut(used.reserved, { reservationSet: id() }), ut(used.sold), ut(used.inactiveBase), ut(used.orphan), ut("not-an-object-id"),
  ]);

  const { getIranStockProducts } = await import("base/services/iranStock.service");
  products = await getIranStockProducts();
}, { timeout: 180000 });

after(async () => {
  await global._warehouseConn.conn.close();
  await mongoose.disconnect();
  await server?.stop();
});

test("only free used items in an Iran warehouse are listed, each after its base product", () => {
  assert.deepEqual(products.map((p) => p._id), [String(active), String(used.free), String(used.inactiveBase)]);
  assert.equal(products[0].isUsed, undefined);
  assert.equal(products[0].iranStock.total, 1);
});

test("a used item carries its own price and stock, and its base product's filter fields", () => {
  const u = products[1];
  assert.equal(u.isUsed, true);
  assert.equal(u.price, 90_000);
  assert.equal(u.finalPriceToman, 90_000);
  assert.equal(u.brand.title, "ویلسون");
  assert.equal(u.sport._id, String(sport));
  assert.equal(u.category._id, String(racket));
  assert.deepEqual(u.attributes, { Weight: 305 });
  assert.equal(u.baseProduct.brand.icon, "https://ik.imagekit.io/x/w.png");
  assert.deepEqual(u.iranStock, { total: 1, variants: [{ variantId: String(variant), count: 1, entries: [{ name: "grip", label: "گریپ", value: "L2" }] }], unresolved: [] });
  assert.deepEqual(u.healthScores.map((s) => s.label), ["قاب", "دسته"], "health-card labels and order");
});

test("a used item without a variant shows a plain count", () => {
  assert.deepEqual(products[2].iranStock, { total: 1, variants: [], unresolved: [] });
});
