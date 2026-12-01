// لینک‌هایی که ادمین به‌صورت آدرسِ کامل به خودِ سایت می‌نویسد (به‌خصوص با www)
// هر کدام یک ریدایرکت می‌خورند و لینکِ داخلیِ «غیرِ canonical» در HTML می‌مانند.
// در لحظه‌ی رندر به مسیرِ نسبی تبدیل می‌شوند؛ داده‌ی ذخیره‌شده دست نمی‌خورد.
const OWN_ORIGIN = /^https?:\/\/(?:www\.)?tenador\.com(?=[/?#]|$)/i;

export function siteHref(href) {
  if (typeof href !== "string") return href;
  const value = href.trim();
  if (!OWN_ORIGIN.test(value)) return href;
  const rest = value.replace(OWN_ORIGIN, "");
  return rest.startsWith("/") ? rest : `/${rest}`;
}
