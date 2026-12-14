import ArticleBlockRenderer from "@/components/features/articles/ArticleBlockRenderer";
import { getCachedBlockEntities } from "base/services/publicArticle.service";

/**
 * متنِ معرفیِ صفحه‌های فهرستی (پنل سئو) — زیرِ لیست محصولات. همان بلوک‌ها و همان
 * رندرکننده‌ی مینی‌مقاله؛ هم‌عرضِ شبکه‌ی محصولات. بلوکِ «هدر» اینجا جایی ندارد
 * (H1 ِ دوم می‌ساخت) و حتی اگر از مسیری رسیده باشد رندر نمی‌شود.
 */
export default async function SeoIntro({ blocks }) {
  const list = Array.isArray(blocks) ? blocks.filter((block) => block?.type !== "header") : [];
  if (list.length === 0) return null;
  const entities = await getCachedBlockEntities(list);
  return (
    <section aria-label="معرفی" className="border-t border-gray-100 bg-white" data-seo-intro>
      <div className="mx-auto w-full max-w-[1440px] px-4 py-6 md:py-10 lg:px-8">
        <ArticleBlockRenderer blocks={list} entities={entities} />
      </div>
    </section>
  );
}
