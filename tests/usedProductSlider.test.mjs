/**
 * tests/usedProductSlider.test.mjs
 *
 * بلوکِ «اسلایدر محصولات دست دوم»: دسته‌های دارای آگهیِ قابلِ خرید، ۸ آگهیِ آخرِ دسته تا
 * وقتی فهرست دست نخورده، فهرست و ترتیبِ ادمین پس از آن، و دکمه‌ای به صفحه‌ی همان دسته.
 */
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { register } from "node:module";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

register("./aliasHooks.mjs", import.meta.url);
register("./listingFiltersHooks.mjs", import.meta.url);
mongoose.set("autoIndex", false);
process.env.MONGODB_URI_TENADOR = "mongodb://127.0.0.1:1/unused-test-placeholder";

const { sanitizeArticleBlocks } = await import("../src/lib/articleValidation.js");
const { sanitizeArticleBlockData } = await import("../src/lib/articleBlockValidation.js");
const { FULL_BLEED_BLOCK_TYPES, USED_SLIDER_COUNT } = await import("../src/lib/articleBlockTypes.js");
const { ARTICLE_BLOCKS, createArticleBlock } = await import("../src/components/admin/articles/blockRegistry.js");
const { getUsedCategoryOptions, searchCategoryUsedListings } = await import("base/services/usedListings.service");
const { resolveArticleEntities } = await import("base/services/publicArticle.service");

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const id = () => new mongoose.Types.ObjectId();
const tennis = id(), padel = id(), racket = id(), shoes = id(), soldOnly = id(), shared = id(), brand = id();
let server, listings;

before(async () => {
  server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri("used-slider"));
  global._mongooseCache.conn = mongoose; // configs/db در import همین شیء را گرفته است
  const db = mongoose.connection.db;
  await db.collection("sports").insertMany([{ _id: tennis, title: "تنیس", name: "tennis", slug: "tennis" }, { _id: padel, title: "پدل", name: "padel", slug: "padel" }]);
  await db.collection("brands").insertOne({ _id: brand, title: "ویلسون", icon: "i.png" });
  await db.collection("categories").insertMany([
    { _id: racket, title: "راکت", slug: "racket", sport: tennis },
    { _id: shoes, title: "کفش", slug: "shoes", sport: tennis },
    { _id: soldOnly, title: "ساک", slug: "bag", sport: padel },
    { _id: shared, title: "توپ", slug: "ball", sport: padel, additionalSports: [tennis] },
  ]);
  const product = (category, sport) => ({ _id: id(), name: "p", slug: String(id()), category, sport, brand, isActive: true, shortDescription: "short" });
  const products = { racket: product(racket, tennis), wrongSport: product(racket, padel), sold: product(soldOnly, padel), shared: product(shared, tennis) };
  await db.collection("products").insertMany(Object.values(products));
  await db.collection("healthcards").insertOne({ category: racket, fields: [{ key: "frame", label: "قاب" }] });
  const used = (name, base, day, extra = {}) => ({ _id: id(), name, slug: name, baseProduct: base._id, price: 50000, status: "available", order: null, images: [], healthScores: [{ key: "frame", rating: 9 }], customFields: [], createdAt: new Date(2026, 0, day), ...extra });
  listings = Object.fromEntries([
    ...Array.from({ length: 10 }, (_, n) => used(`r${n + 1}`, products.racket, n + 1)),
    used("sold", products.racket, 20, { status: "sold" }),
    used("reserved", products.racket, 21, { status: "reserved" }),
    used("ordered", products.racket, 22, { order: id() }),
    used("wrong-sport", products.wrongSport, 23),
    used("bag-sold", products.sold, 24, { status: "sold" }),
    used("ball", products.shared, 25),
  ].map((doc) => [doc.name, doc]));
  await db.collection("usedproducts").insertMany(Object.values(listings));
}, { timeout: 180000 });
after(async () => { await mongoose.disconnect(); await server?.stop(); });

const idOf = (name) => String(listings[name]._id);
const resolve = async (data) => (await resolveArticleEntities({ blocks: [{ id: "u", type: "usedProductSlider", data }] })).usedSliders.u;
const names = (block) => block.products.map((item) => item.name);

test("only categories with a purchasable listing are offered", async () => {
  const options = await getUsedCategoryOptions();
  assert.deepEqual(options.map((c) => [c.title, c.count]), [["راکت", 10], ["توپ", 1]], "no empty and no sold-out category; the count matches the category's own page");
});

test("untouched list: the last 8 of the category, live, with the category's second-hand page", async () => {
  const block = await resolve({ category: String(racket) });
  assert.equal(USED_SLIDER_COUNT, 8);
  assert.deepEqual(names(block), ["r10", "r9", "r8", "r7", "r6", "r5", "r4", "r3"]);
  assert.equal(block.href, "/second-hand/tennis/racket");
  assert.equal(block.products[0].price, 50000, "euro → toman (rate 1 in the test)");
  assert.equal(block.products[0].healthScores[0].label, "قاب", "quick view labels");
  assert.equal(block.products[0].baseProduct.brand.icon, "i.png");
  // the admin's picker shows exactly what the site shows
  assert.deepEqual((await searchCategoryUsedListings(String(racket))).map((x) => x.name), names(block));
  assert.deepEqual((await searchCategoryUsedListings(String(racket), { q: "r1", limit: 50 })).map((x) => x.name), ["r10", "r1"]);
  // a shared category lives on its owner sport's page
  assert.equal((await resolve({ category: String(shared) })).href, "/second-hand/padel/ball");
});

test("edited list: the admin's own items and order; what cannot be bought drops out", async () => {
  const pick = ["r1", "sold", "r9", "reserved", "ordered", "r2", "ball"].map(idOf);
  assert.deepEqual(names(await resolve({ category: String(racket), usedProducts: pick })), ["r1", "r9", "r2"]);
  assert.equal(await resolve({ category: String(racket), usedProducts: [] }), undefined, "emptied on purpose → nothing, not «automatic»");
  assert.equal(await resolve({ category: null }), undefined);
  assert.equal(await resolve({ category: String(soldOnly) }), undefined);
  // nested in a merged block too
  const nested = await resolveArticleEntities({ blocks: [{ id: "m", type: "merged", data: { blocks: [{ id: "n", type: "usedProductSlider", data: { category: String(racket) } }] } }] });
  assert.equal(nested.usedSliders.n.products.length, 8);
});

test("validator: a missing list stays missing, an array keeps its order", () => {
  const errors = {};
  const category = String(racket), order = [String(id()), String(id())];
  const fresh = { ...createArticleBlock("usedProductSlider") };
  assert.deepEqual(fresh.data, { category: null, title: "محصولات دست دوم", subtitle: "راکت باکیفیت رو با قیمت مناسب بخر", cta: "مشاهده کاتالوگ محصولات" });
  const [saved] = sanitizeArticleBlocks([{ ...fresh, data: { ...fresh.data, category } }]).blocks ?? sanitizeArticleBlocks([{ ...fresh, data: { ...fresh.data, category } }]);
  assert.ok(!("usedProducts" in saved.data) && saved.data.category === category);
  assert.deepEqual(sanitizeArticleBlockData("usedProductSlider", { category, usedProducts: order, cta: "" }, errors, "b"), { category, usedProducts: order, title: "محصولات دست دوم", subtitle: "راکت باکیفیت رو با قیمت مناسب بخر", cta: "" });
  assert.deepEqual(errors, {});
  sanitizeArticleBlockData("usedProductSlider", { category: "x", usedProducts: ["y"] }, errors, "b");
  assert.ok(errors["b.category"] && errors["b.usedProducts"]);
});

test("wiring: same slider, sortable cards in every slider block", async () => {
  assert.ok(FULL_BLEED_BLOCK_TYPES.has("usedProductSlider"));
  const field = (type, key) => ARTICLE_BLOCKS[type].fields.find((f) => f.key === key);
  assert.deepEqual(field("usedProductSlider", "category").clears, ["usedProducts"]);
  assert.equal(field("usedProductSlider", "usedProducts").allByDefault, true);
  for (const [type, key] of [["productSlider", "products"], ["productSlider", "usedProducts"], ["usedProductSlider", "usedProducts"], ["sportSeriesSlider", "series"], ["reviewSlider", "reviews"]]) {
    assert.equal(field(type, key).kind, "entities", `${type}.${key}`);
    assert.notEqual(field(type, key).sortable, false, `${type}.${key}`);
  }
  assert.equal(field("brandBar", "brands").sortable, false, "the brand bar renders in the site's brand order");
  assert.equal(field("imageSlider", "blocks").kind, "imageSliderBlocks", "slides are blocks, sorted by the block editor");

  const editor = await read("../src/components/admin/articles/BlockEditor.jsx");
  assert.match(editor, /\?\.allByDefault \? undefined :/, "a new category returns the list to automatic, not to empty");
  const renderer = await read("../src/components/features/articles/ArticleBlockRenderer.jsx");
  assert.match(renderer, /block\.type === "productSlider" \|\| block\.type === "usedProductSlider"/);
  assert.match(renderer, /inOrder\(data\.usedProducts, secondHand\.products\)/);
  for (const path of ["../src/app/api/admin/used-products/route.js", "../src/app/api/admin/used-products/[id]/route.js"]) {
    assert.match(await read(path), /revalidateContent\(\["used-products"\]\)/, path);
  }
});
