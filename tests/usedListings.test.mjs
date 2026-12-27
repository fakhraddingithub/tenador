// The second-hand cards of the «پیشنهادهای مشابه» slider (out-of-stock product page):
// the real service on a real (in-memory) MongoDB. npm run test:out-of-stock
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
const brand = id(), category = id(), product = id(), other = id();
let server, getAvailableUsedListings;

before(async () => {
  server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri());
  global._mongooseCache = { conn: mongoose, promise: null };
  const db = mongoose.connection.db;
  await db.collection("brands").insertOne({ _id: brand, title: "ویلسون", icon: "i.png", prompts: [{ field: "name", prompt: "SECRET" }] });
  await db.collection("products").insertMany([product, other].map((_id) => ({ _id, name: "Blade", slug: String(_id), brand, category, shortDescription: "short", isActive: true, outOfStock: true })));
  await db.collection("healthcards").insertOne({ category, fields: [{ key: "frame", label: "قاب" }, { key: "grip", label: "دسته" }] });
  const doc = (name, day, extra = {}) => ({ name, slug: name, baseProduct: product, price: 90, status: "available", order: null, images: [], overallScore: 8,
    healthScores: [{ key: "old", rating: 5 }, { key: "grip", rating: 7 }, { key: "frame", rating: 9 }], customFields: [], description: "", createdAt: new Date(2026, 0, day), ...extra });
  await db.collection("usedproducts").insertMany([
    doc("older", 1), doc("newer", 2, { description: "own" }),
    doc("sold", 3, { status: "sold" }), doc("reserved", 4, { status: "reserved" }), doc("ordered", 5, { order: id() }),
    doc("other-product", 6, { baseProduct: other }),
  ]);
  ({ getAvailableUsedListings } = await import("base/services/usedListings.service"));
}, { timeout: 180000 });

after(async () => { await mongoose.disconnect(); await server?.stop(); });

test("only purchasable listings of this very product, newest first, priced in toman", async () => {
  const listings = await getAvailableUsedListings(String(product), 100000);
  assert.deepEqual(listings.map((l) => l.name), ["newer", "older"]);
  assert.ok(listings.every((l) => l.isUsed && l.price === 9_000_000));
  assert.deepEqual(listings.map((l) => l.description), ["own", "short"]);
  assert.deepEqual(listings[0].healthScores.map((s) => s.label), ["قاب", "دسته", "old"]);
  assert.equal(listings[0].baseProduct.brand.icon, "i.png");
  assert.ok(!JSON.stringify(listings).includes("SECRET"));
});

test("a product without listings gives an empty list", async () => {
  assert.deepEqual(await getAvailableUsedListings(String(id()), 100000), []);
});
