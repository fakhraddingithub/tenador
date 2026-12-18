import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

register("./seoHooks.mjs", import.meta.url);
process.env.NEXT_PUBLIC_SITE_URL = "https://tenador.com";

let db;
const routes = {};
const oid = () => new mongoose.Types.ObjectId();
const ids = { sport: oid(), product: oid(), artCat: oid(), article: oid(), event: oid() };
const ALL = ["seo.view", "seo.edit", "seo.technical"];

const call = async (handler, { method = "GET", url = "https://tenador.com/api/x", body, params } = {}) => {
  const req = new Request(url, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const res = await handler(req, { params: Promise.resolve(params || {}) });
  return { status: res.status, json: await res.json().catch(() => null) };
};

before(async () => {
  db = await MongoMemoryServer.create();
  process.env.MONGODB_URI_TENADOR = db.getUri();
  await mongoose.connect(db.getUri());
  global._mongooseCache = { conn: mongoose, promise: Promise.resolve(mongoose) };
  for (const name of ["Sport", "Category", "Brand", "Serie", "LimitedEdition", "Product", "UsedProduct", "Event", "ArticleCategory", "Article", "ArticleRedirect", "ArticleTag", "User", "SeoPage", "SeoRedirect", "SiteSetting"]) {
    await import(`../models/${name}.js`);
  }
  const c = (name) => mongoose.model(name).collection;
  await c("Sport").insertOne({ _id: ids.sport, name: "tennis", title: "تنیس", slug: "tennis" });
  await c("Product").insertOne({ _id: ids.product, name: "راکت", slug: "blade", mainImage: "https://ik.imagekit.io/x/main.jpg", gallery: ["https://ik.imagekit.io/x/g1.jpg"] });
  await c("Event").insertOne({ _id: ids.event, name: "تابستانه", slug: "summer", status: "active", seo: { title: "عنوانِ فرم", description: "توضیحِ فرم", keywords: ["k"] } });
  await c("ArticleCategory").insertOne({ _id: ids.artCat, name: "راهنما", slug: "guide", status: "active", seo: {} });
  await c("Article").insertOne({ _id: ids.article, title: "راهنمای راکت", slug: "how-to", category: ids.artCat, author: oid(), status: "published", publishedAt: new Date("2026-01-01"), blocks: [], cover: { url: "https://ik.imagekit.io/x/cover.jpg", alt: "" }, seo: { title: "عنوانِ مقاله", description: "", noIndex: false }, deletedAt: null });
  await c("Article").insertOne({ _id: oid(), title: "پنهان", slug: "hidden", category: ids.artCat, author: oid(), status: "published", publishedAt: new Date("2026-01-01"), blocks: [], seo: { noIndex: true }, deletedAt: null });
  for (const [name, path] of Object.entries({
    resolve: "resolve/route.js", page: "page/route.js", pages: "pages/route.js", robots: "robots/route.js",
    sitemap: "sitemap/route.js", redirects: "redirects/route.js", redirect: "redirects/[id]/route.js",
    entityUrls: "entity-urls/route.js",
  })) routes[name] = await import(`../src/app/api/admin/seo/${path}`);
}, { timeout: 180000 });
after(async () => { await mongoose.disconnect(); await db?.stop(); });
beforeEach(() => { globalThis.__seoGranted = ALL; globalThis.__seoRevalidated = []; globalThis.__seoGateCalls = []; });

const resolve = (url) => call(routes.resolve.GET, { url: `https://tenador.com/api/admin/seo/resolve?url=${encodeURIComponent(url)}` });
const put = (body) => call(routes.page.PUT, { method: "PUT", body });

test("resolve returns the page, its current values and a version", async () => {
  const { status, json } = await resolve("https://tenador.com/products/blade?page=2");
  assert.equal(status, 200);
  assert.equal(json.page.key, `product:${ids.product}`);
  assert.equal(json.page.images.length, 2);
  assert.equal(json.seo.title, "");
  assert.ok("version" in json);
  assert.equal((await resolve("/cart")).status, 404);
  assert.equal((await resolve("")).status, 400);
});

test("saving a product page, and a stale version is a 409", async () => {
  const { json: first } = await resolve("/products/blade");
  const saved = await put({ url: "/products/blade", version: first.version, seo: { title: "عنوانِ سفارشی", imageAlts: [{ url: "https://ik.imagekit.io/x/g1.jpg", alt: "نمای کنار" }, { url: "https://evil.com/x.jpg", alt: "x" }] } });
  assert.equal(saved.status, 200, JSON.stringify(saved.json));
  assert.equal(saved.json.seo.title, "عنوانِ سفارشی");
  assert.deepEqual(saved.json.seo.imageAlts, [{ url: "https://ik.imagekit.io/x/g1.jpg", alt: "نمای کنار", decorative: false }], "only the page's own images are kept");
  assert.ok(globalThis.__seoRevalidated.includes("seo"));
  const stale = await put({ url: "/products/blade", version: first.version, seo: { title: "دیگر" } });
  assert.equal(stale.status, 409);
});

test("an invalid canonical is a 400 on the canonical field", async () => {
  const { json } = await resolve("/products/blade");
  for (const canonical of ["http://tenador.com/tennis", "https://evil.com/x", "https://tenador.com/no-such-page", "https://tenador.com/content/guide/hidden"]) {
    const res = await put({ url: "/products/blade", version: json.version, seo: { canonical } });
    assert.equal(res.status, 400, canonical);
    assert.ok(res.json.errors.canonical, canonical);
  }
  await mongoose.model("SeoRedirect").create({ source: "/tennis", destination: "/products" });
  const redirected = await put({ url: "/products/blade", version: json.version, seo: { canonical: "https://tenador.com/tennis" } });
  assert.equal(redirected.status, 400, "a redirected page is not a canonical target");
  await mongoose.model("SeoRedirect").deleteMany({});
  const ok = await put({ url: "/products/blade", version: json.version, seo: { canonical: "https://tenador.com/tennis" } });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal(ok.json.seo.canonical, "https://tenador.com/tennis");
  // صفحه به خودش: همان پیش‌فرض است، پس خالی ذخیره می‌شود تا با تغییرِ اسلاگ همراهِ صفحه بماند.
  const self = await put({ url: "/products/blade", version: ok.json.version, seo: { canonical: "https://tenador.com/products/blade/" } });
  assert.equal(self.status, 200, JSON.stringify(self.json));
  assert.equal(self.json.seo.canonical, "", "a self canonical is stored as the default");
});

test("an article page writes the article's own seo, leaving absent fields alone", async () => {
  const { json } = await resolve("/content/guide/how-to");
  assert.equal(json.seo.title, "عنوانِ مقاله", "the panel shows what the article editor stored");
  const res = await put({ url: "/content/guide/how-to", version: json.version, seo: { h1: "H1 ِ مقاله", focusKeyword: "راکت", imageAlts: [{ url: "https://ik.imagekit.io/x/cover.jpg", alt: "جلد" }] } });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  const article = await mongoose.model("Article").findById(ids.article).lean();
  assert.equal(article.seo.h1, "H1 ِ مقاله");
  assert.equal(article.seo.focusKeyword, "راکت");
  assert.equal(article.seo.title, "عنوانِ مقاله", "absent from the body → untouched");
  assert.equal(article.cover.alt, "جلد");
  assert.equal(await mongoose.model("SeoPage").countDocuments({ key: `article:${ids.article}` }), 0, "nothing is duplicated into SeoPage");
  assert.ok(globalThis.__seoRevalidated.includes("articles"));
});

test("hidden H1: the article store and SeoPage both save it, and the panel reads it back", async () => {
  let { json } = await resolve("/content/guide/how-to");
  assert.equal(json.seo.h1Hidden, false, "visible unless chosen");
  let res = await put({ url: "/content/guide/how-to", version: json.version, seo: { h1Hidden: true } });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal(res.json.seo.h1Hidden, true);
  assert.equal((await mongoose.model("Article").findById(ids.article).lean()).seo.h1Hidden, true);

  ({ json } = await resolve("/products/blade"));
  res = await put({ url: "/products/blade", version: json.version, seo: { h1Hidden: true } });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.equal((await resolve("/products/blade")).json.seo.h1Hidden, true);

  const bad = await put({ url: "/products/blade", version: res.json.version, seo: { h1Hidden: "yes" } });
  assert.equal(bad.status, 400);
  assert.ok(bad.json.errors.h1Hidden);
});

test("a collection keeps title/description on the event and the rest in SeoPage", async () => {
  const { json } = await resolve("/collection/summer");
  assert.equal(json.seo.title, "عنوانِ فرم");
  const res = await put({ url: "/collection/summer", version: json.version, seo: { title: "جدید", h1: "H1 ِ کالکشن" } });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  const event = await mongoose.model("Event").findById(ids.event).lean();
  assert.equal(event.seo.title, "جدید");
  assert.equal(event.seo.description, "توضیحِ فرم");
  assert.deepEqual(event.seo.keywords, ["k"]);
  const page = await mongoose.model("SeoPage").findOne({ key: `collection:${ids.event}` }).lean();
  assert.equal(page.h1, "H1 ِ کالکشن");
  assert.equal(page.title, "", "the title lives on the event only");
});

test("intro blocks are sanitised and refused where a page has no intro", async () => {
  const { json } = await resolve("/tennis");
  const blocks = [
    { id: "h", type: "header", data: { title: "دومین H1" } },
    { id: "p1", type: "paragraph", data: { text: "معرفی" } },
  ];
  const res = await put({ url: "/tennis", version: json.version, seo: { introBlocks: blocks } });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.deepEqual(res.json.seo.introBlocks.map((b) => b.type), ["paragraph"], "the header block (an H1) never reaches an intro");
  const product = await resolve("/products/blade");
  const refused = await put({ url: "/products/blade", version: product.json.version, seo: { introBlocks: blocks } });
  assert.equal(refused.status, 400);
  assert.ok(refused.json.errors.introBlocks);
});

test("permissions: view cannot write, edit cannot touch technical settings", async () => {
  globalThis.__seoGranted = ["seo.view"];
  const { json } = await resolve("/tennis");
  assert.equal((await put({ url: "/tennis", version: json.version, seo: { title: "x" } })).status, 403);
  globalThis.__seoGranted = ["seo.view", "seo.edit"];
  assert.equal((await call(routes.robots.GET)).status, 403);
  assert.equal((await call(routes.redirects.GET)).status, 403);
  assert.equal((await call(routes.sitemap.GET)).status, 403);
});

test("robots: errors are a 400, warnings save, delete restores the default", async () => {
  const current = await call(routes.robots.GET);
  assert.equal(current.json.isDefault, true);
  const bad = await call(routes.robots.PUT, { method: "PUT", body: { text: "User-agent: *\nDisalow: /x\n", version: current.json.version } });
  assert.equal(bad.status, 400);
  const warned = await call(routes.robots.PUT, { method: "PUT", body: { text: "User-agent: *\nDisallow: /\nSitemap: https://tenador.com/sitemap.xml\n", version: current.json.version } });
  assert.equal(warned.status, 200, JSON.stringify(warned.json));
  assert.equal(warned.json.warnings.length, 1);
  assert.equal((await call(routes.robots.PUT, { method: "PUT", body: { text: "User-agent: *\nSitemap: https://tenador.com/sitemap.xml\n", version: current.json.version } })).status, 409);
  const reset = await call(routes.robots.DELETE, { method: "DELETE" });
  assert.equal(reset.status, 200);
  assert.equal((await call(routes.robots.GET)).json.isDefault, true);
});

test("sitemap settings are normalised on save", async () => {
  const current = await call(routes.sitemap.GET);
  const res = await call(routes.sitemap.PUT, { method: "PUT", body: { version: current.json.version, settings: { disabledTypes: ["product", "bogus"], excludedUrls: ["https://www.tenador.com/tennis/", "https://evil.com/x"] } } });
  assert.equal(res.status, 200, JSON.stringify(res.json));
  assert.deepEqual(res.json.settings, { disabledTypes: ["product"], excludedUrls: ["/tennis"] });
});

test("redirects: create, reject a chain, toggle, delete", async () => {
  const created = await call(routes.redirects.POST, { method: "POST", body: { source: "/old", destination: "/tennis", type: 301 } });
  assert.equal(created.status, 201, JSON.stringify(created.json));
  const chain = await call(routes.redirects.POST, { method: "POST", body: { source: "/older", destination: "/old" } });
  assert.equal(chain.status, 400);
  assert.ok(chain.json.errors.destination);
  const id = created.json.redirect._id;
  const off = await call(routes.redirect.PATCH, { method: "PATCH", params: { id }, body: { active: false } });
  assert.equal(off.status, 200, JSON.stringify(off.json));
  assert.equal(off.json.redirect.active, false);
  assert.equal(off.json.redirect.destination, "/tennis", "a partial update keeps the other fields");
  const list = await call(routes.redirects.GET);
  assert.equal(list.json.redirects.length, 1);
  assert.equal((await call(routes.redirect.DELETE, { method: "DELETE", params: { id } })).status, 200);
  assert.equal((await call(routes.redirect.DELETE, { method: "DELETE", params: { id } })).status, 404);
});

test("the list shows pages customised in the panel", async () => {
  const { json } = await call(routes.pages.GET, { url: "https://tenador.com/api/admin/seo/pages?q=blade" });
  assert.equal(json.items.length, 1);
  assert.equal(json.items[0].path, "/products/blade");
});

test("an edit page finds its item's public pages (one per sport where there are several)", async () => {
  const urls = (type, id) => call(routes.entityUrls.GET, { url: `https://tenador.com/api/admin/seo/entity-urls?type=${type}&id=${id}` });
  assert.deepEqual((await urls("product", ids.product)).json.pages.map((p) => p.path), ["/products/blade"]);
  assert.deepEqual((await urls("sport", ids.sport)).json.pages.map((p) => p.path), ["/tennis"]);
  assert.deepEqual((await urls("article", ids.article)).json.pages.map((p) => p.path), ["/content/guide/how-to"]);
  assert.deepEqual((await urls("cms", "about")).json.pages.map((p) => p.path), ["/about"]);
  assert.deepEqual((await urls("product", oid())).json.pages, [], "an item with no public page has none");
  assert.equal((await urls("bogus", ids.product)).status, 400);
  globalThis.__seoGranted = [];
  assert.equal((await urls("product", ids.product)).status, 403);
});

test("the list links a renamed page by its current URL, not the one saved with it", async () => {
  const products = mongoose.model("Product").collection;
  await products.updateOne({ _id: ids.product }, { $set: { slug: "blade-2" } });
  try {
    const { json } = await call(routes.pages.GET, { url: "https://tenador.com/api/admin/seo/pages" });
    const item = json.items.find((i) => i.key === `product:${ids.product}`);
    assert.ok(item, "the product's saved settings are listed");
    assert.equal(item.path, "/products/blade-2");
  } finally {
    await products.updateOne({ _id: ids.product }, { $set: { slug: "blade" } });
  }
});

test("a renamed sport page is listed under its new URL too (taxonomy key)", async () => {
  const { json: tennis } = await resolve("/tennis");
  assert.equal((await put({ url: "/tennis", version: tennis.version, seo: { title: "تنیس سفارشی" } })).status, 200);
  const sports = mongoose.model("Sport").collection;
  await sports.updateOne({ _id: ids.sport }, { $set: { slug: "tennis-2" } });
  try {
    const { json } = await call(routes.pages.GET, { url: "https://tenador.com/api/admin/seo/pages" });
    assert.equal(json.items.find((i) => i.key === tennis.page.key)?.path, "/tennis-2");
  } finally {
    await sports.updateOne({ _id: ids.sport }, { $set: { slug: "tennis" } });
  }
});
