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
export default function BrandBrochure({ blocks = [], entities, brandName = "", breadcrumbs = null, h1Override = "" }) {
  if (!Array.isArray(blocks) || blocks.length === 0) return null;
  // همان ترتیبِ صفحه‌ی مقاله: هدرِ تمام‌عرض بالای بردکرامب، بیرونِ ظرفِ محتوا.
  const { header, blocks: body } = splitHeaderBlock(blocks);
  const headerTitled = Boolean(header?.data?.title?.trim());
  // H1 ِ پنل سئو متنِ همان H1 ِ قابلِ مشاهده‌ی هدر را عوض می‌کند، نه یک H1 ِ پنهانِ دوم.
  const shownHeader = header && headerTitled && h1Override ? { ...header, data: { ...header.data, title: h1Override } } : header;

  return (
    <main className="bg-white" data-brand-brochure>
      {header ? <ArticleHeaderBlock block={shownHeader} /> : null}
      {breadcrumbs}
      <div className="mx-auto w-full max-w-[1440px] px-4 py-4 md:py-8 lg:px-8">
        {/* بلوکِ «هدر» خودش H1 ِ قابلِ مشاهده می‌سازد؛ H1 ِ دوم فقط وقتی که هدر عنوان ندارد. */}
        {headerTitled ? null : <h1 className="sr-only">{h1Override || brandName}</h1>}
        <ArticleBlockRenderer blocks={body} entities={entities} />
      </div>
    </main>
  );
}
