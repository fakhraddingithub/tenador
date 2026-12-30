import { ARTICLE_BLOCK_TYPES } from "@/lib/articleBlockTypes";

/**
 * تنظیماتِ صفحه‌ی «تخفیف‌ها» (/discounts) — یک سند در SiteSetting با کلیدِ `discounts_page`:
 * تصویر و عنوانِ هدر + دو مینی‌مقاله (بالا: `blocks`، پایین: `blocksBottom`).
 * این فایل خالص است (بدون DB/React) تا سرور، فرمِ پنل و تست از همین یکی بخوانند.
 */
export const DISCOUNTS_PAGE_SETTING_KEY = "discounts_page";
export const DISCOUNTS_PAGE_CACHE_TAG = "discounts-page";
export const DISCOUNTS_PAGE_DEFAULT_TITLE = "تخفیف‌ها";
export const DISCOUNTS_PAGE_TITLE_MAX = 120;

/** «هدر» راه ندارد: صفحه هدرِ خودش را دارد که از همین تنظیمات می‌آید. */
export const DISCOUNTS_PAGE_BLOCK_TYPES = ARTICLE_BLOCK_TYPES.filter((type) => type !== "header");

const text = (value) => (typeof value === "string" ? value.trim() : "");
const list = (value) => (Array.isArray(value) ? value : []);

/** شکلِ کاملِ تنظیمات؛ خالی ماندنِ عنوان/تصویر یعنی پیش‌فرضِ صفحه. */
export const normalizeDiscountsPage = (value) => ({
  title: text(value?.title),
  image: text(value?.image),
  blocks: list(value?.blocks),
  blocksBottom: list(value?.blocksBottom),
});

/**
 * `undefined ≠ ""`: کلیدی که نیامده دست نمی‌خورد؛ فرمِ هدر و ویرایشگرِ مینی‌مقاله
 * همین یک API را صدا می‌زنند و نباید بخشِ همدیگر را پاک کنند.
 */
export function validateDiscountsHeader(body) {
  const values = {};
  const errors = {};
  if (body?.title !== undefined) {
    values.title = text(body.title);
    if (values.title.length > DISCOUNTS_PAGE_TITLE_MAX) errors.title = `عنوان حداکثر ${DISCOUNTS_PAGE_TITLE_MAX} نویسه است`;
  }
  if (body?.image !== undefined) {
    values.image = text(body.image);
    if (values.image && (values.image.length > 2048 || !/^https:\/\/\S+$/.test(values.image))) errors.image = "آدرس تصویر هدر معتبر نیست";
  }
  return { values, errors };
}
