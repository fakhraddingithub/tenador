/**
 * وضعیتِ «ناموجود» محصول: در سایت دیده می‌شود، ولی خریدنی نیست و همیشه آخرِ لیست است.
 *
 * `outOfStock` جدا از `isActive` است تا هر فیلترِ `isActive: true` دست‌نخورده بماند.
 * در دیتابیس فقط `true` ذخیره می‌شود (setter در models/Product.js)؛ نبودنش یعنی موجود.
 * اگر `false` هم ذخیره می‌شد، مونگو سندهای بدونِ فیلد را جلوتر از `false` می‌چید و
 * ترتیبِ محصولاتِ قدیمی و تازه به هم می‌خورد.
 */

/** ترتیبِ همه‌ی لیست‌های سایت. لیست‌های پنل (ترتیبِ دستی) از این استفاده نمی‌کنند. */
export const LISTING_SORT = { outOfStock: 1, order: 1, createdAt: -1 };

/** ناموجودها آخر، با حفظِ ترتیبِ بقیه — برای لیست‌هایی که ترتیبشان در دیتابیس ساخته نمی‌شود */
export const outOfStockLast = (products) => [
  ...products.filter((p) => !p?.outOfStock),
  ...products.filter((p) => p?.outOfStock),
];

/** گزینه‌های «وضعیت نمایش محصول» در فرم‌های پنل و تبدیلشان به دو فیلدِ محصول */
export const DISPLAY_STATUS_OPTIONS = [
  { value: "active", label: "فعال (نمایش در سایت)" },
  { value: "outOfStock", label: "ناموجود (نمایش در سایت، بدون امکان خرید)" },
  { value: "inactive", label: "غیرفعال (مخفی در سایت)" },
];

export const displayStatusOf = ({ isActive, outOfStock }) =>
  !isActive ? "inactive" : outOfStock ? "outOfStock" : "active";

export const displayStatusFields = (status) => ({
  isActive: status === "active" || status === "outOfStock",
  outOfStock: status === "outOfStock",
});
