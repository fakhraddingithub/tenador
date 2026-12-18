import test from "node:test";
import assert from "node:assert/strict";

process.env.NEXT_PUBLIC_SITE_URL = "https://tenador.com";
const {
  SEO_LIMITS, normalizeSeoPath, validateSeoInput, applySeoOverrides, seoAltFor,
} = await import("../src/lib/seo/seoFields.js");
const { listingTitle } = await import("../src/lib/seo/listingPagination.js");

test("normalizeSeoPath: absolute, relative, query, trailing slash and encoding meet", () => {
  assert.equal(normalizeSeoPath("https://tenador.com/tennis/racket/?page=2#x"), "/tennis/racket");
  assert.equal(normalizeSeoPath("https://www.tenador.com/tennis"), "/tennis");
  assert.equal(normalizeSeoPath("tenador.com/tennis"), "/tennis");
  assert.equal(normalizeSeoPath("/tennis//racket"), "/tennis/racket");
  assert.equal(normalizeSeoPath("/%D8%B1%D8%A7%DA%A9%D8%AA"), "/راکت");
  assert.equal(normalizeSeoPath("راکت"), "/راکت");
  assert.equal(normalizeSeoPath("/"), "/");
  assert.equal(normalizeSeoPath("https://tenador.com"), "/");
  assert.equal(normalizeSeoPath("https://evil.com/x"), null);
  assert.equal(normalizeSeoPath(""), null);
  assert.equal(normalizeSeoPath("/%E0%A4%A"), "/%E0%A4%A"); // broken escape is kept, never throws
});

test("validateSeoInput: whitespace is empty, absent keys stay absent, limits are enforced", () => {
  assert.equal(validateSeoInput({ title: "   " }).seo.title, "");
  const { seo } = validateSeoInput({ title: "x" });
  assert.equal("h1" in seo, false);
  assert.equal("description" in seo, false);
  const long = validateSeoInput({ title: "a".repeat(SEO_LIMITS.title + 1) });
  assert.ok(long.errors.title);
  assert.ok(validateSeoInput({ h1: 5 }).errors.h1);
});

test("validateSeoInput: h1Hidden is a real boolean, absent stays absent", () => {
  assert.equal("h1Hidden" in validateSeoInput({ h1: "x" }).seo, false);
  assert.equal(validateSeoInput({ h1Hidden: true }).seo.h1Hidden, true);
  assert.equal(validateSeoInput({ h1Hidden: false }).seo.h1Hidden, false);
  for (const bad of ["true", 1, null, {}]) assert.ok(validateSeoInput({ h1Hidden: bad }).errors.h1Hidden, String(bad));
});

test("validateSeoInput: canonical must be an absolute site URL", () => {
  assert.ok(validateSeoInput({ canonical: "/tennis" }).errors.canonical);
  assert.ok(validateSeoInput({ canonical: "https://evil.com/tennis" }).errors.canonical);
  assert.ok(validateSeoInput({ canonical: "http://tenador.com/tennis" }).errors.canonical);
  assert.equal(validateSeoInput({ canonical: "https://tenador.com/tennis/" }).seo.canonical, "https://tenador.com/tennis");
  assert.equal(validateSeoInput({ canonical: "" }).seo.canonical, "");
});

test("validateSeoInput: image alts dedupe by url and keep only meaningful entries", () => {
  const { seo } = validateSeoInput({ imageAlts: [
    { url: "https://ik.imagekit.io/a.jpg", alt: " one " },
    { url: "https://ik.imagekit.io/a.jpg", alt: "dup" },
    { url: "https://ik.imagekit.io/b.jpg", alt: "", decorative: true },
    { url: "https://ik.imagekit.io/c.jpg", alt: "" },
    { url: "", alt: "no url" },
  ] });
  assert.deepEqual(seo.imageAlts, [
    { url: "https://ik.imagekit.io/a.jpg", alt: "one", decorative: false },
    { url: "https://ik.imagekit.io/b.jpg", alt: "", decorative: true },
  ]);
  assert.ok(validateSeoInput({ imageAlts: "x" }).errors.imageAlts);
});

const base = () => ({
  title: "Default", description: "Default description", keywords: "a, b",
  alternates: { canonical: "https://tenador.com/x" },
  openGraph: { title: "Default", description: "Default description", url: "https://tenador.com/x" },
  twitter: { title: "Default", description: "Default description" },
});

test("applySeoOverrides: null or empty overrides return the metadata untouched", () => {
  const meta = base();
  assert.equal(applySeoOverrides(meta, null), meta);
  assert.deepEqual(applySeoOverrides(base(), { title: "", description: "", canonical: "", h1: "" }), base());
});

test("applySeoOverrides: title is absolute, description and social follow, keywords never change", () => {
  const out = applySeoOverrides(base(), { title: "T", description: "D", focusKeyword: "k" });
  assert.deepEqual(out.title, { absolute: "T" });
  assert.equal(out.description, "D");
  assert.equal(out.openGraph.title, "T");
  assert.equal(out.openGraph.description, "D");
  assert.equal(out.twitter.title, "T");
  assert.equal(out.keywords, "a, b");
  assert.equal(JSON.stringify(out).includes('"k"'), false);
});

test("applySeoOverrides: listing page 2 keeps its page suffix and its own canonical", () => {
  const out = applySeoOverrides(base(), { title: "T", canonical: "https://tenador.com/y" }, { page: 2 });
  assert.deepEqual(out.title, { absolute: listingTitle("T", 2) });
  assert.equal(out.alternates.canonical, "https://tenador.com/y?page=2");
  const first = applySeoOverrides(base(), { canonical: "https://tenador.com/y" });
  assert.equal(first.alternates.canonical, "https://tenador.com/y");
});

test("seoAltFor: saved alt, decorative empty, else the fallback", () => {
  const alts = [{ url: "a", alt: "Alt A", decorative: false }, { url: "b", alt: "", decorative: true }];
  assert.equal(seoAltFor(alts, "a", "fb"), "Alt A");
  assert.equal(seoAltFor(alts, "b", "fb"), "");
  assert.equal(seoAltFor(alts, "c", "fb"), "fb");
  assert.equal(seoAltFor(null, "c", "fb"), "fb");
});
