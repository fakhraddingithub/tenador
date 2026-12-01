export const LISTING_PAGE_SIZE = 20;
export function listingPage(value) {
  const raw = Array.isArray(value) ? value[0] : value;
  return /^\d+$/.test(String(raw || "")) && Number.isSafeInteger(Number(raw)) && Number(raw) > 0 ? Number(raw) : 1;
}
export function listingCanonical(path, page) {
  const n = listingPage(page);
  return n > 1 ? path + "?page=" + n : path;
}
// صفحه‌های ۲ به بعد canonical ِ خودشان را دارند، پس عنوانشان هم نباید با صفحه‌ی ۱ یکی باشد.
export function listingTitle(title, page) {
  const n = listingPage(page);
  return n > 1 ? `${title} - صفحه ${n}` : title;
}
