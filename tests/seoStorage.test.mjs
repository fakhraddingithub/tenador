import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

register("./seoHooks.mjs", import.meta.url);

let db;
before(async () => {
  db = await MongoMemoryServer.create();
  process.env.MONGODB_URI_TENADOR = db.getUri();
  await mongoose.connect(db.getUri());
  global._mongooseCache = { conn: mongoose, promise: Promise.resolve(mongoose) };
}, { timeout: 180000 });
after(async () => { await mongoose.disconnect(); await db?.stop(); });

const service = () => import("../services/seo.service.js");
const actor = new mongoose.Types.ObjectId();

test("saving one field keeps the others", async () => {
  const { saveSeoOverrides, getSeoOverrides } = await service();
  await saveSeoOverrides({ key: "product:1", kind: "product", path: "/products/a", seo: { title: "T" }, actor });
  await saveSeoOverrides({ key: "product:1", kind: "product", path: "/products/a", seo: { h1: "H" }, actor });
  const saved = await getSeoOverrides("product:1");
  assert.equal(saved.title, "T");
  assert.equal(saved.h1, "H");
});

test("a page whose every field is empty is removed", async () => {
  const { saveSeoOverrides, getSeoOverrides } = await service();
  await saveSeoOverrides({ key: "path:/faq", kind: "cms", path: "/faq", seo: { title: "F" }, actor });
  await saveSeoOverrides({ key: "path:/faq", kind: "cms", path: "/faq", seo: { title: "", imageAlts: [], introBlocks: [] }, actor });
  assert.equal(await getSeoOverrides("path:/faq"), null);
  assert.equal(await mongoose.model("SeoPage").countDocuments({ key: "path:/faq" }), 0);
});

test("missing key reads as null", async () => {
  const { getSeoOverrides } = await service();
  assert.equal(await getSeoOverrides("product:none"), null);
});

test("the path is updated so the list shows the latest URL", async () => {
  const { saveSeoOverrides, listSeoPages } = await service();
  await saveSeoOverrides({ key: "product:2", kind: "product", path: "/products/old", seo: { title: "x" }, actor });
  await saveSeoOverrides({ key: "product:2", kind: "product", path: "/products/new", seo: { description: "d" }, actor });
  const { items } = await listSeoPages({ q: "new" });
  assert.equal(items.length, 1);
  assert.equal(items[0].key, "product:2");
  assert.equal((await listSeoPages({ q: "old" })).items.length, 0);
  assert.equal((await listSeoPages({ q: "(" })).items.length, 0); // regex-escaped
});

test("article form validation keeps the SEO panel's h1 and focus keyword", async () => {
  const { validateArticleInput, validateArticleCategoryInput } = await import("../src/lib/articleValidation.js");
  const art = validateArticleInput({ seo: { title: "t", h1: "H", focusKeyword: "k" } }, { partial: true });
  assert.equal(art.value.seo.h1, "H");
  assert.equal(art.value.seo.focusKeyword, "k");
  const cat = validateArticleCategoryInput({ seo: { h1: "CH", focusKeyword: "ck" } }, { partial: true });
  assert.equal(cat.value.seo.h1, "CH");
});

test("article schema stores h1 and focus keyword", async () => {
  await import("../models/Article.js");
  const Article = mongoose.model("Article");
  const doc = new Article({ title: "a", slug: "a", seo: { h1: "H", focusKeyword: "k" } });
  assert.equal(doc.seo.h1, "H");
  assert.equal(doc.seo.focusKeyword, "k");
});

test("a hidden H1 is stored on its own, and turning it off empties the page", async () => {
  const { saveSeoOverrides, getSeoOverrides } = await service();
  await saveSeoOverrides({ key: "path:/", kind: "home", path: "/", seo: { h1Hidden: true }, actor });
  const saved = await getSeoOverrides("path:/");
  assert.equal(saved.h1Hidden, true, "hidden with the page's default text is a real setting");
  assert.equal(saved.h1, "");
  await saveSeoOverrides({ key: "path:/", kind: "home", path: "/", seo: { h1: "H" }, actor });
  assert.equal((await getSeoOverrides("path:/")).h1Hidden, true, "saving another field keeps it");
  await saveSeoOverrides({ key: "path:/", kind: "home", path: "/", seo: { h1: "", h1Hidden: false }, actor });
  assert.equal(await getSeoOverrides("path:/"), null);
});

test("pages that never chose read as visible", async () => {
  const { saveSeoOverrides, getSeoOverrides } = await service();
  await saveSeoOverrides({ key: "product:visible", kind: "product", path: "/products/v", seo: { title: "T" }, actor });
  assert.equal((await getSeoOverrides("product:visible")).h1Hidden, false);
});

test("article and category forms keep the panel's hidden-H1 choice", async () => {
  const { validateArticleInput, validateArticleCategoryInput } = await import("../src/lib/articleValidation.js");
  assert.equal(validateArticleInput({ seo: { title: "t", h1Hidden: true } }, { partial: true }).value.seo.h1Hidden, true);
  assert.equal(validateArticleInput({ seo: { title: "t" } }, { partial: true }).value.seo.h1Hidden, false);
  assert.equal(validateArticleCategoryInput({ seo: { h1Hidden: true } }, { partial: true }).value.seo.h1Hidden, true);
  await import("../models/Article.js");
  const doc = new (mongoose.model("Article"))({ title: "b", slug: "b", seo: { h1Hidden: true } });
  assert.equal(doc.seo.h1Hidden, true, "the schema declares it (strict mode would drop it)");
});
