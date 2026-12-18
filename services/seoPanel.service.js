/**
 * پنل سئو: خواندن و نوشتنِ تنظیماتِ یک صفحه، هر جا که ذخیره می‌شوند.
 *
 * | store         | کجا                                                              |
 * |---------------|------------------------------------------------------------------|
 * | seoPage       | SeoPage                                                          |
 * | article       | article.seo (canonical → seo.canonicalUrl) و cover.alt           |
 * | articleCategory | category.seo                                                    |
 * | event         | عنوان و توضیحات در event.seo (همان فیلدهای فرمِ کالکشن)، بقیه در SeoPage |
 *
 * «یک داده، دو فرم»: فرمِ مقاله/کالکشن و پنل یک مقدار را می‌خوانند و می‌نویسند.
 * version از updatedAt ِ همان سندها ساخته می‌شود؛ نسخه‌ی کهنه → ۴۰۹.
 */
import connectToDB from "base/configs/db";
import { readSeoOverridesFresh, saveSeoOverrides } from "base/services/seo.service";
import { resolveSeoPage } from "base/services/seoPageResolver";
import { absoluteSeoUrl, normalizeSeoPath, validateSeoInput } from "@/lib/seo/seoFields";
import { sanitizeArticleBlocks } from "@/lib/articleValidation";

const iso = (date) => (date ? new Date(date).toISOString() : "");
const model = async (name) => (await import(`base/models/${name}`)).default;

/** canonical ِ ذخیره‌شده (نسبی یا کامل) → همان شکلی که پنل نشان می‌دهد. */
function shownCanonical(value) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) return "";
  if (text.startsWith("/") && !text.startsWith("//")) return absoluteSeoUrl(normalizeSeoPath(text));
  return text;
}

const fromOverrides = (ov) => ({
  title: ov?.title || "",
  description: ov?.description || "",
  h1: ov?.h1 || "",
  h1Hidden: ov?.h1Hidden === true,
  focusKeyword: ov?.focusKeyword || "",
  canonical: ov?.canonical || "",
  introBlocks: ov?.introBlocks || [],
  imageAlts: ov?.imageAlts || [],
});

const fromOwnSeo = (seo) => ({
  title: seo?.title || "",
  description: seo?.description || "",
  h1: seo?.h1 || "",
  h1Hidden: seo?.h1Hidden === true,
  focusKeyword: seo?.focusKeyword || "",
  canonical: shownCanonical(seo?.canonicalUrl),
  introBlocks: [],
  imageAlts: [],
});

async function loadState(page) {
  await connectToDB();
  const { store } = page;
  if (store.type === "article") {
    const Article = await model("Article");
    const doc = await Article.findById(store.id).select("seo cover updatedAt").lean();
    const seo = fromOwnSeo(doc?.seo);
    if (doc?.cover?.url && doc.cover.alt) seo.imageAlts = [{ url: doc.cover.url, alt: doc.cover.alt, decorative: false }];
    return { seo, version: iso(doc?.updatedAt), stamp: doc?.updatedAt };
  }
  if (store.type === "articleCategory") {
    const ArticleCategory = await model("ArticleCategory");
    const doc = await ArticleCategory.findById(store.id).select("seo updatedAt").lean();
    return { seo: fromOwnSeo(doc?.seo), version: iso(doc?.updatedAt), stamp: doc?.updatedAt };
  }
  const ov = await readSeoOverridesFresh(page.key);
  if (store.type === "event") {
    const Event = await model("Event");
    const doc = await Event.findById(store.id).select("seo updatedAt").lean();
    return {
      seo: { ...fromOverrides(ov), title: doc?.seo?.title || "", description: doc?.seo?.description || "" },
      version: `${iso(doc?.updatedAt)}|${ov?.updatedAt || ""}`,
      stamp: doc?.updatedAt,
    };
  }
  return { seo: fromOverrides(ov), version: ov?.updatedAt || "" };
}

/** ورودیِ پنل یک URL است؛ کلید و محلِ ذخیره همیشه سمتِ سرور از نو شناخته می‌شوند. */
export async function readPanelPage(url) {
  const page = await resolveSeoPage(url);
  if (!page) return null;
  const { seo, version } = await loadState(page);
  return { page, seo, version };
}

async function canonicalError(canonical, page) {
  const target = await resolveSeoPage(canonical);
  if (!target) return { error: "این آدرس صفحه‌ی عمومیِ شناخته‌شده‌ای در سایت نیست." };
  // به خودش = پیش‌فرض؛ متنِ URL ذخیره نمی‌شود تا با تغییرِ اسلاگ کنونیکال به صفحه‌ی ۴۰۴ اشاره نکند.
  if (target.key === page.key) return { url: "" };
  const SeoRedirect = await model("SeoRedirect");
  if (await SeoRedirect.exists({ source: target.path, active: true })) return { error: "این آدرس ریدایرکت می‌شود و نمی‌تواند کنونیکال باشد." };
  if (target.store.type === "article" || target.store.type === "articleCategory") {
    const Model = await model(target.store.type === "article" ? "Article" : "ArticleCategory");
    if (await Model.exists({ _id: target.store.id, "seo.noIndex": true })) return { error: "این صفحه noindex است و نمی‌تواند کنونیکال باشد." };
  }
  return { url: absoluteSeoUrl(target.path) };
}

async function validatePanelInput(page, input) {
  const { seo, errors } = validateSeoInput(input);
  if (input?.introBlocks !== undefined) {
    if (!page.hasIntro) errors.introBlocks = "این صفحه متنِ معرفی ندارد.";
    else {
      const blockErrors = {};
      // بلوکِ «هدر» یک H1 است و صفحه H1 ِ خودش را دارد: به متنِ معرفی راه ندارد.
      seo.introBlocks = sanitizeArticleBlocks(input.introBlocks, blockErrors).filter((block) => block.type !== "header");
      const first = Object.values(blockErrors)[0];
      if (first) errors.introBlocks = String(first);
    }
  }
  if (seo.imageAlts) {
    const own = new Set(page.images.map((image) => image.url));
    seo.imageAlts = seo.imageAlts.filter((item) => own.has(item.url));
    // تصویرِ شاخصِ مقاله تزئینی نیست؛ alt خالی همان رفتارِ فعلی (عنوانِ مقاله) است.
    if (page.store.type === "article") seo.imageAlts = seo.imageAlts.filter((item) => !item.decorative);
  }
  if (seo.canonical && !errors.canonical) {
    const result = await canonicalError(seo.canonical, page);
    if (result.error) errors.canonical = result.error;
    else seo.canonical = result.url;
  }
  return { seo, errors };
}

class StaleError extends Error {}

async function write(page, seo, state, actor) {
  const { store } = page;
  if (store.type === "article" || store.type === "articleCategory") {
    const Model = await model(store.type === "article" ? "Article" : "ArticleCategory");
    const $set = {};
    for (const field of ["title", "description", "h1", "h1Hidden", "focusKeyword"]) if (seo[field] !== undefined) $set[`seo.${field}`] = seo[field];
    if (seo.canonical !== undefined) $set["seo.canonicalUrl"] = seo.canonical;
    if (seo.imageAlts !== undefined && store.type === "article") $set["cover.alt"] = seo.imageAlts[0]?.alt || "";
    if (!Object.keys($set).length) return;
    const result = await Model.updateOne({ _id: store.id, updatedAt: state.stamp }, { $set, $currentDate: { updatedAt: true } });
    if (!result.matchedCount) throw new StaleError();
    return;
  }
  let rest = seo;
  if (store.type === "event") {
    const { title, description, ...others } = seo;
    rest = others;
    const $set = {};
    if (title !== undefined) $set["seo.title"] = title;
    if (description !== undefined) $set["seo.description"] = description;
    if (Object.keys($set).length) {
      const Event = await model("Event");
      const result = await Event.updateOne({ _id: store.id, updatedAt: state.stamp }, { $set });
      if (!result.matchedCount) throw new StaleError();
    }
  }
  // ponytail: بررسیِ نسخه‌ی SeoPage پیش از نوشتن است، نه اتمیک؛ دو ذخیره‌ی هم‌ثانیه
  // می‌توانند هر دو بگذرند (آخری می‌ماند). اگر مهم شد: findOneAndUpdate با شرطِ updatedAt.
  if (Object.keys(rest).length) await saveSeoOverrides({ key: page.key, kind: page.kind, path: page.path, seo: rest, actor });
}

/**
 * @returns {{status: 200, body} | {status: 400|404|409, body}}
 */
export async function savePanelPage({ url, version, seo: input, actor }) {
  const page = await resolveSeoPage(url);
  if (!page) return { status: 404, body: { error: "این آدرس صفحه‌ی عمومیِ قابلِ تنظیم نیست." } };
  const state = await loadState(page);
  const stale = () => ({ status: 409, body: { error: "این صفحه از وقتی باز کردید تغییر کرده است. صفحه را دوباره بارگذاری کنید.", seo: state.seo, version: state.version } });
  if (String(version ?? "") !== state.version) return stale();

  const { seo, errors } = await validatePanelInput(page, input);
  if (Object.keys(errors).length) return { status: 400, body: { error: Object.values(errors)[0], errors } };

  try {
    await write(page, seo, state, actor);
  } catch (err) {
    if (err instanceof StaleError) return stale();
    throw err;
  }
  const after = await loadState(page);
  return { status: 200, body: { page, seo: after.seo, version: after.version }, changed: seo };
}

export const SEO_ENTITY_TYPES = ["sport", "category", "brand", "serie", "limitedEdition", "product", "usedProduct", "event", "athlete", "article", "articleCategory", "cms"];

async function candidatePaths(type, id) {
  const one = async (name, select) => (await model(name)).findById(id).select(select).lean();
  const sportSlugs = async () => (await (await model("Sport")).find({ slug: { $nin: ["", null] } }).select("slug").lean()).map((s) => s.slug);
  switch (type) {
    case "cms": return [`/${id}`];
    case "sport": { const doc = await one("Sport", "slug"); return doc ? [`/${doc.slug}`] : []; }
    case "brand": { const doc = await one("Brand", "slug"); return doc ? [`/${doc.slug}`] : []; }
    case "category": {
      const doc = await one("Category", "slug");
      return doc ? (await sportSlugs()).map((sport) => `/${sport}/${doc.slug}`) : [];
    }
    case "serie": {
      const doc = await one("Serie", "slug brand");
      const brand = doc && (await (await model("Brand")).findById(doc.brand).select("slug").lean());
      return brand ? (await sportSlugs()).map((sport) => `/${sport}/${brand.slug}/${doc.slug}`) : [];
    }
    case "limitedEdition": {
      const doc = await one("LimitedEdition", "slug brand");
      const brand = doc && (await (await model("Brand")).findById(doc.brand).select("slug").lean());
      return brand ? [`/${brand.slug}/${doc.slug}`] : [];
    }
    case "product": { const doc = await one("Product", "slug"); return doc ? [`/products/${doc.slug}`] : []; }
    case "usedProduct": { const doc = await one("UsedProduct", "slug"); return doc ? [`/second-hand/${doc.slug || id}`] : []; }
    case "event": { const doc = await one("Event", "slug"); return doc ? [`/collection/${doc.slug}`] : []; }
    case "athlete": { const doc = await one("Athlete", "slug"); return doc ? [`/athletes/${doc.slug}`] : []; }
    case "articleCategory": { const doc = await one("ArticleCategory", "slug"); return doc ? [`/${doc.slug}`] : []; }
    case "article": {
      const doc = await one("Article", "slug category");
      const category = doc && (await (await model("ArticleCategory")).findById(doc.category).select("slug").lean());
      if (!category) return [];
      const { buildArticlePath } = await import("base/utils/articleSlug");
      return [buildArticlePath(category.slug, doc.slug)];
    }
    default: return [];
  }
}

/**
 * صفحه‌های عمومیِ یک مورد (برای دکمه‌ی «سئو» در فرم‌های ویرایش). هر نامزد از همان
 * resolver ِ پنل رد می‌شود و فقط صفحه‌ای می‌ماند که واقعاً مالِ همین مورد است؛ پس
 * سری/دسته‌ای که در چند ورزش محصول دارد چند صفحه دارد و موردِ بی‌صفحه هیچ.
 */
export async function entitySeoPages(type, id) {
  await connectToDB();
  if (type !== "cms" && !(await import("mongoose")).default.isValidObjectId(id)) return [];
  const paths = await candidatePaths(type, id);
  const pages = await Promise.all(paths.map((path) => resolveSeoPage(path).catch(() => null)));
  return pages
    .filter((page) => page && (type === "cms" ? page.kind === "cms" : page.key.includes(String(id))))
    .map((page) => ({ path: page.path, url: page.url, label: page.label, kindLabel: page.kindLabel }));
}

// نوعِ کلیدِ موجودیت → نوعِ candidatePaths.
const KEY_ENTITY_TYPES = { product: "product", usedProduct: "usedProduct", collection: "event", athlete: "athlete", article: "article", articleCategory: "articleCategory" };
const TAXONOMY_MODELS = { sport: "Sport", category: "Category", brand: "Brand", serie: "Serie", limitedEdition: "LimitedEdition" };

/**
 * آدرسِ فعلیِ صفحه‌ی یک کلید. SeoPage.path فقط هنگامِ ذخیره به‌روز می‌شود، پس بعد از
 * تغییرِ اسلاگ کهنه است؛ اینجا از روی شناسه‌های کلید دوباره ساخته و با resolver تأیید
 * می‌شود. اگر ساخته نشد (مثلاً دسته‌ی دست دوم) همان path ِ ذخیره‌شده برمی‌گردد.
 */
export async function currentSeoPath(key, storedPath = "") {
  try {
    const [kind, rest = ""] = String(key).split(/:(.*)/s);
    let candidates = [];
    if (kind === "path") return rest;
    if (KEY_ENTITY_TYPES[kind]) candidates = await candidatePaths(KEY_ENTITY_TYPES[kind], rest);
    else if (kind === "taxonomy") {
      const parts = Object.fromEntries(rest.split(",").map((pair) => pair.split("=")));
      const slugs = [];
      for (const [name, modelName] of Object.entries(TAXONOMY_MODELS)) {
        if (!parts[name]) continue;
        const doc = await (await model(modelName)).findById(parts[name]).select("slug").lean();
        if (!doc?.slug) return storedPath;
        slugs.push(doc.slug);
      }
      candidates = [`/${slugs.join("/")}`];
    }
    for (const path of candidates) {
      const page = await resolveSeoPage(path).catch(() => null);
      if (page?.key === key) return page.path;
    }
  } catch (err) {
    console.error("[seo] current path failed:", key, err?.message || err);
  }
  return storedPath;
}
