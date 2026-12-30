// فیلترهای لیستِ محصولات (/products، /discounts و /ready-to-ship) ↔ query ِ آدرس، تا لینکِ
// فیلترشده قابلِ کپی باشد. فیلترهای ویژگی قراردادِ خودشان را دارند (attributeFilters.js).
import { outOfStockLast } from "@/lib/outOfStock";
import { TARGET_AUDIENCE_FILTER_VALUES } from "base/utils/targetAudience";

// مرتب‌سازیِ صفحه‌ی تخفیف‌ها؛ "" = ترتیبِ معمولِ فروشگاه
export const DISCOUNT_SORTS = [
  { value: "", label: "پیش‌فرض" },
  { value: "discount-desc", label: "بیشترین تخفیف" },
  { value: "discount-asc", label: "کمترین تخفیف" },
];

/** بر اساسِ درصدِ روی کارت؛ درصدِ برابر ترتیبِ قبلی را نگه می‌دارد و ناموجودها آخر می‌مانند. */
export function sortByDiscount(products, sort) {
  if (!sort) return products;
  const direction = sort === "discount-asc" ? 1 : -1;
  return outOfStockLast([...products].sort((a, b) => direction * ((a.discountPercent || 0) - (b.discountPercent || 0))));
}

// هر مقدار یک پارامترِ تکراری است: ?brand=a&brand=b
// conditions: نو/دست‌دوم — فقط لیستی که کالای isUsed دارد گزینه‌اش را نشان می‌دهد
const LIST_PARAMS = {
  sports: "sport",
  audiences: "targetAudience",
  categories: "category",
  brands: "brand",
  series: "serie",
  conditions: "condition",
};
const FILTER_PARAMS = ["q", "sort", "minPrice", "maxPrice", ...Object.values(LIST_PARAMS)];

export function readListingFilters(params) {
  const price = (key) => Math.max(0, Math.floor(Number(params.get(key)) || 0));
  const lists = Object.fromEntries(
    Object.entries(LIST_PARAMS).map(([key, param]) => [key, [...new Set(params.getAll(param).filter(Boolean))]]),
  );
  let [minPrice, maxPrice] = [price("minPrice"), price("maxPrice")]; // 0 = بدونِ کف/سقف
  if (maxPrice && minPrice > maxPrice) [minPrice, maxPrice] = [maxPrice, minPrice];
  return {
    ...lists,
    // مقداری که گزینه‌ای در سایدبار ندارد نباید بی‌صدا همه‌چیز را پنهان کند
    audiences: lists.audiences.filter((a) => TARGET_AUDIENCE_FILTER_VALUES.includes(a)),
    conditions: lists.conditions.filter((c) => c === "new" || c === "used"),
    sort: DISCOUNT_SORTS.some((s) => s.value === params.get("sort")) ? params.get("sort") : "",
    minPrice,
    maxPrice,
  };
}

/** پارامترهای نامربوط (utm و …) می‌مانند؛ page پاک می‌شود، چون فیلترِ تازه = صفحه‌ی اول. */
export function writeListingFilters(params, filters, term = "") {
  for (const key of [...FILTER_PARAMS, "page"]) params.delete(key);
  if (term.trim()) params.set("q", term);
  for (const [key, param] of Object.entries(LIST_PARAMS)) {
    for (const value of filters[key] || []) params.append(param, value);
  }
  if (filters.sort) params.set("sort", filters.sort);
  if (filters.minPrice > 0) params.set("minPrice", String(filters.minPrice));
  if (filters.maxPrice > 0) params.set("maxPrice", String(filters.maxPrice));
  return params;
}
