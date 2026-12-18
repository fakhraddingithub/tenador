import { ARTICLE_BLOCK_TYPES } from "@/lib/articleBlockTypes";

/**
 * بخشِ «بلوک‌های مقاله» در صفحات اطلاع‌رسانی (CMS): یک section با
 * `{ id, type: "articleBlocks", blocks: [...] }` که `blocks` دقیقاً همان بلوک‌های
 * مقاله است — همان ویرایشگر، همان اعتبارسنجی (sanitizeArticleBlocks)، همان
 * رندرکننده (ArticleBlockRenderer).
 *
 * بلوکِ «هدر» راه ندارد: صفحه هیروی خودش (H1) را دارد و هدر یک H1 ِ دوم می‌ساخت.
 * این فایل خالص است (بدونِ mongoose) تا ویرایشگرِ کلاینت هم آن را وارد کند.
 */
export const PAGE_ARTICLE_SECTION = "articleBlocks";
export const PAGE_ARTICLE_BLOCK_TYPES = ARTICLE_BLOCK_TYPES.filter((type) => type !== "header");

export const isPageArticleSection = (section) => section?.type === PAGE_ARTICLE_SECTION;
