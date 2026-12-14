import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

register("./seoHooks.mjs", import.meta.url);
process.env.NEXT_PUBLIC_SITE_URL = "https://tenador.com";

let db;
let resolveSeoPage;
const oid = () => new mongoose.Types.ObjectId();
const ids = { sport: oid(), category: oid(), brand: oid(), serie: oid(), product: oid(), used: oid(), event: oid(), artCat: oid(), article: oid(), author: oid() };

before(async () => {
  db = await MongoMemoryServer.create();
  process.env.MONGODB_URI_TENADOR = db.getUri();
  await mongoose.connect(db.getUri());
  global._mongooseCache = { conn: mongoose, promise: Promise.resolve(mongoose) };
  for (const name of ["Sport", "Category", "Brand", "Serie", "LimitedEdition", "Product", "UsedProduct", "Event", "ArticleCategory", "Article", "ArticleRedirect", "ArticleTag", "User", "SeoPage"]) {
    await import(`../models/${name}.js`);
  }
  const c = (name) => mongoose.model(name).collection;
  await c("Sport").insertOne({ _id: ids.sport, name: "tennis", title: "تنیس", slug: "tennis" });
  await c("Category").insertOne({ _id: ids.category, name: "racket", title: "راکت", slug: "راکت", sport: ids.sport, additionalSports: [], attributes: [], variantAttributes: [] });
  await c("Brand").insertOne({ _id: ids.brand, name: "wilson", title: "ویلسون", slug: "wilson", headImage: "https://ik.imagekit.io/x/wilson.jpg" });
  await c("Serie").insertOne({ _id: ids.serie, name: "blade", title: "بلید", slug: "blade", brand: ids.brand, level: 0 });
  await c("Product").insertOne({ _id: ids.product, name: "راکت بلید", slug: "racket-blade", isActive: true, sport: ids.sport, category: ids.category, brand: ids.brand, serie: ids.serie, mainImage: "https://ik.imagekit.io/x/main.jpg", gallery: ["https://ik.imagekit.io/x/g1.jpg"] });
  await c("UsedProduct").insertOne({ _id: ids.used, name: "راکت کارکرده", slug: "used-blade", status: "available", baseProduct: ids.product, images: ["https://ik.imagekit.io/x/u1.jpg"] });
  await c("Event").insertOne({ _id: ids.event, name: "تابستانه", slug: "summer", status: "active" });
  await c("ArticleCategory").insertOne({ _id: ids.artCat, name: "راهنما", slug: "guide", status: "active" });
  await c("Article").insertOne({ _id: ids.article, title: "راهنمای راکت", slug: "how-to", category: ids.artCat, author: ids.author, status: "published", publishedAt: new Date("2026-01-01"), blocks: [], cover: { url: "https://ik.imagekit.io/x/cover.jpg" } });
  ({ resolveSeoPage } = await import("../services/seoPageResolver.js"));
}, { timeout: 180000 });
after(async () => { await mongoose.disconnect(); await db?.stop(); });

test("static, home and CMS pages are keyed by path", async () => {
  assert.equal((await resolveSeoPage("/")).key, "path:/");
  assert.equal((await resolveSeoPage("https://tenador.com/products?page=3")).key, "path:/products");
  const faq = await resolveSeoPage("/faq/");
  assert.equal(faq.key, "path:/faq");
  assert.equal(faq.kind, "cms");
});

test("taxonomy pages are keyed by entity ids, from any URL form", async () => {
  const sport = await resolveSeoPage("/tennis");
  assert.equal(sport.key, `taxonomy:sport=${ids.sport}`);
  assert.equal(sport.kind, "sport");
  const brand = await resolveSeoPage("https://www.tenador.com/wilson/");
  assert.equal(brand.key, `taxonomy:brand=${ids.brand}`);
  assert.equal(brand.images[0].url, "https://ik.imagekit.io/x/wilson.jpg");
  const raw = await resolveSeoPage("/tennis/راکت");
  const encoded = await resolveSeoPage("/tennis/%D8%B1%D8%A7%DA%A9%D8%AA?page=2&utm=x");
  assert.equal(raw.key, `taxonomy:sport=${ids.sport},category=${ids.category}`);
  assert.equal(encoded.key, raw.key);
  assert.equal(raw.kind, "sportCategory");
  assert.equal(raw.hasIntro, true);
  const combo = await resolveSeoPage("/tennis/راکت/wilson");
  assert.equal(combo.key, `taxonomy:sport=${ids.sport},category=${ids.category},brand=${ids.brand}`);
  const serie = await resolveSeoPage("/tennis/wilson/blade");
  assert.equal(serie.kind, "sportBrandSerie");
});

test("product pages carry their images and survive a rename", async () => {
  const product = await resolveSeoPage("/products/racket-blade");
  assert.equal(product.key, `product:${ids.product}`);
  assert.deepEqual(product.images.map((i) => i.url), ["https://ik.imagekit.io/x/main.jpg", "https://ik.imagekit.io/x/g1.jpg"]);
  const { saveSeoOverrides, getSeoOverrides } = await import("../services/seo.service.js");
  await saveSeoOverrides({ key: product.key, kind: "product", path: product.path, seo: { title: "سفارشی" } });
  await mongoose.model("Product").collection.updateOne({ _id: ids.product }, { $set: { slug: "racket-blade-v2" } });
  const renamed = await resolveSeoPage("/products/racket-blade-v2");
  assert.equal(renamed.key, product.key);
  assert.equal((await getSeoOverrides(renamed.key)).title, "سفارشی");
  assert.equal(await resolveSeoPage("/products/racket-blade"), null);
});

test("second-hand, collection and article pages", async () => {
  const used = await resolveSeoPage("/second-hand/used-blade");
  assert.equal(used.key, `usedProduct:${ids.used}`);
  const usedList = await resolveSeoPage("/second-hand/tennis/راکت");
  assert.equal(usedList.kind, "usedSportCategory");
  assert.equal(usedList.key, `usedSportCategory:sport=${ids.sport},category=${ids.category}`);
  const collection = await resolveSeoPage("/collection/summer");
  assert.deepEqual(collection.store, { type: "event", id: String(ids.event) });
  const article = await resolveSeoPage("/content/guide/how-to");
  assert.equal(article.kind, "article");
  assert.deepEqual(article.store, { type: "article", id: String(ids.article) });
  assert.equal(article.images[0].url, "https://ik.imagekit.io/x/cover.jpg");
  const category = await resolveSeoPage("/guide");
  assert.equal(category.kind, "articleCategory");
});

test("private, unknown and foreign URLs resolve to nothing", async () => {
  for (const url of ["/cart", "/p-admin/seo", "/api/x", "/login-register", "/no-such-page", "/tennis/nothing/here", "https://evil.com/tennis", "", "/products/missing"]) {
    assert.equal(await resolveSeoPage(url), null, url);
  }
});
