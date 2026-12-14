/**
 * تنظیماتِ sitemap در پنل سئو: خاموش‌کردنِ یک نوعِ صفحه و حذفِ آدرس‌های مشخص.
 * صفحه‌ای که کانونیکالش به جای دیگری اشاره می‌کند هم بیرون می‌ماند (sitemap فقط
 * آدرس‌های کانونیکال). خالص، بدونِ دیتابیس.
 */
import { normalizeSeoPath } from "./seoFields.js";

export const SITEMAP_SETTING_KEY = "seo_sitemap";
export const SITEMAP_MAX_EXCLUDED = 2000;

// یکی به ازای هر آرایه‌ی *Urls در src/app/sitemap.js، به همان ترتیب.
export const SITEMAP_TYPES = [
  "static", "sport", "category", "brand", "sportBrand", "categoryBrand", "serie",
  "limitedEdition", "product", "collection", "usedProduct", "usedCategory", "articleCategory", "article",
];

export const SITEMAP_TYPE_LABELS = {
  static: "صفحه‌های ثابت (خانه، فهرست‌ها، صفحه‌های محتوایی)",
  sport: "ورزش‌ها",
  category: "دسته‌ها",
  brand: "برندها",
  sportBrand: "برند در ورزش",
  categoryBrand: "دسته + برند",
  serie: "سری‌ها",
  limitedEdition: "لیمیتد ادیشن‌ها",
  product: "محصولات",
  collection: "کالکشن‌ها",
  usedProduct: "محصولاتِ دست دوم",
  usedCategory: "دسته‌های دست دوم",
  articleCategory: "دسته‌های مقالات",
  article: "مقالات",
};

/** @returns {{ disabledTypes: string[], excludedUrls: string[] }} — مسیرها نرمال و یکتا. */
export function normalizeSitemapSettings(value) {
  const disabledTypes = [...new Set((Array.isArray(value?.disabledTypes) ? value.disabledTypes : []).filter((type) => SITEMAP_TYPES.includes(type)))];
  const excludedUrls = [...new Set((Array.isArray(value?.excludedUrls) ? value.excludedUrls : []).map((url) => normalizeSeoPath(url)).filter(Boolean))]
    .slice(0, SITEMAP_MAX_EXCLUDED);
  return { disabledTypes, excludedUrls };
}

export function filterSitemapEntries(entriesByType, settings, { canonicalElsewhere = new Set() } = {}) {
  const disabled = new Set(settings?.disabledTypes || []);
  const excluded = new Set(settings?.excludedUrls || []);
  return SITEMAP_TYPES.filter((type) => !disabled.has(type)).flatMap((type) =>
    (entriesByType?.[type] || []).filter((item) => {
      const path = normalizeSeoPath(item.url);
      return path && !excluded.has(path) && !canonicalElsewhere.has(path);
    }),
  );
}
