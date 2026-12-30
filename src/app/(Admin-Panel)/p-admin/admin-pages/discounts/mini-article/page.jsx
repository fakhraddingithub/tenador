"use client";

import { FiFileText } from "react-icons/fi";
import BlockDocumentEditor, { MINI_ARTICLE_SECTIONS, miniArticleBody, parseMiniArticle } from "@/components/admin/articles/BlockDocumentEditor";
import { DISCOUNTS_PAGE_BLOCK_TYPES } from "@/lib/discountsPage";

/** مینی‌مقاله‌های بالا و پایینِ /discounts — همان ویرایشگرِ مینی‌مقاله‌ی سری و برند+دسته. */
export default function DiscountsMiniArticlePage() {
  return (
    <BlockDocumentEditor
      endpoint="/api/admin/discounts-page"
      title="مینی‌مقاله صفحه تخفیف‌ها"
      subtitle="بالا و پایینِ فهرستِ محصولاتِ تخفیف‌دار."
      icon={<FiFileText />}
      backHref="/p-admin/admin-pages?tab=discounts"
      backLabel="بازگشت به تنظیمات صفحه"
      previewHref="/p-admin/admin-pages/discounts/mini-article/preview"
      sections={MINI_ARTICLE_SECTIONS}
      allow={DISCOUNTS_PAGE_BLOCK_TYPES}
      parse={parseMiniArticle}
      toBody={miniArticleBody}
      missingMessage="بارگذاری مینی‌مقاله انجام نشد"
    />
  );
}
