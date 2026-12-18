/**
 * SectionRenderer — هر بلوکِ محتوایی را به کامپوننتِ متناظرش نگاشت می‌کند.
 * سرور-کامپوننت است؛ بخش‌های تعاملی (faq/legal/contact) جزایرِ کلاینت هستند.
 */
import SportHero from "@/components/templates/sports/SportHero";
import {
  RichText,
  ImageText,
  Cards,
  Timeline,
  Steps,
  TableSection,
  Quote,
  PaymentMethods,
} from "./sections";
import FaqSection from "./FaqSection";
import LegalSection from "./LegalSection";
import ContactSection from "./ContactSection";
import ArticleBlocksSection from "./ArticleBlocksSection";

export default function SectionRenderer({
  sections = [],
  accent = "#aa4725",
  enableLightbox = false,
  // پنل سئو: متنِ H1 ِ صفحه — فقط روی اولین هیرو (همان H1 ِ صفحه).
  h1Override = "",
  h1Hidden = false, // پنل سئو: «H1 فقط در کد» (فقط اولین هیرو)
}) {
  const firstHero = sections.findIndex((block) => block?.type === "hero");
  return (
    <>
      {sections.map((block, i) => {
        const key = block.id || `${block.type}-${i}`;
        switch (block.type) {
          case "hero":
            return (
              <SportHero
                key={key}
                image={block.image}
                title={(i === firstHero && h1Override) || block.title}
                alt={block.title}
                // H1 ِ صفحه فقط اولین هیرو است؛ هیروهای بعدی همان ظاهر را با <p> دارند.
                headingTag={i === firstHero ? "h1" : "p"}
                headingHidden={i === firstHero && h1Hidden}
              />
            );
          case "richtext":
            return <RichText key={key} block={block} accent={accent} />;
          case "image-text":
            return (
              <ImageText
                key={key}
                block={block}
                accent={accent}
                zoom={enableLightbox}
              />
            );
          case "cards":
            return <Cards key={key} block={block} accent={accent} />;
          case "timeline":
            return <Timeline key={key} block={block} accent={accent} />;
          case "steps":
            return (
              <Steps
                key={key}
                block={block}
                accent={accent}
                zoom={enableLightbox}
              />
            );
          case "table":
            return <TableSection key={key} block={block} accent={accent} />;
          case "quote":
            return <Quote key={key} block={block} accent={accent} />;
          case "payment-methods":
            return <PaymentMethods key={key} block={block} accent={accent} />;
          case "faq":
            return <FaqSection key={key} block={block} accent={accent} />;
          case "legal":
            return <LegalSection key={key} block={block} accent={accent} />;
          case "contact":
            return <ContactSection key={key} block={block} accent={accent} />;
          case "articleBlocks":
            return <ArticleBlocksSection key={key} blocks={block.blocks} />;
          default:
            return null;
        }
      })}
    </>
  );
}
