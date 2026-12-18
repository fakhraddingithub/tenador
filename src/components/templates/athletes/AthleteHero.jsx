import SportHero from "@/components/templates/sports/SportHero";

/**
 * هدرِ صفحه‌ی ورزشکار — دقیقاً همان SportHero سراسریِ سایت (تصویر تمام‌عرض +
 * گرادیان + عنوانِ وسط‌چین) با نامِ ورزشکار به‌عنوان عنوان و کاورِ رشته‌ی ورزشی
 * به‌عنوان پس‌زمینه.
 *
 * نبودِ کاورِ رشته → همان رفتارِ قبلی: عکسِ خودِ ورزشکار؛ و اگر آن هم نبود،
 * fallback داخلیِ خودِ SportHero عمل می‌کند.
 *
 * عکسِ پروفایل زیرِ هدر و نیمه‌روی آن (overlap) قرار می‌گیرد.
 */
// پنل سئو: h1Override متنِ H1، photoAlt alt ِ عکسِ پروفایل (undefined = نامِ ورزشکار).
export default function AthleteHero({ athlete, h1Override = "", h1Hidden = false, photoAlt = undefined }) {
  const headerImage = athlete.sport?.image || athlete.photo;

  return (
    <header>
      <SportHero
        image={headerImage}
        title={h1Override || athlete.title}
        alt={athlete.title}
        headingHidden={h1Hidden}
      />

      {/* relative z-30: لایه‌های داخلیِ SportHero موقعیت‌دار و z-10/z-20 هستند؛
          بدونِ این، عکسِ پروفایل (استاتیک با مارجینِ منفی) زیرِ آن‌ها رسم می‌شود
          و نیمه‌پنهان می‌ماند. اورلپ هم کم شد تا کلِ عکس دیده شود. */}
      <div className="relative z-30 -mt-7 flex justify-center px-4 sm:-mt-10 lg:-mt-12">
        {athlete.photo ? (
          <img
            src={athlete.photo}
            alt={photoAlt ?? athlete.title}
            width={144}
            height={144}
            fetchPriority="high"
            className="h-24 w-24 rounded-full bg-gray-100 object-cover shadow-xl ring-4 ring-white sm:h-32 sm:w-32 lg:h-36 lg:w-36"
          />
        ) : (
          /* بدونِ عکس: دایره‌ی حرفِ اولِ نام تا چیدمان نشکند */
          <div
            aria-hidden="true"
            className="flex h-24 w-24 items-center justify-center rounded-full bg-gray-100 text-3xl font-black text-gray-400 shadow-xl ring-4 ring-white sm:h-32 sm:w-32 sm:text-4xl lg:h-36 lg:w-36"
          >
            {athlete.title?.trim().charAt(0)}
          </div>
        )}
      </div>
    </header>
  );
}
