import { revalidatePath, revalidateTag } from "next/cache";
import { after } from "next/server";
import { dangerouslyDeleteByTag } from "@vercel/functions";
import { SPORT_PAGES_CDN_TAG } from "@/lib/cdnCacheTags";

/**
 * تمام تگ‌های محتوایی کش‌شده را باطل می‌کند.
 * چون عملیات ادمین کم‌تکرار است، باطل‌سازی گسترده امن‌تر از باطل‌سازی ناقص است
 * (هیچ‌وقت داده‌ی قدیمی به کاربر نشان داده نمی‌شود).
 *
 * این تابع را پس از هر mutation (ساخت/ویرایش/حذف) روی محتوای عمومی صدا بزنید.
 */
const CONTENT_TAGS = [
  "products",
  "navbar",
  "banners",
  "athletes",
  "sports",
  "categories",
  "brands",
  "series",
  "limited-editions",
  "events",
];

export function revalidateContent(tags = CONTENT_TAGS) {
  for (const tag of tags) {
    try {
      revalidateTag(tag);
    } catch {
      // در محیط‌هایی که revalidateTag در دسترس نیست بی‌صدا رد شو
    }
  }
  if (tags.includes("products")) refreshDiscountSelections();
}

/**
 * تغییرِ محصول می‌تواند عضویتش در قوانینِ تخفیفِ «محصولات منتخب» را عوض کند (محصولِ
 * جدیدِ یک دسته، رنگِ عوض‌شده، …). بعد از پاسخ اجرا می‌شود و ذخیره‌ی ادمین منتظرش
 * نمی‌ماند؛ فقط اگر چیزی واقعاً عوض شد کشِ قیمت‌ها دوباره باطل می‌شود.
 */
function refreshDiscountSelections() {
  try {
    after(async () => {
      try {
        const { syncDiscountSelections } = await import("base/services/discountSelection.service");
        if (await syncDiscountSelections()) for (const tag of ["products", "events"]) revalidateTag(tag);
      } catch (error) {
        console.error("[revalidate:discountSelections]", error);
      }
    });
  } catch {
    // بیرون از یک درخواست (اسکریپت، تست) after در دسترس نیست؛ cronِ شبانه جبران می‌کند.
  }
}

/**
 * صفحه‌های /[sport]/… را از CDNِ Vercel پاک می‌کند (نه فقط کشِ داده).
 *
 * این صفحه‌ها تا یک ساعت (+ یک روز stale) روی CDN می‌مانند و چون force-dynamic
 * هستند، revalidatePath/revalidateTag به نسخه‌ی CDN نمی‌رسند؛ مینی‌مقاله‌ی
 * برند+دسته یا سری ذخیره می‌شد ولی صفحه‌ی فروشگاه محتوای قدیمی را نشان می‌داد.
 * delete (نه invalidate) تا همان درخواستِ بعدی محتوای تازه را ببیند. خارج از
 * Vercel (توسعه، next start، تست) این فراخوانی کاری نمی‌کند.
 * باید پیش از پاسخ await شود؛ پس از ارسالِ پاسخ، تابع ممکن است متوقف شود.
 */
export async function purgeSportPagesCdn() {
  try {
    await dangerouslyDeleteByTag(SPORT_PAGES_CDN_TAG);
  } catch {
    // Cache invalidation must never make a successful admin mutation fail.
  }
}

const safeSlug = (value) =>
  typeof value === "string" && /^[\p{L}\p{N}_-]+$/u.test(value.trim())
    ? value.trim()
    : "";

/**
 * Invalidates only the route families whose membership changes when a
 * category is added to, removed from, or moved between sports. Data caches
 * are invalidated separately through revalidateContent().
 */
export function revalidateCategoryVisibilityPaths({
  sportSlugs = [],
  categorySlug = "",
} = {}) {
  const normalizedCategorySlug = safeSlug(categorySlug);
  const normalizedSportSlugs = [
    ...new Set((sportSlugs || []).map(safeSlug).filter(Boolean)),
  ];

  const exactPaths = new Set([
    "/second-hand",
    "/sitemap.xml",
    "/api/storefront/products",
  ]);
  const layoutPaths = new Set();

  for (const sportSlug of normalizedSportSlugs) {
    layoutPaths.add(`/${sportSlug}`);
    layoutPaths.add(`/second-hand/${sportSlug}`);
    if (normalizedCategorySlug) {
      exactPaths.add(`/${sportSlug}/${normalizedCategorySlug}`);
      exactPaths.add(`/second-hand/${sportSlug}/${normalizedCategorySlug}`);
    }
  }

  for (const path of exactPaths) {
    try {
      revalidatePath(path);
    } catch {
      // Cache invalidation must never make a successful admin mutation fail.
    }
  }
  for (const path of layoutPaths) {
    try {
      revalidatePath(path, "layout");
    } catch {
      // Same best-effort behavior as revalidateContent().
    }
  }
}
