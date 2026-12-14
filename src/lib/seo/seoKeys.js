/**
 * کلیدِ پایدارِ تنظیماتِ سئوی هر صفحه — از شناسه‌ها، نه از متنِ URL، تا تغییرِ
 * نام/اسلاگ تنظیمات را یتیم نکند. resolver پنل و خودِ صفحه‌ها هر دو از همین
 * توابع می‌سازند؛ رشته‌ی کلید هیچ‌جا دستی ساخته نمی‌شود.
 */
const id = (value) => (value?._id ?? value ? String(value?._id ?? value) : "");

const TAXONOMY_PARTS = ["sport", "category", "brand", "serie", "limitedEdition"];

/** صفحه‌های ورزش/برند/دسته/سری/لیمیتد و ترکیب‌هایشان (filters از resolvePageContext). */
export function taxonomySeoKey(filters) {
  const parts = TAXONOMY_PARTS.filter((name) => id(filters?.[name])).map((name) => `${name}=${id(filters[name])}`);
  return parts.length ? `taxonomy:${parts.join(",")}` : "";
}

/** نوعِ نمایشیِ صفحه‌ی taxonomy، برای فهرست و برچسبِ پنل. */
export function taxonomySeoKind(filters) {
  const has = (name) => Boolean(id(filters?.[name]));
  if (has("limitedEdition")) return "brandLimitedEdition";
  if (has("serie")) return "sportBrandSerie";
  if (has("sport") && has("category") && has("brand")) return "sportCategoryBrand";
  if (has("sport") && has("category")) return "sportCategory";
  if (has("sport") && has("brand")) return "sportBrand";
  if (has("brand")) return "brand";
  return "sport";
}

export const entitySeoKey = (kind, entity) => (id(entity) ? `${kind}:${id(entity)}` : "");

export const pathSeoKey = (path) => `path:${path}`;

export const usedListingSeoKey = (sport, category) => `usedSportCategory:sport=${id(sport)},category=${id(category)}`;
