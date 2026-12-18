/**
 * خواندنِ تنظیماتِ پنل سئو در صفحه‌های عمومی. کلید همیشه با seoKeys.js ساخته
 * می‌شود؛ مقدارِ خالی یعنی رفتارِ فعلیِ صفحه.
 */
import { getSeoOverrides } from "base/services/seo.service";
import { seoAltFor } from "@/lib/seo/seoFields";

export { getSeoOverrides as getPageSeo };

/** متنِ H1: مقدارِ پنل، وگرنه متنِ فعلیِ صفحه. */
export function seoH1(seo, fallback) {
  const value = typeof seo?.h1 === "string" ? seo.h1.trim() : "";
  return value || fallback;
}

/** true = H1 فقط در HTML (sr-only)؛ تیترِ دیده‌شده از ظاهرِ صفحه برداشته می‌شود. پیش‌فرض false. */
export function seoH1Hidden(seo) {
  return seo?.h1Hidden === true;
}

/** alt سفارشیِ یک تصویر یا undefined (تا کامپوننت alt فعلی‌اش را نگه دارد). */
export function seoImageAlt(seo, url) {
  return url ? seoAltFor(seo?.imageAlts, url, undefined) : undefined;
}
