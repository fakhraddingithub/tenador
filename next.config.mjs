import { LEGACY_MATCH_REDIRECTS } from "./src/lib/matchTools.js";
import { SPORT_PAGES_CDN_TAG } from "./src/lib/cdnCacheTags.js";

/** @type {import('next').NextConfig} */
const nextConfig = {
  /* config options here */
  reactCompiler: true,

  // کش سمت‌کلاینت روتر: صفحاتی که یک‌بار بازدید/پری‌فچ شده‌اند تا این مدت
  // بدون درخواست مجدد به سرور نمایش داده می‌شوند (تجربه‌ی SPA و ناوبری آنی).
  //  - dynamic: صفحات داینامیک (لیست محصول، صفحات ورزش/برند) ۳۰ ثانیه
  //  - static : صفحات ایستا/ISR تا ۳ دقیقه
  experimental: {
    staleTimes: {
      dynamic: 30,
      static: 180,
    },
  },

  // These force-dynamic pages contain no server-rendered user data. Vercel's
  // dedicated CDN header can cache them without running Node middleware for
  // every public request (including crawler-generated 404s).
  async headers() {
    const headers = [
      {
        key: "Vercel-CDN-Cache-Control",
        value: "public, s-maxage=3600, stale-while-revalidate=86400",
      },
    ];
    // Tagged so an admin save can purge them (see src/lib/cdnCacheTags.js).
    const sportHeaders = [...headers, { key: "Vercel-Cache-Tag", value: SPORT_PAGES_CDN_TAG }];
    const sports = "tennis|padel|badminton|squash|beachtennis|pickleball|ping-pong";
    return [
      // Discover fixed above-the-fold assets from response headers, even while
      // product HTML is still rendering. Fonts must use anonymous CORS to reuse
      // the same requests as @font-face. No shared caching of product prices.
      { source: "/products/:productSlug", headers: [{ key: "Link", value: [
        '</fonts/invoice/Vazirmatn-Regular.woff2>; rel=preload; as=font; type="font/woff2"; crossorigin=anonymous',
        '</fonts/invoice/Vazirmatn-Bold.woff2>; rel=preload; as=font; type="font/woff2"; crossorigin=anonymous',
        '</logo/logo.svg>; rel=preload; as=image; type="image/svg+xml"',
      ].join(", ") }] },
      { source: `/:sport(${sports})`, headers: sportHeaders },
      { source: `/:sport(${sports})/:path*`, headers: sportHeaders },
      { source: "/content/:path*", headers },
    ];
  },

  // ریدایرکت دائمی مسیر قدیمیِ «رویدادها» به مسیر جدید «Collection».
  // اسلاگ‌ها بدون تغییر باقی مانده‌اند؛ فقط بخش مسیر تغییر کرده است.
  async redirects() {
    return [
      // مسیرهای تک‌بخشیِ قدیمیِ ابزار مچ. اسلاگِ دسته فقط درونِ یک ورزش یکتاست،
      // پس /match/racket بینِ راکتِ تنیس و راکتِ پدل مبهم بود و همیشه یکی از
      // آن دو را نشان می‌داد. آدرس‌ها حالا ورزش را هم دارند. فقط برای همان سه
      // آدرسی ریدایرکت گذاشته شده که واقعاً منتشر شده بودند و هر سه به تنیس
      // تعلق داشتند؛ آدرسِ حدسی اضافه نشده است.
      ...LEGACY_MATCH_REDIRECTS.map(({ from, to }) => ({
        source: from,
        destination: to,
        permanent: true,
      })),
      {
        source: "/events",
        destination: "/collection",
        permanent: true,
      },
      {
        source: "/events/:slug*",
        destination: "/collection/:slug*",
        permanent: true,
      },
      // ریدایرکت دائمی مسیر قدیمیِ «مقاله‌ها» به مسیر جدید «content».
      // اسلاگ‌ها بدون تغییر باقی مانده‌اند؛ فقط بخش مسیر تغییر کرده است.
      {
        source: "/articles",
        destination: "/content",
        permanent: true,
      },
      {
        source: "/articles/:path*",
        destination: "/content/:path*",
        permanent: true,
      },
      // /article/guide/<slug> نسخه‌ی ثابتِ تکراریِ همان مقاله‌ی CMS بود و حذف شد؛
      // آدرس قدیمی به خودِ مقاله در /content می‌رود تا محتوای تکراری نماند.
      {
        source: "/article/:path*",
        destination: "/content/:path*",
        permanent: true,
      },
      // مسیرهای /brand/... و /sport/... هرگز در اپ وجود نداشته‌اند، اما sitemap
      // قدیمی /brand/[slug] تولید می‌کرد و گوگل الگوی /sport/[slug] را هم از روی
      // آن حدس زده و کرال می‌کند. ریدایرکت دائمی به آدرس کانونیکالِ ریشه
      // (/[slug]) تا این URLها از صف کشف/ایندکس گوگل پاک شوند.
      {
        source: "/brand/:slug*",
        destination: "/:slug*",
        permanent: true,
      },
      {
        source: "/sport/:slug*",
        destination: "/:slug*",
        permanent: true,
      },
      // لینک‌های قدیمی صفحه‌ی محصول به /brands/[slug] اشاره می‌کردند در حالی که
      // صفحه‌ی برند در ریشه است؛ /brands هم صفحه‌ی واقعی ندارد.
      {
        source: "/brands/:slug*",
        destination: "/:slug*",
        permanent: true,
      },
    ];
  },

  images: {
    // بهینه‌سازی تصاویر از طریق ImageKit انجام می‌شود (نه Image Optimization ورسل)
    // تا مصرف Transformations ورسل صفر بماند. منطق در src/lib/imagekitLoader.js
    // (که آدرس‌های قدیمیِ Cloudinary را هم تا پایان مهاجرت پشتیبانی می‌کند)
    loader: "custom",
    loaderFile: "./src/lib/imagekitLoader.js",
    // تعداد سایزهای مختلفی که Next.js برای srcset تولید می‌کند را محدود می‌کنیم
    // تا تعداد ترنسفورم/بندویدثِ مصرفی کمتر شود (به‌جای ۸+۸ پیش‌فرض، فقط ۴+۴).
    deviceSizes: [640, 828, 1200, 1920],
    imageSizes: [64, 128, 256, 384],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com", // آدرس‌های قدیمی تا پایان مهاجرت
      },
      {
        protocol: "https",
        hostname: "ik.imagekit.io", // آدرس‌های جدید ImageKit
      },
    ],
  },
};

export default nextConfig;
