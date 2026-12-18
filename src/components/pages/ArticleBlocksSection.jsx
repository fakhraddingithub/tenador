import ArticleBlockRenderer from "@/components/features/articles/ArticleBlockRenderer";
import { getCachedBlockEntities } from "base/services/publicArticle.service";

/**
 * بخشِ «بلوک‌های مقاله» در صفحات اطلاع‌رسانی: همان رندرکننده و همان موجودیت‌های
 * کش‌شده‌ی مینی‌مقاله و متنِ معرفی (محصول، برند، نظر…). عرضِ ظرف همان ظرفِ بقیه‌ی
 * بخش‌های صفحه است (max-w-6xl) تا هم‌تراز بنشیند. «هدر» اینجا رندر نمی‌شود
 * (H1 ِ دوم می‌ساخت) حتی اگر از مسیری رسیده باشد.
 */
export default async function ArticleBlocksSection({ blocks }) {
  const list = Array.isArray(blocks) ? blocks.filter((block) => block?.type !== "header") : [];
  if (list.length === 0) return null;
  const entities = await getCachedBlockEntities(list);
  return (
    <section className="py-8 sm:py-12" data-page-article-blocks>
      <div className="max-w-6xl mx-auto px-5 sm:px-8">
        <ArticleBlockRenderer blocks={list} entities={entities} />
      </div>
    </section>
  );
}
