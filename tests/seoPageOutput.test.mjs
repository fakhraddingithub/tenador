// Wiring checks for the SEO panel's output on public pages: every page applies the
// overrides, owns exactly one H1, and image alts come from the panel. Source-level,
// like productPageAudience.test.mjs, because these are server components.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const SITE = "src/app/(Site)";

const METADATA_PAGES = [
  `${SITE}/page.js`,
  `${SITE}/(sports)/[sportSlug]/page.jsx`,
  `${SITE}/(sports)/[sportSlug]/[...slug]/page.jsx`,
  `${SITE}/products/page.jsx`,
  `${SITE}/products/[productSlug]/page.jsx`,
  `${SITE}/ready-to-ship/page.jsx`,
  `${SITE}/second-hand/page.jsx`,
  `${SITE}/second-hand/[sportSlug]/page.jsx`,
  `${SITE}/second-hand/[sportSlug]/[categorySlug]/page.jsx`,
  `${SITE}/collection/page.jsx`,
  `${SITE}/collection/[collectionSlug]/page.jsx`,
  `${SITE}/content/page.jsx`,
  `${SITE}/athletes/[athleteSlug]/page.jsx`,
  "src/lib/pageMeta.js",
  "src/lib/articleSeo.js",
];

test("every public page passes its metadata through applySeoOverrides", () => {
  for (const file of METADATA_PAGES) {
    assert.match(read(file), /applySeoOverrides/, `${file} does not apply SEO overrides`);
  }
});

test("match and compare pages apply overrides on top of their layouts", () => {
  for (const file of [`${SITE}/match/page.jsx`, `${SITE}/compare/page.jsx`]) {
    assert.match(read(file), /applySeoOverrides/, file);
  }
});

test("listing pages render the SEO intro below their products", () => {
  for (const file of [
    `${SITE}/(sports)/[sportSlug]/page.jsx`,
    `${SITE}/(sports)/[sportSlug]/[...slug]/page.jsx`,
    `${SITE}/products/page.jsx`,
    `${SITE}/ready-to-ship/page.jsx`,
    `${SITE}/second-hand/page.jsx`,
    `${SITE}/second-hand/[sportSlug]/[categorySlug]/page.jsx`,
    `${SITE}/collection/page.jsx`,
    `${SITE}/collection/[collectionSlug]/page.jsx`,
  ]) {
    assert.match(read(file), /<SeoIntro\b/, `${file} has no SeoIntro`);
  }
});

test("the homepage H1 is visible and comes from the panel", () => {
  const home = read(`${SITE}/page.js`);
  assert.doesNotMatch(home, /<h1 className="sr-only"/);
  assert.match(home, /<h1[^>]*>\{seoH1\(/);
});

test("ready-to-ship has a single H1", () => {
  const page = read(`${SITE}/ready-to-ship/page.jsx`);
  assert.equal((page.match(/<h1\b/g) || []).length, 0, "the hero owns the H1; the page must not add a second");
});

test("the header block is not a second H1 inside articles or mini articles", () => {
  const renderer = read("src/components/features/articles/ArticleBlockRenderer.jsx");
  assert.match(renderer, /export function ArticleHeaderBlock\(\{ block, headingTag/);
  // in-flow header (mini articles, intros, previews): the page already has its H1
  assert.match(renderer, /<SportHero image=\{data\.url\} title=\{data\.title\} alt=\{data\.title\} headingTag="p" \/>/);
  assert.match(read("src/components/features/articles/PublicArticlePage.jsx"), /<ArticleHeaderBlock block=\{header\} headingTag="p" \/>/);
  const hero = read("src/components/templates/sports/SportHero.jsx");
  assert.match(hero, /headingTag = "h1"/);
});

test("product galleries take alts from the panel", () => {
  const gallery = read("src/components/templates/product/ProductGallery.jsx");
  assert.match(gallery, /seoAltFor\(alts/);
  for (const file of ["src/components/templates/product/ProductClientSection.jsx", "src/components/templates/secondHand/Usedproductclientsection.jsx"]) {
    assert.match(read(file), /alts=\{/, file);
  }
});

test("pages that own an H1 accept the panel's H1", () => {
  assert.match(read("src/components/templates/sports/BrandGroupedView.jsx"), /h1Override/);
  assert.match(read("src/components/templates/sports/SerieGroupedView.jsx"), /h1Override/);
  assert.match(read("src/components/templates/product/ProductHeader.jsx"), /h1Override/);
  assert.match(read("src/components/features/brands/BrandBrochure.jsx"), /h1Override/);
  assert.match(read("src/components/features/articles/PublicArticlePage.jsx"), /seo\?\.h1/);
  assert.match(read("src/components/features/articles/ArticleCategoryPage.jsx"), /seo\?\.h1/);
  assert.match(read("src/components/pages/SectionRenderer.jsx"), /h1Override/);
});

test("focus keyword never reaches the HTML", () => {
  for (const file of [...METADATA_PAGES, "src/lib/seo/seoFields.js", "src/lib/seo/pageSeo.js"]) {
    const src = read(file);
    assert.doesNotMatch(src.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, ""), /focusKeyword\s*[,}\]]|keywords:\s*[^,\n]*focusKeyword/, file);
  }
});

test("article and article-category metadata follow the panel rules", async () => {
  const { register } = await import("node:module");
  register("./aliasHooks.mjs", import.meta.url);
  const { articleMetadata, articleCategoryMetadata } = await import("../src/lib/articleSeo.js");
  const base = { title: "راهنما", slug: "how-to", excerpt: "خلاصه", category: { slug: "guide", name: "راهنما" }, cover: {} };

  const plain = articleMetadata({ ...base, seo: {} });
  assert.equal(plain.title, "راهنما", "no SEO title → the article title, still templated by the layout");
  assert.match(plain.alternates.canonical, /\/content\/guide\/how-to$/);

  const custom = articleMetadata({ ...base, seo: { title: "عنوان سفارشی", description: "توضیح", canonicalUrl: "https://tenador.com/content/guide/other", ogTitle: "عنوان شبکه‌ها", h1: "H1", focusKeyword: "کلیدی" } });
  assert.deepEqual(custom.title, { absolute: "عنوان سفارشی" });
  assert.equal(custom.description, "توضیح");
  assert.equal(custom.alternates.canonical, "https://tenador.com/content/guide/other");
  assert.equal(custom.openGraph.title, "عنوان شبکه‌ها", "the article's own social title still wins");
  assert.doesNotMatch(JSON.stringify(custom), /کلیدی/, "focus keyword never reaches metadata");

  const category = articleCategoryMetadata({ name: "راهنما", slug: "guide", seo: { canonicalUrl: "/guide-2" } });
  assert.equal(category.alternates.canonical, "https://tenador.com/guide-2");
  assert.equal(category.title, "راهنما");
});

test("a brochure's panel H1 replaces the visible header title, never a hidden H1 beside it", () => {
  const brochure = read("src/components/features/brands/BrandBrochure.jsx");
  assert.doesNotMatch(brochure, /sr-only">\{h1Override\}/, "the panel H1 must not be a hidden second heading");
  assert.doesNotMatch(brochure, /headingTag=\{h1Override/, "the visible header stays the H1");
  assert.match(brochure, /title: h1Override/, "the override becomes the header's own title");
  // بدونِ هدرِ عنوان‌دار همان H1 ِ کمکیِ قبلی است، با متنِ پنل اگر باشد.
  assert.match(brochure, /<h1 className="sr-only">\{h1Override \|\| brandName\}<\/h1>/);
});
