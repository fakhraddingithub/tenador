import { sanitizeArticleBlocks } from "@/lib/articleValidation";
import { isPageArticleSection, PAGE_ARTICLE_SECTION } from "@/lib/pageArticleBlocks";

/**
 * بخش‌های یک صفحه‌ی CMS پیش از ذخیره. بخش‌های پیش‌فرض (hero، faq، …) همان‌طور
 * که بودند می‌مانند؛ فقط بخشِ «بلوک‌های مقاله» از همان اعتبارسنجِ مقاله می‌گذرد
 * و جز `{ id, type, blocks }` چیزی از آن نوشته نمی‌شود.
 *
 * @returns {{ sections: object[], error: string | null }}
 */
export function sanitizePageSections(sections) {
  const out = [];
  for (const section of sections) {
    if (!isPageArticleSection(section)) {
      out.push(section);
      continue;
    }
    const errors = {};
    const blocks = sanitizeArticleBlocks(section.blocks ?? [], errors).filter((block) => block.type !== "header");
    const first = Object.values(errors)[0];
    if (first) return { sections: [], error: `بلوک‌های مقاله: ${first}` };
    out.push({ id: String(section.id || ""), type: PAGE_ARTICLE_SECTION, blocks });
  }
  return { sections: out, error: null };
}
