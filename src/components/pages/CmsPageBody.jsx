/**
 * بدنه‌ی مشترکِ صفحات اطلاع‌رسانی — بلوک‌ها را از روی محتوای CMS رندر می‌کند.
 */
import SectionRenderer from "./SectionRenderer";

export default function CmsPageBody({ content, enableLightbox = false, h1Override = "", h1Hidden = false }) {
  return (
    <div className="bg-[var(--color-background)] overflow-x-hidden">
      <SectionRenderer
        sections={content.sections}
        accent={content.accent}
        enableLightbox={enableLightbox}
        h1Override={h1Override}
        h1Hidden={h1Hidden}
      />
    </div>
  );
}
