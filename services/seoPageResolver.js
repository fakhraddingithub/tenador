/**
 * پنل سئو: هر آدرسِ عمومی → «صفحه» با کلیدِ پایدار.
 *
 * این فایل خروجیِ فعلیِ صفحه (عنوان، توضیحات، H1…) را بازسازی نمی‌کند: پنل آن را
 * از خودِ صفحه‌ی زنده می‌خواند، پس آنچه نشان داده می‌شود دقیقاً همان است که گوگل
 * می‌بیند و منطقِ عنوان‌سازیِ صفحه‌ها دو نسخه نمی‌شود. کارِ اینجا فقط شناختنِ
 * صفحه است: کلید، نوع، محلِ ذخیره، تصویرها و لینکِ ویرایش.
 *
 * مسیرها دقیقاً مثلِ روت‌های (Site) پیموده می‌شوند؛ آدرسی که صفحه‌ی عمومی ندارد
 * (سبد، پنل، ورود…) null است.
 */
import mongoose from "mongoose";
import connectToDB from "base/configs/db";
import { normalizeSeoPath, absoluteSeoUrl } from "@/lib/seo/seoFields";
import { entitySeoKey, pathSeoKey, taxonomySeoKey, taxonomySeoKind, usedListingSeoKey } from "@/lib/seo/seoKeys";

/** صفحه‌های ثابتِ فهرستی/ابزاری (همان staticUrls در sitemap.js، بدونِ صفحه‌های CMS). */
export const SEO_STATIC_PAGES = {
  "/": { label: "صفحه اصلی", hasIntro: false },
  "/products": { label: "همه‌ی محصولات", hasIntro: true },
  "/ready-to-ship": { label: "کالاهای ارسال فوری", hasIntro: true },
  "/second-hand": { label: "بازار دست دوم", hasIntro: true },
  "/collection": { label: "کالکشن‌ها", hasIntro: true },
  "/content": { label: "مجله (فهرست مقالات)", hasIntro: false },
  "/match": { label: "ابزار انتخاب محصول", hasIntro: false },
  "/compare": { label: "مقایسه محصولات", hasIntro: false },
};

export const SEO_KIND_LABELS = {
  home: "صفحه اصلی",
  static: "صفحه ثابت",
  cms: "صفحه محتوایی",
  sport: "ورزش",
  brand: "برند",
  sportCategory: "دسته در ورزش",
  sportBrand: "برند در ورزش",
  sportCategoryBrand: "دسته + برند",
  sportBrandSerie: "سری",
  brandLimitedEdition: "لیمیتد ادیشن",
  product: "محصول",
  usedProduct: "محصول دست دوم",
  usedSportCategory: "دسته‌ی دست دوم",
  collection: "کالکشن",
  athlete: "ورزشکار",
  articleCategory: "دسته‌ی مقالات",
  article: "مقاله",
};

const PRIVATE_ROOTS = new Set(["p-admin", "p-user", "api", "_next", "cart", "checkout", "login-register", "auth"]);

const label = (entity) => entity?.title || entity?.name || "";
const pushImage = (images, url, imageLabel) => {
  if (typeof url === "string" && url.trim() && !images.some((img) => img.url === url)) images.push({ url, label: imageLabel });
};

function page({ key, kind, path, label: pageLabel, store = { type: "seoPage" }, images = [], hasIntro = false, editHref = "" }) {
  return { key, kind, kindLabel: SEO_KIND_LABELS[kind] || kind, path, url: absoluteSeoUrl(path), label: pageLabel, store, images, hasIntro, editHref };
}

async function resolveProduct(slug) {
  const Product = (await import("base/models/Product")).default;
  const product = await Product.findOne({ slug }).select("_id name slug mainImage gallery").lean();
  if (!product) return null;
  const images = [];
  pushImage(images, product.mainImage, "تصویر اصلی");
  (product.gallery || []).forEach((url, index) => pushImage(images, url, `گالری ${index + 1}`));
  return page({
    key: entitySeoKey("product", product._id), kind: "product", path: `/products/${product.slug}`,
    label: product.name, images, editHref: `/p-admin/admin-products/edit/${product._id}`,
  });
}

async function resolveUsedProduct(slug) {
  const UsedProduct = (await import("base/models/UsedProduct")).default;
  const lookup = mongoose.Types.ObjectId.isValid(slug) ? { $or: [{ slug }, { _id: slug }] } : { slug };
  const item = await UsedProduct.findOne(lookup).select("_id name slug images").lean();
  if (!item) return null;
  const images = [];
  (item.images || []).forEach((url, index) => pushImage(images, url, index === 0 ? "تصویر اصلی" : `گالری ${index + 1}`));
  return page({
    key: entitySeoKey("usedProduct", item._id), kind: "usedProduct", path: `/second-hand/${item.slug || item._id}`,
    label: item.name, images, editHref: `/p-admin/admin-secondHands/used-products/${item._id}/edit`,
  });
}

async function usedHeaderImage() {
  const SiteSetting = (await import("base/models/SiteSetting")).default;
  const setting = await SiteSetting.findOne({ key: "secondhand_header_image" }).select("value").lean();
  return setting?.value || "/images/used-products-hero.jpg";
}

async function resolveUsedListing(sportSlug, categorySlug) {
  const [{ default: Sport }, { default: Category }, { buildCategorySportMatch }] = await Promise.all([
    import("base/models/Sport"), import("base/models/Category"), import("base/utils/categorySportVisibility"),
  ]);
  const sport = await Sport.findOne({ slug: sportSlug }).select("_id slug title").lean();
  if (!sport) return null;
  const category = await Category.findOne({ slug: categorySlug, ...buildCategorySportMatch(sport._id) }).select("_id slug title").lean();
  if (!category) return null;
  // هدرِ همه‌ی صفحه‌های دست دوم یک تصویرِ سراسری است (SiteSetting)، نه تصویرِ دسته.
  const images = [];
  pushImage(images, await usedHeaderImage(), "تصویر هدر");
  return page({
    key: usedListingSeoKey(sport, category), kind: "usedSportCategory",
    path: `/second-hand/${sport.slug}/${category.slug}`, label: `${label(category)} ${label(sport)} دست دوم`, images, hasIntro: true,
  });
}

async function resolveCollection(slug) {
  const Event = (await import("base/models/Event")).default;
  const event = await Event.findOne({ slug, status: "active" }).select("_id name slug visualIdentity").lean();
  if (!event) return null;
  const vi = event.visualIdentity || {};
  const images = [];
  pushImage(images, vi.headerImage || vi.heroImage || vi.coverImage, "تصویر هدر");
  return page({
    key: entitySeoKey("collection", event._id), kind: "collection", path: `/collection/${event.slug}`, label: event.name,
    // عنوان و توضیحاتِ سئو همان فیلدهای فرمِ کالکشن‌اند (یک داده، دو فرم).
    store: { type: "event", id: String(event._id) }, images, hasIntro: true,
    editHref: `/p-admin/admin-events/campaigns/${event._id}`,
  });
}

async function resolveAthlete(slug) {
  const { getAthleteBySlug } = await import("@/lib/athleteService");
  const athlete = await getAthleteBySlug(slug);
  if (!athlete || athlete.error) return null;
  const images = [];
  pushImage(images, athlete.photo, "عکس پروفایل");
  return page({
    key: entitySeoKey("athlete", athlete._id), kind: "athlete", path: `/athletes/${athlete.slug}`,
    label: athlete.title || athlete.name, images, editHref: `/p-admin/admin-athletes/edit/${athlete._id}`,
  });
}

async function resolveArticle(categorySlug, articleSlug) {
  const { getPublicArticle } = await import("base/services/publicArticle.service");
  const result = await getPublicArticle(categorySlug, articleSlug);
  if (result?.kind !== "article") return null;
  const { article } = result;
  const images = [];
  pushImage(images, article.cover?.url, "تصویر شاخص");
  const { buildArticlePath } = await import("base/utils/articleSlug");
  return page({
    key: entitySeoKey("article", article._id), kind: "article",
    path: normalizeSeoPath(buildArticlePath(article.category.slug, article.slug)), label: article.title,
    store: { type: "article", id: String(article._id) }, images,
    editHref: `/p-admin/admin-articles/edit-article/${article._id}`,
  });
}

async function resolveArticleCategory(slug) {
  const { getPublicArticleCategory } = await import("base/services/publicArticle.service");
  const result = await getPublicArticleCategory(slug);
  const category = result?.category;
  if (!category) return null;
  return page({
    key: entitySeoKey("articleCategory", category._id), kind: "articleCategory", path: `/${category.slug}`,
    label: category.name, store: { type: "articleCategory", id: String(category._id) },
    editHref: "/p-admin/admin-articles/settings",
  });
}

function taxonomyEditHref(kind, filters) {
  const of = (name) => String(filters[name]?._id || "");
  switch (kind) {
    case "sport": return `/p-admin/admin-sports/edit/${of("sport")}`;
    case "brand": return `/p-admin/admin-brands/edit/${of("brand")}`;
    case "sportCategory": return `/p-admin/admin-categories/edit/${of("category")}`;
    case "sportBrandSerie": return `/p-admin/admin-brands/${of("brand")}/${of("serie")}/edit`;
    case "brandLimitedEdition": return `/p-admin/admin-brands/${of("brand")}/limited-editions/${of("limitedEdition")}/edit`;
    default: return "";
  }
}

async function resolveTaxonomy(segments) {
  const { resolvePageContext } = await import("base/services/query.service");
  const ctx = await resolvePageContext(segments, { includeBrandStats: false });
  if (ctx?.notFound || !ctx?.filters) return null;
  const { filters } = ctx;
  const kind = taxonomySeoKind(filters);
  const active = filters.limitedEdition || filters.serie || filters.brand || filters.category || filters.sport;
  const images = [];
  pushImage(images, active?.headImage || active?.image, "تصویر هدر");
  const pageLabel = ["sport", "category", "brand", "serie", "limitedEdition"].map((name) => label(filters[name])).filter(Boolean).join(" / ");
  return page({
    key: taxonomySeoKey(filters), kind, path: `/${segments.join("/")}`, label: pageLabel,
    images, hasIntro: true, editHref: taxonomyEditHref(kind, filters),
  });
}

/**
 * @returns {Promise<null | {key, kind, kindLabel, path, url, label, store, images, hasIntro, editHref}>}
 * path دیکدشده است (مثلِ normalizeSeoPath)؛ url نسخه‌ی کاملِ https آن.
 */
export async function resolveSeoPage(input) {
  const path = normalizeSeoPath(input);
  if (!path) return null;
  const segments = path.split("/").filter(Boolean);
  if (segments.some((segment) => segment.length > 200) || segments.length > 6) return null;
  if (segments.length && PRIVATE_ROOTS.has(segments[0])) return null;

  if (SEO_STATIC_PAGES[path]) {
    const { label: staticLabel, hasIntro } = SEO_STATIC_PAGES[path];
    return page({ key: pathSeoKey(path), kind: path === "/" ? "home" : "static", path, label: staticLabel, hasIntro });
  }

  await connectToDB();
  const [first, second, third] = segments;

  if (segments.length === 1) {
    const { PAGE_SLUGS } = await import("@/lib/pageDefaults");
    if (PAGE_SLUGS.includes(first)) {
      return page({ key: pathSeoKey(path), kind: "cms", path, label: first, editHref: `/p-admin/admin-pages/${first}` });
    }
  }
  if (first === "products") return segments.length === 2 ? resolveProduct(second) : null;
  if (first === "second-hand") {
    if (segments.length === 2) return resolveUsedProduct(second);
    if (segments.length === 3) return resolveUsedListing(second, third);
    return null;
  }
  if (first === "collection") return segments.length === 2 ? resolveCollection(second) : null;
  if (first === "athletes") return segments.length === 2 ? resolveAthlete(second) : null;
  if (first === "content") return segments.length === 3 ? resolveArticle(second, third) : null;
  if (first === "match" || first === "compare") return null;

  const taxonomy = await resolveTaxonomy(segments);
  if (taxonomy) return taxonomy;
  if (segments.length === 1) return resolveArticleCategory(first);
  return null;
}

