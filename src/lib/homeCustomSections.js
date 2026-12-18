import { ARTICLE_BLOCK_TYPES } from "@/lib/articleBlockTypes";

/**
 * «سکشن کاستوم» صفحه اصلی: سکشنی که ادمین با بلوک‌های مقاله می‌سازد و جایش را
 * بینِ بخش‌های ثابتِ صفحه اصلی انتخاب می‌کند. این فایل خالص است (بدونِ mongoose)
 * تا هم API و هم صفحه‌ی پنل و هم page.js همین یک فهرست را بخوانند.
 *
 * هر جایگاه = «بعد از» یک بخشِ ثابت (بجز `top`). ترتیبِ این آرایه همان ترتیبِ
 * بخش‌ها در src/app/(Site)/page.js است؛ اگر بخشی آنجا جابه‌جا شد، اینجا هم.
 * کلیدها در دیتابیس ذخیره می‌شوند: تغییرِ نام یعنی مهاجرت، برچسب آزاد است.
 */
const FIXED_SECTIONS = [
  ["top", null],
  ["afterHero", "اسلایدر اصلی"],
  ["afterBanners", "بنرهای گرید"],
  ["afterSports", "ورزش‌ها"],
  ["afterToolBanners", "بنرهای مقایسه و انتخاب هوشمند"],
  ["afterBestSellers", "پرفروش‌ها"],
  ["afterOffers", "شگفت‌انگیزها"],
  ["afterRolandGarros", "بنر رولند گاروس"],
  ["afterBrands", "نوار برندها"],
  ["afterArticles", "مقالات منتخب"],
  ["bottom", "ورزشکاران"],
];

/** `after` نامِ بخشِ ثابتی است که جایگاه زیرِ آن است (`top`: بالای همه). */
export const HOME_CUSTOM_SECTION_SLOTS = FIXED_SECTIONS.map(([key, after]) => ({
  key,
  after,
  label: after ? `بعد از ${after}` : "بالای صفحه (قبل از اسلایدر اصلی)",
}));

export const HOME_CUSTOM_SECTION_SLOT_KEYS = HOME_CUSTOM_SECTION_SLOTS.map((slot) => slot.key);
export const DEFAULT_HOME_CUSTOM_SECTION_SLOT = "bottom";
export const HOME_CUSTOM_SECTIONS_CACHE_TAG = "home-custom-sections";
export const HOME_CUSTOM_SECTION_NAME_MAX = 120;

/** «هدر» راه ندارد: صفحه اصلی H1 ِ خودش را دارد (همان قاعده‌ی صفحاتِ CMS). */
export const HOME_CUSTOM_SECTION_BLOCK_TYPES = ARTICLE_BLOCK_TYPES.filter((type) => type !== "header");

/**
 * فیلدهای غیرِ بلوکیِ یک سکشن. `undefined ≠ مقدار`: کلیدی که نیامده دست نمی‌خورد،
 * پس ویرایشِ جایگاه هرگز نام یا وضعیت را پاک نمی‌کند.
 *
 * @returns {{ meta: object, error: string | null }}
 */
export function sanitizeHomeCustomSectionMeta(input, { requireName = false } = {}) {
  const meta = {};
  const body = input && typeof input === "object" ? input : {};

  if (body.name !== undefined || requireName) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) return { meta, error: "نام سکشن را وارد کنید" };
    if (name.length > HOME_CUSTOM_SECTION_NAME_MAX) return { meta, error: "نام سکشن بیش از حد طولانی است" };
    meta.name = name;
  }
  if (body.position !== undefined) {
    if (!HOME_CUSTOM_SECTION_SLOT_KEYS.includes(body.position)) return { meta, error: "جایگاه سکشن معتبر نیست" };
    meta.position = body.position;
  }
  if (body.enabled !== undefined) {
    if (typeof body.enabled !== "boolean") return { meta, error: "وضعیت نمایش معتبر نیست" };
    meta.enabled = body.enabled;
  }
  if (body.order !== undefined) {
    if (!Number.isInteger(body.order) || body.order < 0) return { meta, error: "ترتیب سکشن معتبر نیست" };
    meta.order = body.order;
  }
  return { meta, error: null };
}

/** سکشن‌های فعال، دسته‌بندی‌شده بر اساسِ جایگاه (ترتیب از ورودی حفظ می‌شود). */
export function groupHomeCustomSections(sections) {
  const bySlot = {};
  for (const section of Array.isArray(sections) ? sections : []) {
    if (!section?.enabled || !HOME_CUSTOM_SECTION_SLOT_KEYS.includes(section.position)) continue;
    if (!Array.isArray(section.blocks) || section.blocks.length === 0) continue;
    (bySlot[section.position] ||= []).push(section);
  }
  return bySlot;
}
