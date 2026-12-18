import ArticleBlockRenderer from "@/components/features/articles/ArticleBlockRenderer";
import { getCachedBlockEntities } from "base/services/publicArticle.service";

/**
 * یک «سکشن کاستوم» روی صفحه اصلی — همان رندرکننده و همان موجودیت‌های کش‌شده‌ی
 * مینی‌مقاله. ظرف همان ظرفِ مینی‌مقاله است (PREVIEW_FRAMES.miniArticle)، و
 * بلوک‌های تمام‌عرض (اسلایدر محصولات، نوار برندها، بنرها…) مثلِ همه‌جا با FullBleed
 * تا لبه‌ی پنجره می‌روند. «هدر» رندر نمی‌شود: صفحه اصلی H1 ِ خودش را دارد.
 */
export default async function HomeCustomSection({ section }) {
  const blocks = (section?.blocks || []).filter((block) => block?.type !== "header");
  if (blocks.length === 0) return null;
  const entities = await getCachedBlockEntities(blocks);
  return (
    <section data-home-custom-section={section._id}>
      <div className="mx-auto w-full max-w-[1440px] px-4 py-3 md:py-5 lg:px-8">
        <ArticleBlockRenderer blocks={blocks} entities={entities} />
      </div>
    </section>
  );
}
