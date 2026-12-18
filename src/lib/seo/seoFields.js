/**
 * منطقِ خالصِ فیلدهای پنل سئو — بدونِ دیتابیس، قابل‌استفاده در سرور و کلاینت.
 *
 * قاعده‌ی اصلی: مقدارِ خالی یا فقط فاصله = «رفتارِ فعلیِ صفحه». کلیدی که در ورودی
 * نیامده در خروجی هم نیست (undefined ≠ "")، تا ذخیره‌ی یک فیلد بقیه را پاک نکند.
 */
import { listingCanonical, listingTitle } from "./listingPagination.js";

export const SEO_LIMITS = {
  title: 70,
  description: 320,
  h1: 200,
  focusKeyword: 100,
  canonical: 500,
  alt: 300,
  imageAlts: 200,
};

export const SEO_TEXT_FIELDS = ["title", "description", "h1", "focusKeyword", "canonical"];

const siteUrl = () => (process.env.NEXT_PUBLIC_SITE_URL || "https://tenador.com").replace(/\/+$/, "");
const siteHost = () => new URL(siteUrl()).host.replace(/^www\./, "");

function safeDecode(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * هر شکلِ آدرس (کامل، نسبی، فارسی یا کدشده، با query/اسلش) → مسیرِ دیکدشده‌ی یکتا.
 * آدرسِ دامنه‌ی دیگر → null.
 */
export function normalizeSeoPath(input) {
  let raw = String(input ?? "").trim();
  if (!raw) return null;
  if (!/^[a-z]+:\/\//i.test(raw) && /^(?:www\.)?[^/\s]+\.[a-z]{2,}(?:\/|$)/i.test(raw)) raw = `https://${raw}`;
  let path = raw;
  if (/^[a-z]+:\/\//i.test(raw)) {
    let url;
    try {
      url = new URL(raw);
    } catch {
      return null;
    }
    if (url.host.replace(/^www\./, "") !== siteHost()) return null;
    path = url.pathname;
  } else {
    path = raw.split(/[?#]/)[0];
  }
  path = safeDecode(path).replace(/\/{2,}/g, "/");
  if (!path.startsWith("/")) path = `/${path}`;
  if (path.length > 1) path = path.replace(/\/+$/, "");
  return path || "/";
}

/** آدرسِ کاملِ https همین سایت، بدونِ query و اسلشِ آخر. */
export function absoluteSeoUrl(path) {
  return path === "/" ? siteUrl() : `${siteUrl()}${path}`;
}

function cleanText(value, field, errors) {
  if (value == null) return "";
  if (typeof value !== "string") {
    errors[field] = "مقدار باید متن باشد";
    return "";
  }
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length > SEO_LIMITS[field]) errors[field] = `حداکثر ${SEO_LIMITS[field]} نویسه`;
  return text;
}

function cleanCanonical(value, errors) {
  const text = cleanText(value, "canonical", errors);
  if (!text || errors.canonical) return text;
  if (!text.startsWith("https://")) {
    errors.canonical = "آدرس کنونیکال باید کامل و با https باشد";
    return text;
  }
  const path = normalizeSeoPath(text);
  if (!path) {
    errors.canonical = "آدرس کنونیکال باید در همین سایت باشد";
    return text;
  }
  return absoluteSeoUrl(path);
}

function cleanImageAlts(value, errors) {
  if (value == null) return [];
  if (!Array.isArray(value)) {
    errors.imageAlts = "فهرست تصاویر نامعتبر است";
    return [];
  }
  const seen = new Set();
  const out = [];
  for (const item of value.slice(0, SEO_LIMITS.imageAlts)) {
    const url = typeof item?.url === "string" ? item.url.trim() : "";
    if (!url || seen.has(url)) continue;
    const decorative = item?.decorative === true;
    const alt = decorative ? "" : typeof item?.alt === "string" ? item.alt.replace(/\s+/g, " ").trim() : "";
    if (alt.length > SEO_LIMITS.alt) {
      errors.imageAlts = `متن جایگزین حداکثر ${SEO_LIMITS.alt} نویسه`;
      continue;
    }
    if (!alt && !decorative) continue;
    seen.add(url);
    out.push({ url, alt, decorative });
  }
  return out;
}

/** ورودیِ فرم → { seo, errors }. فقط کلیدهای آمده در body در seo هستند. */
export function validateSeoInput(body) {
  const input = body && typeof body === "object" && !Array.isArray(body) ? body : {};
  const errors = {};
  const seo = {};
  for (const field of SEO_TEXT_FIELDS) {
    if (input[field] === undefined) continue;
    seo[field] = field === "canonical" ? cleanCanonical(input[field], errors) : cleanText(input[field], field, errors);
  }
  if (input.h1Hidden !== undefined) {
    if (typeof input.h1Hidden === "boolean") seo.h1Hidden = input.h1Hidden;
    else errors.h1Hidden = "مقدار باید بله یا خیر باشد";
  }
  if (input.imageAlts !== undefined) seo.imageAlts = cleanImageAlts(input.imageAlts, errors);
  return { seo, errors };
}

/**
 * متادیتای پیش‌فرضِ صفحه + تنظیماتِ سئو. Focus Keyword و keywords هرگز دست نمی‌خورند.
 * page برای صفحه‌بندیِ فهرست‌ها: پسوندِ «صفحه n» و ?page=n حفظ می‌شود.
 */
export function applySeoOverrides(metadata, seo, { page = 1 } = {}) {
  if (!seo) return metadata;
  const title = typeof seo.title === "string" ? seo.title.trim() : "";
  const description = typeof seo.description === "string" ? seo.description.trim() : "";
  const canonical = typeof seo.canonical === "string" ? seo.canonical.trim() : "";
  if (!title && !description && !canonical) return metadata;

  const out = { ...metadata };
  if (title) {
    out.title = { absolute: listingTitle(title, page) };
    if (out.openGraph) out.openGraph = { ...out.openGraph, title };
    if (out.twitter) out.twitter = { ...out.twitter, title };
  }
  if (description) {
    out.description = description;
    if (out.openGraph) out.openGraph = { ...out.openGraph, description };
    if (out.twitter) out.twitter = { ...out.twitter, description };
  }
  if (canonical) {
    out.alternates = { ...(out.alternates || {}), canonical: listingCanonical(canonical, page) };
    if (out.openGraph) out.openGraph = { ...out.openGraph, url: canonical };
  }
  return out;
}

/** alt ذخیره‌شده؛ "" برای تصویرِ تزئینی؛ در غیر این صورت alt فعلی. */
export function seoAltFor(imageAlts, url, fallback) {
  const hit = Array.isArray(imageAlts) ? imageAlts.find((item) => item?.url === url) : null;
  if (!hit) return fallback;
  return hit.decorative ? "" : hit.alt || fallback;
}
