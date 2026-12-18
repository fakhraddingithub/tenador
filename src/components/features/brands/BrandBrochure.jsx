import ArticleBlockRenderer, { ArticleHeaderBlock } from "@/components/features/articles/ArticleBlockRenderer";
import { splitHeaderBlock } from "@/lib/articleBlockTypes";

/**
 * بروشورِ برند: محتوای بلوکیِ تمام‌صفحه که جای محتوای صفحه‌ی برند را می‌گیرد.
 * بروشورِ ورزش هم همین کامپوننت است (brandName = نامِ همان صفحه، برای h1).
 *
 * فقط *محتوا* عوض می‌شود: آدرس، متادیتا، کانونیکال و داده‌ی ساختاریِ صفحه همان
 * صفحه‌ی برند است و در page.jsx دست‌نخورده می‌ماند. عرض هم همان شبکه‌ی صفحه
 * (max-w-[1440px]) است تا بلوک‌ها با بقیه‌ی سایت هم‌تراز بمانند.
 */
export default function BrandBrochure({ blocks = [], entities, brandName = "", breadcrumbs = null, h1Override = "", h1Hidden = false }) {
  if (!Array.isArray(blocks) || blocks.length === 0) return null;
  // همان ترتیبِ صفحه‌ی مقاله: هدرِ تمام‌عرض بالای بردکرامب، بیرونِ ظرفِ محتوا.
  const { header, blocks: body } = splitHeaderBlock(blocks);
  const headerTitled = Boolean(header?.data?.title?.trim());

  return (
    <main className="bg-white" data-brand-brochure>
      {/* H1 ِ پنل سئو متنِ همان H1 ِ هدر را عوض می‌کند (نه یک H1 ِ پنهانِ دوم)؛ alt ِ تصویرِ هدر دست نمی‌خورد. */}
      {/* هدرِ بی‌عنوان (فقط تصویر) H1 ِ خالی نمی‌سازد؛ H1 ِ صفحه همان sr-only ِ پایین است. */}
      {header ? <ArticleHeaderBlock block={header} title={headerTitled ? h1Override : ""} headingTag={headerTitled ? "h1" : "p"} headingHidden={h1Hidden} /> : null}
      {breadcrumbs}
      <div className="mx-auto w-full max-w-[1440px] px-4 py-4 md:py-8 lg:px-8">
        {/* بلوکِ «هدر» خودش H1 ِ قابلِ مشاهده می‌سازد؛ H1 ِ دوم فقط وقتی که هدر عنوان ندارد. */}
        {headerTitled ? null : <h1 className="sr-only">{h1Override || brandName}</h1>}
        <ArticleBlockRenderer blocks={body} entities={entities} />
      </div>
    </main>
  );
}
