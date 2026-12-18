import ResponsiveImage from "@/components/common/ResponsiveImage";
import PageH1 from "@/components/common/PageH1";
/**
 * هدر (Hero) مشترکِ صفحه‌ی ورزش — تصویر تمام‌عرض + گرادیان + عنوان وسط‌چین.
 * این کامپوننت دقیقاً همان مارک‌آپِ قبلیِ inline در SportPageClient است که
 * استخراج شد تا بدون تکرار، در صفحه‌ی محصولات هم استفاده شود.
 *
 * props:
 *  - image: آدرس تصویر هدر (در نبودش به تصویر پیش‌فرض fallback می‌شود)
 *  - title: متن عنوان (h1)
 *  - alt: متن alt تصویر (پیش‌فرض = title)
 *  - headerExtra: اسلات اختیاری زیر عنوان (مثل شمارش معکوس رویداد)
 *  - headingTag: تگِ عنوان. "h1" پیش‌فرض است؛ جایی که صفحه H1 ِ خودش را دارد (هدرِ
 *    مقاله، بلوکِ هدر درونِ مینی‌مقاله) "p" با همان ظاهر، تا هر صفحه یک H1 داشته باشد.
 *  - headingHidden: پنل سئو «H1 فقط در کد» — H1 در HTML می‌ماند، تیتر و خطِ زیرش دیده نمی‌شوند.
 */
export default function SportHero({ image, title, alt = title, headerExtra = null, headingTag = "h1", headingHidden = false }) {
  const headingClass = "text-xl md:text-4xl font-bold mb-4 drop-shadow-xl";
  const headingStyle = { color: "var(--event-text, #fff)" };
  const bar = <div className="w-20 h-1 bg-[var(--color-primary)] rounded-full mb-4" />;
  return (
    <div className="relative h-[100px] md:h-[220px] w-full overflow-hidden">
      <ResponsiveImage
          fetchPriority="high"
        src={image || "/images/default-sport.jpg"}
        alt={alt}
        className="w-full h-full object-cover scale-105"
      />

      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent z-10" />

      <div className="absolute inset-0 z-20 flex flex-col justify-center items-center text-center px-4">
        {/* Title color: on the campaign page --event-text = the event's Title
            Color; on the Sport page the var is undefined → falls back to #fff
            (identical to the previous text-white). */}
        {headingTag === "p" ? (
          <>
            <p className={headingClass} style={headingStyle}>{title}</p>
            {bar}
          </>
        ) : (
          <PageH1 hidden={headingHidden} className={headingClass} style={headingStyle} after={bar}>
            {title}
          </PageH1>
        )}

        {/* Optional slot (event countdown) — Sport page passes nothing */}
        {headerExtra}
      </div>
    </div>
  );
}
