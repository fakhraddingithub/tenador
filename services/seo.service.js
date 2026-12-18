import { unstable_cache } from "next/cache";
import connectToDB from "base/configs/db";
import "base/models/registerModels";
import SeoPage from "base/models/SeoPage";

export const SEO_CACHE_TAG = "seo";

const STORED_FIELDS = ["title", "description", "h1", "h1Hidden", "focusKeyword", "canonical", "introBlocks", "imageAlts"];

const isEmptyValue = (value) => (Array.isArray(value) ? value.length === 0 : !value);

function toOverrides(doc) {
  if (!doc) return null;
  return {
    key: doc.key,
    kind: doc.kind,
    path: doc.path || "",
    title: doc.title || "",
    description: doc.description || "",
    h1: doc.h1 || "",
    h1Hidden: doc.h1Hidden === true,
    focusKeyword: doc.focusKeyword || "",
    canonical: doc.canonical || "",
    introBlocks: doc.introBlocks || [],
    imageAlts: (doc.imageAlts || []).map(({ url, alt, decorative }) => ({ url, alt: alt || "", decorative: Boolean(decorative) })),
    updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
  };
}

const readOverrides = unstable_cache(
  async (key) => {
    await connectToDB();
    return JSON.parse(JSON.stringify(toOverrides(await SeoPage.findOne({ key }).lean())));
  },
  ["seo-page-overrides"],
  { revalidate: 3600, tags: [SEO_CACHE_TAG] },
);

/**
 * تنظیماتِ سئوی یک صفحه یا null. خطای دیتابیس صفحه را نمی‌اندازد: صفحه با
 * رفتارِ پیش‌فرضش رندر می‌شود.
 */
export async function getSeoOverrides(key) {
  if (!key) return null;
  try {
    return await readOverrides(key);
  } catch (err) {
    console.error("getSeoOverrides error:", err);
    return null;
  }
}

/** خواندنِ مستقیم (بدون کش) برای پنل. */
export async function readSeoOverridesFresh(key) {
  await connectToDB();
  return toOverrides(await SeoPage.findOne({ key }).lean());
}

/**
 * فقط کلیدهای آمده در seo نوشته می‌شوند. سندی که بعد از ذخیره هیچ مقداری ندارد
 * حذف می‌شود تا فهرستِ «صفحه‌های تنظیم‌شده» فقط صفحه‌های واقعاً سفارشی را نشان دهد.
 */
export async function saveSeoOverrides({ key, kind, path, seo, actor }) {
  await connectToDB();
  const $set = { kind, path: path || "", updatedBy: actor || null };
  for (const field of STORED_FIELDS) {
    if (seo?.[field] !== undefined) $set[field] = seo[field];
  }
  const doc = await SeoPage.findOneAndUpdate(
    { key },
    { $set },
    { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true },
  ).lean();
  if (STORED_FIELDS.every((field) => isEmptyValue(doc[field]))) {
    await SeoPage.deleteOne({ _id: doc._id });
    return null;
  }
  return toOverrides(doc);
}

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** فهرستِ صفحه‌های تنظیم‌شده برای پنل. */
export async function listSeoPages({ q = "", kind = "", page = 1, limit = 50 } = {}) {
  await connectToDB();
  const filter = {};
  if (q) filter.path = { $regex: escapeRegex(q), $options: "i" };
  if (kind) filter.kind = kind;
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const skip = (Math.max(Number(page) || 1, 1) - 1) * safeLimit;
  const [items, total] = await Promise.all([
    SeoPage.find(filter).select("key kind path title description h1 h1Hidden focusKeyword canonical updatedAt").sort({ updatedAt: -1 }).skip(skip).limit(safeLimit).lean(),
    SeoPage.countDocuments(filter),
  ]);
  return { items: items.map((item) => ({ ...toOverrides(item), introBlocks: undefined, imageAlts: undefined })), total };
}

// ─── تنظیماتِ سراسریِ سئو (robots.txt، sitemap) — SiteSetting با همان تگِ seo ───
const readSetting = unstable_cache(
  async (key) => {
    await connectToDB();
    const SiteSetting = (await import("base/models/SiteSetting")).default;
    const setting = await SiteSetting.findOne({ key }).lean();
    return setting ? { value: setting.value ?? null, updatedAt: setting.updatedAt ? new Date(setting.updatedAt).toISOString() : null } : null;
  },
  ["seo-setting"],
  { revalidate: 3600, tags: [SEO_CACHE_TAG] },
);

/** مقدارِ ذخیره‌شده یا null. خطای دیتابیس → null (صفحه با پیش‌فرض سرو می‌شود). */
export async function getSeoSetting(key) {
  try {
    return (await readSetting(key))?.value ?? null;
  } catch (err) {
    console.error("getSeoSetting error:", err);
    return null;
  }
}

/** برای پنل: بدونِ کش، همراهِ updatedAt (برای ۴۰۹ ِ ویرایشِ هم‌زمان). */
export async function readSeoSettingFresh(key) {
  await connectToDB();
  const SiteSetting = (await import("base/models/SiteSetting")).default;
  const setting = await SiteSetting.findOne({ key }).lean();
  return { value: setting?.value ?? null, updatedAt: setting?.updatedAt ? new Date(setting.updatedAt).toISOString() : null };
}

/** value: null یعنی «بازگشت به پیش‌فرض» (سند حذف می‌شود). */
export async function saveSeoSetting(key, value) {
  await connectToDB();
  const SiteSetting = (await import("base/models/SiteSetting")).default;
  if (value === null) {
    await SiteSetting.deleteOne({ key });
    return { value: null, updatedAt: null };
  }
  const doc = await SiteSetting.findOneAndUpdate({ key }, { $set: { value } }, { upsert: true, new: true }).lean();
  return { value: doc.value, updatedAt: new Date(doc.updatedAt).toISOString() };
}
