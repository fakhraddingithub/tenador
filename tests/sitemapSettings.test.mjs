import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

register("./aliasHooks.mjs", import.meta.url);
const { SITEMAP_TYPES, normalizeSitemapSettings, filterSitemapEntries } = await import("../src/lib/seo/sitemapSettings.js");

const e = (path) => ({ url: `https://tenador.com${path}`, changeFrequency: "weekly", priority: 0.7 });
const byType = () => ({
  static: [e(""), e("/products")],
  sport: [e("/tennis")],
  category: [e("/tennis/راکت")],
  product: [e("/products/blade-98"), e("/products/pro-staff")],
  article: [e("/content/guide/how-to")],
});

test("every type is a known sitemap section", () => {
  assert.equal(new Set(SITEMAP_TYPES).size, 14);
  for (const type of Object.keys(byType())) assert.ok(SITEMAP_TYPES.includes(type), type);
});

test("empty settings return every entry, in SITEMAP_TYPES order", () => {
  const out = filterSitemapEntries(byType(), normalizeSitemapSettings(null));
  assert.deepEqual(out.map((x) => x.url), [
    "https://tenador.com", "https://tenador.com/products", "https://tenador.com/tennis",
    "https://tenador.com/tennis/راکت", "https://tenador.com/products/blade-98",
    "https://tenador.com/products/pro-staff", "https://tenador.com/content/guide/how-to",
  ]);
});

test("a disabled type is dropped; unknown types are ignored", () => {
  const settings = normalizeSitemapSettings({ disabledTypes: ["product", "nope"] });
  assert.deepEqual(settings.disabledTypes, ["product"]);
  const out = filterSitemapEntries(byType(), settings);
  assert.ok(!out.some((x) => x.url.includes("/products/")));
  assert.ok(out.some((x) => x.url.endsWith("/products")), "the /products page is a static entry, not a product");
});

test("an excluded URL in any form is dropped", () => {
  const settings = normalizeSitemapSettings({ excludedUrls: ["https://www.tenador.com/tennis/%D8%B1%D8%A7%DA%A9%D8%AA/?page=2", "/products/pro-staff", "https://evil.com/x", ""] });
  assert.deepEqual(settings.excludedUrls, ["/tennis/راکت", "/products/pro-staff"]);
  const out = filterSitemapEntries(byType(), settings).map((x) => x.url);
  assert.ok(!out.includes("https://tenador.com/tennis/راکت"));
  assert.ok(!out.includes("https://tenador.com/products/pro-staff"));
  assert.ok(out.includes("https://tenador.com/products/blade-98"));
});

test("the homepage can be excluded and is matched as /", () => {
  const out = filterSitemapEntries(byType(), normalizeSitemapSettings({ excludedUrls: ["https://tenador.com/"] }));
  assert.ok(!out.some((x) => x.url === "https://tenador.com"));
});

test("a page whose canonical points elsewhere is dropped", () => {
  const out = filterSitemapEntries(byType(), normalizeSitemapSettings({}), { canonicalElsewhere: new Set(["/products/blade-98"]) });
  assert.ok(!out.some((x) => x.url.endsWith("/blade-98")));
});

test("an active redirect source is never listed (the sitemap lists 200 URLs only)", async () => {
  const { readFileSync } = await import("node:fs");
  const source = readFileSync(new URL("../src/app/sitemap.js", import.meta.url), "utf8");
  const helper = source.slice(source.indexOf("async function canonicalElsewherePaths"));
  assert.match(helper, /SeoRedirect\.find\(\{ active: true \}\)\.select\("source"\)/);
  assert.match(helper, /paths\.add\(redirect\.source\)/);
});
