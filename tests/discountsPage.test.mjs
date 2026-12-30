// صفحه‌ی /discounts: فقط تخفیف‌دارها (موتورِ قیمت و اسکیماهای واقعی) و تنظیماتش در پنل.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

const stubs = {
  "base/configs/db": "export default async function() {}",
  "@/lib/requireAdminPermission": "export default async function(key) { return globalThis.__granted.includes(key) ? { denied: null } : { denied: new Response('{}', { status: 403 }) }; }",
  "@/lib/revalidate": "export function revalidateContent(tags) { globalThis.__purged.push(...tags); }",
  "next/server": "export const NextResponse = Response;",
  "next/cache": "export const unstable_cache = (fn) => fn;",
  "@/lib/Exchangerate": "export async function getCachedRate(){return 1000;} export function eurToToman(v,r){return v*r;}",
};
registerHooks({
  load(url, context, nextLoad) {
    const loaded = nextLoad(url, context);
    if (!url.includes("/models/")) return loaded;
    let source = String(loaded.source);
    if (url.endsWith("/models/Athlete.js")) source = source.replace('require("./Sport")', "");
    if (source.includes("export default")) source = source.replace(/const (?:mongoose|\{ default: mongoose \}) = require\("mongoose"\);/, 'import mongoose from "mongoose";');
    return { ...loaded, source };
  },
  resolve(specifier, context, nextResolve) {
    if (stubs[specifier]) return { url: `data:text/javascript,${encodeURIComponent(stubs[specifier])}`, shortCircuit: true };
    if (specifier.startsWith("base/") || specifier.startsWith("@/")) {
      const relative = specifier.startsWith("base/") ? specifier.slice(5) : `src/${specifier.slice(2)}`;
      const url = new URL(`../${relative}`, import.meta.url);
      if (!existsSync(fileURLToPath(url))) url.pathname += ".js";
      return nextResolve(url.href, context);
    }
    return nextResolve(specifier, context);
  },
});

await import("../models/registerModels.js");
const { Brand, DiscountRule, Product, SiteSetting } = mongoose.models;
const { getDiscountedProducts } = await import("../services/product.service.js");
const storefront = await import("../src/app/api/storefront/products/route.js");
const admin = await import("../src/app/api/admin/discounts-page/route.js");

let server;
before(async () => {
  server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri(), { dbName: "discounts-page", autoIndex: false });
}, { timeout: 180000 });
after(async () => { await mongoose.disconnect(); await server?.stop(); });
beforeEach(async () => {
  globalThis.__purged = [];
  globalThis.__granted = ["discountsPage.view", "discountsPage.edit"];
  await Promise.all([DiscountRule, Product, SiteSetting].map((model) => model.collection.deleteMany({})));
});

const oid = () => new mongoose.Types.ObjectId();
const brand = oid();
const addProduct = async (name, extra = {}) => {
  const doc = { _id: oid(), name, slug: name, basePrice: 100, isActive: true, variants: [], ...extra };
  await Product.collection.insertOne(doc);
  return doc;
};
const addRule = (value, targets, extra = {}) =>
  DiscountRule.create({ title: `r${value}`, type: "product", active: true, targets, discount: { kind: "percent", value }, ...extra });
const names = (list) => list.map((p) => p.name).sort();
const fetchPage = async (query) => (await storefront.GET(new Request(`https://x.test/api/storefront/products?${query}`))).json();

test("only products with a live discount are listed, counted and paged", async () => {
  const [a, b, expired, inactive, kid, full] = await Promise.all([
    addProduct("a"), addProduct("b", { outOfStock: true }), addProduct("expired"),
    addProduct("inactive", { isActive: false }), addProduct("kid", { targetAudience: "بچگانه" }), addProduct("full"),
  ]);
  await addProduct("plain");
  await Brand.collection.insertOne({ _id: brand, name: "Head" });
  await addProduct("by-brand", { brand });
  await addRule(20, [a._id, b._id, inactive._id, kid._id]);
  await addRule(50, [expired._id], { endAt: new Date(Date.now() - 1000) });
  await addRule(30, [full._id], { usageLimit: 1, usedCount: 1 });
  await DiscountRule.create({ title: "brand", type: "brand", active: true, targets: [brand], discount: { kind: "percent", value: 5 } });

  const page = await getDiscountedProducts();
  assert.deepEqual(names(page.products), ["a", "b", "by-brand"]);
  assert.equal(page.totalResults, 3);
  assert.equal(page.kidsTotal, 1, "kids stay out of the default list, like /products");
  assert.ok(page.products.every((p) => p.discountPercent > 0));
  assert.equal(page.products.at(-1).name, "b", "sold-out last");

  // لودِ تدریجیِ کلاینت از همان مجموعه می‌خواند، نه از کلِ کاتالوگ
  const rest = await fetchPage("discounted=1&offset=1&limit=60");
  assert.equal(rest.totalResults, 3);
  assert.equal(rest.products.length, 2);
  assert.deepEqual(names((await fetchPage("discounted=1&targetAudience=بچگانه")).products), ["kid"]);
  assert.equal((await fetchPage("")).totalResults, 6, "the normal listing is unchanged");
});

test("no discounts → an empty page, not the whole catalogue", async () => {
  await addProduct("plain");
  const page = await getDiscountedProducts();
  assert.deepEqual([page.products, page.totalResults, page.kidsTotal], [[], 0, 0]);
});

const put = async (body) => {
  const res = await admin.PUT(new Request("https://x.test", { method: "PUT", body: JSON.stringify(body) }));
  return { status: res.status, body: await res.json() };
};
const get = async () => (await admin.GET()).json();
const paragraph = (id) => ({ id, type: "paragraph", version: 1, data: { text: "سلام" } });

test("header form and mini-article editor share one document without erasing each other", async () => {
  assert.deepEqual(await get(), { title: "", image: "", blocks: [], blocksBottom: [] });
  const image = "https://ik.imagekit.io/x/h.jpg";
  assert.equal((await put({ title: " حراج ", image })).status, 200);
  await put({ blocks: [{ id: "h", type: "header", version: 1, data: { title: "x", url: image } }, paragraph("p1")] });
  await put({ blocksBottom: [paragraph("p2")] });
  const saved = await get();
  assert.deepEqual([saved.title, saved.image], ["حراج", image]);
  assert.deepEqual(saved.blocks.map((b) => b.id), ["p1"], "the page owns its header; a header block is dropped");
  assert.deepEqual(saved.blocksBottom.map((b) => b.id), ["p2"]);
  await put({ image: "", blocks: [] });
  const cleared = await get();
  assert.deepEqual([cleared.title, cleared.image, cleared.blocks.length, cleared.blocksBottom.length], ["حراج", "", 0, 1]);
  assert.ok(globalThis.__purged.includes("discounts-page"));
});

test("invalid input writes nothing, and saving needs the edit key", async () => {
  await put({ title: "قبلی" });
  for (const body of [{ title: "x".repeat(121) }, { title: "نو", image: "javascript:alert(1)" }, { title: "نو", blocks: [{ id: "a", type: "nope" }] }]) {
    assert.equal((await put(body)).status, 400);
  }
  globalThis.__granted = ["discountsPage.view"];
  assert.equal((await put({ title: "نو" })).status, 403);
  assert.equal((await get()).title, "قبلی");
});
