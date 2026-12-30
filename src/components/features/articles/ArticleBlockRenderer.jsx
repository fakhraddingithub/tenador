import Image from "next/image";
import Link from "next/link";
import { FiArrowLeft, FiDownload, FiExternalLink, FiInfo } from "react-icons/fi";
import ArticleCard from "@/components/features/articles/ArticleCard";
import ArticleNewsletterForm from "@/components/features/articles/ArticleNewsletterForm";
import { PublicProductGrid, PublicUsedProductGrid } from "@/components/features/articles/PublicProductGrid";
import { sanitizeArticleHtml } from "@/lib/sanitizeArticleHtml";
import { sanitizeRichText } from "@/lib/sanitizeRichText";
import { BLOCK_ALIGN_SELF, BLOCK_WIDTH_CLASS, blockBoxProps, blockWidth, groupBlockRows } from "@/lib/articleBlockLayout";
import DragScroll from "@/components/features/articles/DragScroll";
import HomeSectionHeading from "@/components/features/home/HomeSectionHeading";
import SportHero from "@/components/templates/sports/SportHero";
import SeriesSlider from "@/components/templates/sports/SeriesSlider";
import FullBleed from "@/components/features/articles/FullBleed";
import ReviewSlider from "@/components/features/articles/ReviewSlider";
import BestSellers from "@/components/features/bestSellers/BestSellers";
import BrandsTicker from "@/components/features/brandsTicker/BrandsTicker";
import { hasLegacyBlocks, upgradeLegacyBlocks } from "@/lib/legacyArticleBlocks";
import ComparisonBanner from "@/components/features/comparisonBanner/ComparisonBanner";
import MatchBanner from "@/components/features/matchBanner/MatchBanner";
import MergedSliderNav from "@/components/features/articles/MergedSliderNav";
import ImageSliderControls from "@/components/features/articles/ImageSliderControls";
import { imageBlockItems, imageShadeLayer } from "@/lib/articleImageBlock";
import { siteHref } from "@/lib/siteHref";
import { outOfStockLast } from "@/lib/outOfStock";
import { ICON_LOGO_PADDING, ICON_LOGO_RADIUS, iconLogoBox } from "@/lib/entityImages";
import { FULL_BLEED_BLOCK_TYPES, IMAGE_SLIDER_DELAY, IMAGE_SLIDER_HEIGHT, REVIEW_SLIDER_HEADING, blockChildren, blockHoldsBlocks, flattenArticleBlocks, imageOverlayChildren, imageSliderChildren, isMergedBlock, mergedChildren, sanitizeMergedGrid } from "@/lib/articleBlockTypes";

const ordered = (values, map) => (Array.isArray(values) ? values : values ? [values] : []).map((id) => map?.[String(id)]).filter(Boolean);
// فهرستی که سرور برای یک بلوک حل کرده، به ترتیبِ فعلیِ داده‌ی بلوک — تا جابه‌جاییِ
// ذخیره‌نشده در پیش‌نمایش بی‌درنگ دیده شود. مقدارِ غایب یعنی همان ترتیبِ سرور.
const inOrder = (values, list = []) => (Array.isArray(values) ? ordered(values, Object.fromEntries(list.map((item) => [String(item._id), item]))) : list);
// فاصله‌ی پیش‌فرض صفر است: دو بلوکِ پشتِ‌سرِ‌هم که فاصله‌ای برایشان تنظیم نشده،
// چسبیده رندر می‌شوند (همان چیزی که در ویرایشگر دیده می‌شود). محتوای قدیمی با
// scripts/pinBlockSpacing.mjs فاصله‌ی قبلی‌اش را صریح گرفته است، پس جابه‌جا نمی‌شود.
// پاراگراف (my-5) و جداکننده (my-10) فاصله‌ی خودشان را دارند و دست‌نخورده‌اند.
const blockSection = "scroll-mt-28";

// ——— استایلِ اختیاریِ سطحِ بلوک ———————————————————————————————————————
// "md" دیگر پیش‌فرضِ ضمنی نیست، پس مقدارِ صریحِ خودش را دارد (همان ۳۶px قبلی).
const SPACING_CSS = { none: "0rem", sm: "1rem", md: "2.25rem", lg: "4rem" };

/**
 * فاصله‌ی بالا/پایین وقتی ادمین چیزی تنظیم نکرده است.
 *
 * «پیش‌فرضِ بلوک صفر است» قاعده‌ی عمومی می‌ماند؛ این‌ها استثناهای صریح‌اند، برای
 * بلوک‌هایی که در عمل همیشه فاصله می‌خواهند: متن (تیتر و پاراگراف)، و تیترِ
 * تنادور که زیرش یک بخشِ تازه شروع می‌شود. تنظیمِ ادمین (style.spacing) و
 * فاصله‌ی دقیقِ جعبه‌ی چیدمان (layout.mt/mb) هر دو بر این می‌چربند.
 */
const BLOCK_DEFAULT_SPACING = {
  heading: { marginTop: "1rem", marginBottom: "1rem" },
  paragraph: { marginTop: "1rem", marginBottom: "1rem" },
  tenadorTitle: { marginBottom: "5rem" },
};

/** روی رنگِ داده‌شده، متنِ تیره یا روشن را انتخاب می‌کند تا خوانا بماند. */
function readableOn(hex) {
  const value = parseInt(hex.slice(1), 16);
  const luminance = 0.299 * ((value >> 16) & 255) + 0.587 * ((value >> 8) & 255) + 0.114 * (value & 255);
  return luminance > 150 ? "#111827" : "#ffffff";
}

/**
 * استایلِ ذخیره‌شده را به مقادیرِ inline ترجمه می‌کند. کلیدِ غایب یعنی «دست نزن»
 * تا کلاس‌های فعلی دقیقاً همان‌طور که بودند بمانند.
 */
function blockVisuals(block) {
  const style = block?.style || {};
  const gap = SPACING_CSS[style.spacing];
  const fallback = BLOCK_DEFAULT_SPACING[block?.type];
  // فاصله‌ی دقیقِ هر طرف (چیدمان) بر پیش‌تنظیمِ بالا/پایین (استایل) اولویت دارد،
  // وگرنه دو مقدار روی هم جمع می‌شدند و «۱rem از بالا» عملاً ۳.۲۵rem می‌شد.
  const layout = block?.layout || {};
  const preset = gap === undefined ? fallback || null : { marginTop: gap, marginBottom: gap };
  const spacing = preset === null ? null : {
    ...(layout.mt === undefined && preset.marginTop !== undefined ? { marginTop: preset.marginTop } : null),
    ...(layout.mb === undefined && preset.marginBottom !== undefined ? { marginBottom: preset.marginBottom } : null),
  };
  return {
    // فاصله باید inline باشد: کلاسِ my-* تیلویند را نمی‌توان با کلاسِ دیگری
    // غلبه کرد، چون ترتیبِ استایل‌شیت تعیین‌کننده است نه ترتیبِ صفتِ class.
    spacing: spacing && Object.keys(spacing).length ? spacing : null,
    text: style.textColor || null,
    background: style.background || null,
    accent: style.accent || null,
    tableVariant: style.tableVariant || "default",
    align: style.align || null,
  };
}

/**
 * محتوای یک بلوکِ متنی: یا HTMLِ قالب‌بندی‌شده یا متنِ سادهٔ قبلی.
 *
 * بلوکی که data.html ندارد (یعنی هر بلوکِ موجود) دقیقاً همان `children` قبلی را
 * می‌گیرد، پس خروجی‌اش بایت‌به‌بایت بدون تغییر می‌ماند. پاک‌سازی اینجا هم تکرار
 * می‌شود چون ذخیره‌سازی تنها خطِ دفاع نیست — همان الگوی بلوکِ HTML سفارشی.
 */
function richContent(data) {
  const html = data.html ? sanitizeRichText(data.html) : "";
  return html ? { dangerouslySetInnerHTML: { __html: html } } : { children: data.text };
}

/**
 * متنِ غنیِ فیلدهایی که ارتفاعِ خطِ ثابتِ خودشان را دارند (نکته‌ی برجسته، پاسخِ
 * پرسش، توضیحِ خبرنامه). بدونِ html همان <p>ِ قبلی است، بایت‌به‌بایت. با html،
 * rt-inline فقط به *فرزندان* ارتفاعِ خطِ متناسب با اندازه می‌دهد و خودِ پاراگراف
 * همان leading قبلی را نگه می‌دارد — پس متنی که فقط پررنگ شده جابه‌جا نمی‌شود.
 */
function RichParagraph({ className, style, html, text, preLine = false }) {
  const content = richContent({ html, text });
  if (content.children !== undefined) return <p className={preLine ? `whitespace-pre-line ${className}` : className} style={style}>{content.children}</p>;
  return <p className={`rt-inline ${className}`} style={style} {...content} />;
}

/** پس‌زمینه بدونِ فاصله‌ی داخلی بد به نظر می‌رسد؛ پس با هم می‌آیند. */
const padded = (visuals) => (visuals.background
  ? { backgroundColor: visuals.background, padding: "1.25rem", borderRadius: "var(--radius)" }
  : null);

/** اگر هیچ بخشی فعال نباشد undefined می‌دهد تا صفتِ style اصلاً رندر نشود. */
function merge(...parts) {
  const result = Object.assign({}, ...parts.filter(Boolean));
  return Object.keys(result).length ? result : undefined;
}

// `default` باید مو‌به‌مو همان ظاهرِ فعلی باشد؛ بقیه فقط وقتی انتخاب شوند اثر دارند.
const TABLE_VARIANTS = {
  default: { wrapper: "overflow-x-auto rounded-[var(--radius)] border border-gray-200", head: "bg-gray-900 text-white", th: "p-4 font-bold", row: "border-t border-gray-100 even:bg-gray-50", cell: "p-4 leading-7 text-gray-700" },
  striped: { wrapper: "overflow-x-auto rounded-[var(--radius)] border border-gray-200", head: "bg-gray-100 text-gray-900", th: "p-4 font-bold", row: "border-t border-gray-100 even:bg-gray-50", cell: "p-4 leading-7 text-gray-700" },
  bordered: { wrapper: "overflow-x-auto rounded-[var(--radius)] border border-gray-200", head: "bg-gray-900 text-white", th: "border border-gray-700 p-4 font-bold", row: "", cell: "border border-gray-200 p-4 leading-7 text-gray-700" },
  plain: { wrapper: "overflow-x-auto", head: "border-b-2 border-gray-300 text-gray-900", th: "p-4 font-bold", row: "border-t border-gray-100", cell: "p-4 leading-7 text-gray-700" },
};

function safeHeadingId(block) {
  return `article-${String(block.id || "heading").replace(/[^a-zA-Z0-9_-]/g, "-")}`;
}

// تیترهای داخلِ بلوکِ ادغام‌شده هم به ترتیبِ خواندن شماره‌گذاری می‌شوند، تا
// سطحِ تیتر در متن و در فهرستِ مطالب یکی باشد.
function normalizeHeadingLevels(blocks = []) {
  let previous = 1;
  const normalize = (block) => {
    // «تیتر تنادور» خودش یک h2 است (HomeSectionHeading)؛ تیترِ h3 بعد از آن نباید h2 شود.
    if (block.type === "tenadorTitle") previous = 2;
    if (block.type !== "heading") return block;
    const requested = Number(String(block.data?.level || "h2").slice(1));
    previous = Math.max(2, Math.min(4, Number.isFinite(requested) ? requested : 2, previous + 1));
    return { ...block, data: { ...block.data, level: `h${previous}` } };
  };
  const walk = (block) => (blockHoldsBlocks(block)
    ? { ...block, data: { ...block.data, blocks: blockChildren(block).map(walk) } }
    : normalize(block));
  return blocks.map(walk);
}

export function articleHeadings(blocks = []) {
  return flattenArticleBlocks(normalizeHeadingLevels(blocks)).filter((block) => block.type === "heading" && block.data?.text).map((block) => ({ id: safeHeadingId(block), text: block.data.text, level: block.data.level || "h2" }));
}

// ——— بلوکِ ادغام‌شده ————————————————————————————————————————————————————
// یک سطرِ افقی که هرگز روی هم چیده نمی‌شود. هر فرزند عرضِ خودش را دارد (۱/۲،
// ۱/۳، ۲/۳) و فرزندِ بی‌عرض سهمِ مساوی می‌گیرد؛ کمینه‌ی ۱۶rem نمی‌گذارد محتوا
// له شود. وقتی صفحه جا ندارد (موبایل) سطر سرریز می‌شود و به یک اسلایدرِ افقیِ
// snap‌دار تبدیل می‌شود؛ در دسکتاپ جمعِ عرض‌ها دقیقاً ۱۰۰٪ است (فاصله کسر می‌شود).
const MERGED_WIDTH_PERCENT = { "1/2": 50, "1/3": 100 / 3, "2/3": 200 / 3 };

/**
 * چیدمانِ شبکه‌ای (data.grid)، جدا برای موبایل و دسکتاپ (مرز: md).
 *  - fit: دقیقاً columns ستونِ جمع‌شونده؛ ردیف‌ها خودکار؛ اسکرولِ افقی هرگز.
 *  - بدونِ fit: K = max(columns, ⌈n/rows⌉) ستون، هر ستون به پهنای یک‌ستونِ
 *    columns تایی (و دست‌کم minWidth)؛ هرچه بیرون بزند، اسلایدرِ افقیِ snap‌دار.
 * مقدارها با متغیرهای CSS می‌آیند و کلاس‌ها ثابت‌اند (تیلویند فقط رشته‌ی ثابت می‌سازد).
 */
function MergedGrid({ items, grid, spacing }) {
  const vars = {};
  for (const [key, settings] of [["m", grid.mobile], ["d", grid.desktop]]) {
    const columns = settings.fit ? settings.columns : Math.max(settings.columns, Math.ceil(items.length / settings.rows));
    vars[`--c${key}`] = settings.columns;
    vars[`--k${key}`] = columns;
    // فاصله‌ی هر breakpoint جداست و با media query عوض می‌شود، پس مقدارش متغیرِ
    // خودش را دارد و کلاس‌ها ثابت می‌مانند (inline style نمی‌تواند media query
    // داشته باشد — همان مرزِ «چیدمان» و «واکنش‌گرایی» در جعبه‌ی بلوک).
    vars[`--g${key}`] = `${settings.gap}rem`;
    vars[`--w${key}`] = `max(calc((100% - (${settings.columns} - 1) * var(--g)) / ${settings.columns}), ${settings.minWidth}px)`;
  }
  const scrolls = !grid.mobile.fit || !grid.desktop.fit;
  // شبکه‌ای که هرگز اسکرول نمی‌شود هیچ wrapper و هیچ دکمه‌ای نمی‌گیرد — خروجیِ
  // محتوای موجود دقیقاً همان قبلی می‌ماند.
  const scroller = <div
    data-merged-block
    {...(scrolls ? { role: "region", "aria-label": "محتوای کنارِ هم — برای دیدنِ بقیه به چپ و راست بکشید", tabIndex: 0 } : {})}
    className={[
      blockSection,
      "pb-2 [scrollbar-width:thin] focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]",
      grid.mobile.fit ? "overflow-x-visible" : "overflow-x-auto overscroll-x-contain snap-x snap-mandatory",
      grid.desktop.fit ? "md:overflow-x-visible md:snap-none" : "md:overflow-x-auto md:snap-x md:snap-mandatory",
    ].join(" ")}
    style={scrolls ? undefined : spacing || undefined}
  >
    {/* کشیدن با ماوس فقط جایی معنا دارد که ظرف واقعاً اسکرول شود. */}
    {scrolls ? <DragScroll /> : null}
    <div
      className={[
        "grid items-start gap-[var(--g)] [--g:var(--gm)] md:[--g:var(--gd)]",
        grid.mobile.fit ? "grid-cols-[repeat(var(--cm),minmax(0,1fr))]" : "grid-cols-[repeat(var(--km),var(--wm))]",
        grid.desktop.fit ? "md:grid-cols-[repeat(var(--cd),minmax(0,1fr))]" : "md:grid-cols-[repeat(var(--kd),var(--wd))]",
      ].join(" ")}
      style={vars}
    >
      {items.map(({ child, node }) => {
        // چیدمانِ فرزند روی *خانه‌ی خودش* می‌نشیند: عرض/فاصله/جای‌گیریِ افقی از
        // جعبه و هم‌ترازیِ عمودی از align-self. خانه همان سهمِ فرزند در شبکه
        // است، پس نه wrapper اضافه‌ای لازم است و نه با ریستِ حاشیه‌ی خانه
        // (*:my-0، که به فرزندانِ خانه می‌خورد نه خودش) تداخل می‌کند.
        const box = blockBoxProps(child);
        const alignSelf = BLOCK_ALIGN_SELF[child?.layout?.alignY];
        return <div
          key={child.id}
          className={`min-w-0 snap-start *:my-0${box ? ` ${box.className}` : ""}`}
          style={box || alignSelf ? { ...(box?.style || {}), ...(alignSelf ? { alignSelf } : null) } : undefined}
        >{node}</div>;
      })}
    </div>
  </div>;
  return scrolls ? <SliderFrame spacing={spacing}>{scroller}</SliderFrame> : scroller;
}

/**
 * قابِ «اسلایدر» — همان چیدمانِ سرصفحه‌ی اسلایدرهای صفحه‌ی اصلی: ناوبری در
 * انتهای ردیفِ بالا (در RTL سمتِ چپ) و خودِ اسلایدر زیرِ آن. ناوبری absolute
 * است و قاب فقط containing block آن است، پس هیچ ارتفاعی به جریانِ صفحه اضافه
 * نمی‌کند: فاصله‌ی بلوکِ بالایی تا اسلایدر همانی می‌ماند که ادمین تنظیم کرده.
 */
function SliderFrame({ spacing, children }) {
  return <div className={`${blockSection} relative`} style={spacing || undefined}>
    <MergedSliderNav label="پیمایشِ محتوای کنارِ هم" />
    {children}
  </div>;
}

function MergedBlock({ items, spacing }) {
  const share = 100 / items.length;
  const gapShare = (items.length - 1) / items.length;
  return <SliderFrame spacing={spacing}><div
    role="region"
    aria-label="محتوای کنارِ هم — برای دیدنِ بقیه به چپ و راست بکشید"
    tabIndex={0}
    data-merged-block
    className={`${blockSection} snap-x snap-mandatory overflow-x-auto overscroll-x-contain pb-2 [scrollbar-width:thin] focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]`}
  >
    <DragScroll />
    {/* بلوکِ ادغام‌شده‌ی قدیمی (بدونِ grid) تنظیمِ فاصله ندارد، پس مثلِ حالتِ
        پیش‌فرضِ جدید فاصله‌ی صفر می‌گیرد؛ متغیر می‌ماند چون سهمِ هر خانه از آن کم می‌شود. */}
    <div className="flex items-start gap-[var(--merged-gap)] [--merged-gap:0rem]">
      {items.map(({ child, node }) => {
        const percent = MERGED_WIDTH_PERCENT[blockWidth(child)] ?? share;
        // همان قاعده‌ی شبکه، روی خانه‌ی flex: سهمِ خانه از flexBasis می‌آید و
        // اندازه/جای‌گیریِ خودِ فرزند داخلِ آن سهم از جعبه.
        const box = blockBoxProps(child);
        const alignSelf = BLOCK_ALIGN_SELF[child?.layout?.alignY];
        return <div
          key={child.id}
          className={`min-w-[16rem] shrink-0 grow-0 snap-start *:my-0${box ? ` ${box.className}` : ""}`}
          style={{ flexBasis: `calc(${percent}% - var(--merged-gap) * ${gapShare})`, ...(box?.style || {}), ...(alignSelf ? { alignSelf } : null) }}
        >{node}</div>;
      })}
    </div>
  </div></SliderFrame>;
}

// ——— «آیکن و لوگو» ————————————————————————————————————————————————————————
/**
 * یک تصویر و متنِ اختیاری زیرش، *در یک قاب*: زمینه (همان imageShadeLayer ـِ بلوکِ
 * تصویر، پس رنگِ ساده و گرادیان یکی‌اند)، گردی و فاصله‌ی داخلی روی خودِ قاب.
 *
 *  - اندازه مالِ *کادر* است، نه تصویر (iconLogoBox): عرض × (ارتفاع یا همان عرض).
 *    تصویر با fill و contain داخلش می‌نشیند، پس ابعادِ ذاتیِ فایل — لوگوی پهن، آیکنِ
 *    مربع، تصویرِ بلند — هیچ اثری روی اندازه‌ی بلوک ندارد و هیچ‌وقت کشیده نمی‌شود.
 *    max-width + aspect-ratio: در خانه‌ی باریک‌تر، کادر *با همان نسبت* کوچک می‌شود
 *    (قبلاً ارتفاعِ ثابت می‌ماند و عرض جمع می‌شد).
 *  - بی‌متن، هیچ فاصله‌ی خالی‌ای زیرِ تصویر نیست (پاراگراف اصلاً رندر نمی‌شود).
 *  - پیوند یک لایه‌ی absolute روی کلِ قاب است (stretched link)، نه <a> دورِ همه‌چیز:
 *    متنِ غنی خودش می‌تواند پیوند داشته باشد و <a> داخلِ <a> HTMLِ نامعتبر است.
 *    پیوندهای متن روی آن لایه می‌نشینند و کلیک‌پذیر می‌مانند.
 */
function IconLogoBlock({ data, visuals, spacing }) {
  if (!data.url) return null;
  const { width, height } = iconLogoBox(data);
  const alt = data.alt || data.imageLabel || "";
  const hasText = Boolean(data.html || (data.text && data.text.trim()));
  const frame = {
    background: imageShadeLayer(data)?.background,
    borderRadius: `${data.radius ?? ICON_LOGO_RADIUS.default}px`,
    padding: `${data.padding ?? ICON_LOGO_PADDING.default}px`,
  };
  return <div className={blockSection} style={spacing || undefined}>
    <div className={`relative flex w-full flex-col items-center gap-3${data.href ? " transition-opacity has-[>a:hover]:opacity-90" : ""}`} style={frame}>
      <div className="relative max-w-full shrink-0" style={{ width: `${width}px`, aspectRatio: `${width} / ${height}` }}>
        <Image src={data.url} alt={alt} fill sizes={`${width}px`} className="object-contain object-center" />
      </div>
      {hasText ? <RichParagraph className="w-full text-[16px] leading-7 text-gray-700 [&_a]:relative [&_a]:z-[1]" style={{ textAlign: visuals.align || "center" }} html={data.html} text={data.text} preLine /> : null}
      {data.href ? <Link href={siteHref(data.href)} aria-label={alt || data.text || "پیوند"} className="absolute inset-0 rounded-[inherit] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]" /> : null}
    </div>
  </div>;
}

// ——— بلوکِ تصویر: چند تصویر، ارتفاعِ دلخواه، پیوند، و بلوک‌های روی تصویر ————
// بلوکِ «ساده» (یک تصویر، بدونِ ارتفاع/پیوند/لایه/بلوکِ رویی) از مسیرِ قدیمی و با
// همان نشانه‌گذاریِ قبلی رندر می‌شود، تا مقاله‌های موجود ذره‌ای تغییر نکنند.
function isPlainImageBlock(data) {
  const items = imageBlockItems(data);
  return items.length <= 1 && !data.displayHeight && !items[0]?.href
    && !data.shade && !imageOverlayChildren({ type: "image", data }).length;
}

const OVERLAY_VERTICAL = { top: "content-start", center: "content-center", bottom: "content-end" };
/**
 * ستون‌های یک شبکه‌ی داخلی وقتی بلوک داخلِ خانه‌ی یک بلوکِ ادغام‌شده است: بر اساسِ
 * عرضِ همان خانه (auto-fill)، نه نقطه‌شکن‌های صفحه. یک مورد تمامِ خانه را می‌گیرد.
 * min(...,100%) نمی‌گذارد در خانه‌ی باریک‌تر از کمینه، چیزی سرریز کند.
 */
const SLOT_ONE = "grid-cols-1";
const SLOT_CARDS = "grid-cols-[repeat(auto-fill,minmax(min(12rem,100%),1fr))]";
const SLOT_TILES = "grid-cols-[repeat(auto-fill,minmax(min(8rem,100%),1fr))]";
const slotGrid = (count, many = SLOT_CARDS) => (count === 1 ? SLOT_ONE : many);

const IMAGE_GRID_COLS = { 2: "sm:grid-cols-2", 3: "sm:grid-cols-2 lg:grid-cols-3", 4: "sm:grid-cols-2 lg:grid-cols-4" };

function ImageTile({ item, height, sizes }) {
  const alt = item.alt || "تصویر مقاله";
  const media = height
    // ارتفاعِ ثابت با object-cover؛ در موبایل به ۷۵vw محدود می‌شود تا تصویرِ
    // باریک‌شده به نواری بلند و بریده تبدیل نشود.
    ? <div className="relative w-full" style={{ height: `min(${height}px, 75vw)` }}><Image src={item.url} alt={alt} fill sizes={sizes} className="object-cover" /></div>
    : <Image src={item.url} alt={alt} width={item.width || 1600} height={item.height || 900} sizes={sizes} className="h-auto w-full" />;
  const tile = "relative block overflow-hidden rounded-[var(--radius)]";
  // پیوند در همان زبانه باز می‌شود (بدونِ target) — ناوبریِ عادیِ سایت.
  return item.href
    ? <Link href={siteHref(item.href)} aria-label={alt} className={`${tile} transition-opacity hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]`}>{media}</Link>
    : <div className={tile}>{media}</div>;
}

/**
 * بلوکِ تصویر به‌عنوانِ پس‌زمینه: تصویر (یا شبکه‌ی تصاویر) زیر، لایه‌ی تیره روی
 * آن، و بلوک‌های واقعی روی هر دو — دقیقاً همین ترتیب، با سه لایه‌ی هم‌مرکز.
 *
 * قاعده‌هایی که تله‌ی واقعی داشتند:
 *
 *  - **بلوک‌های رویی خواهرِ تصویرند، نه فرزندِ آن.** تصویرِ پیونددار خودش یک
 *    <Link> است و گذاشتنِ دکمه/پیوند داخلِ آن هم HTML نامعتبر است هم کلیک را
 *    می‌دزدد. لایه‌ی رویی کنارِ شبکه می‌نشیند، نه داخلِ کاشی.
 *  - **لایه‌ی رویی pointer-events-none است و هر خانه auto.** پس در فاصله‌ی
 *    بینِ بلوک‌ها، پیوندِ خودِ تصویر همچنان کار می‌کند.
 *  - **لایه‌ی تیره جدا از بلوک‌هاست.** یک لایه‌ی مستقل با رنگِ سیاهِ نیمه‌شفاف،
 *    نه opacity روی چیزی؛ وگرنه رنگِ خودِ بلوک‌های رویی هم کم‌رنگ می‌شد.
 *  - **جای عمودی با content-* روی یک شبکه است**، نه justify روی flex-column:
 *    آن‌وقت align-self هر خانه (همان alignY جعبه‌ی چیدمان) معنیِ «عمودی» را
 *    نگه می‌دارد، دقیقاً مثلِ خانه‌ی بلوکِ ادغام‌شده.
 */
function ImageBlock({ data, spacing, inMerged = false, overlay = [] }) {
  const items = imageBlockItems(data);
  if (!items.length) return null;
  const cols = Math.min(items.length, 4);
  const sizes = cols === 1 ? "(max-width: 1024px) 100vw, 1200px" : `(max-width: 640px) 100vw, ${Math.ceil(100 / cols)}vw`;
  // لایه‌ی رنگ (ساده یا گرادیان) با شدت در آلفای خودِ رنگ‌ها — imageShadeLayer.
  const shade = imageShadeLayer(data);
  const layered = Boolean(shade) || overlay.length > 0;
  const grid = <div className={cols === 1 ? "" : `grid gap-3 ${inMerged ? slotGrid(items.length, SLOT_TILES) : `grid-cols-1 ${IMAGE_GRID_COLS[cols]}`}`}>
    {items.map((item, index) => <ImageTile key={`${item.url}-${index}`} item={item} height={data.displayHeight} sizes={sizes} />)}
  </div>;
  return <figure className={blockSection} style={spacing || undefined}>
    {/* «پشتِ تصویر» پس‌زمینه‌ی خودِ همین قاب است، نه یک لایه‌ی absolute در ابتدای آن:
        عنصرِ positioned همیشه *روی* محتوای غیرpositioned (شبکه‌ی تصویرها) رنگ می‌شود،
        هر جای DOM که باشد. پس‌زمینه‌ی قاب زیرِ همه‌ی فرزندان است و فقط از جاهای
        شفافِ تصویر (یا جایی که تصویر قاب را پر نکرده) دیده می‌شود. */}
    {layered ? <div className="relative overflow-hidden rounded-[var(--radius)]" style={shade?.layer === "below" ? { background: shade.background } : undefined}>
      {grid}
      {shade?.layer === "above" ? <div aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[var(--radius)]" style={{ background: shade.background }} /> : null}
      {overlay.length ? <div className="a-image-overlay pointer-events-none absolute inset-0">
        {/* لایه‌ی مقیاس: بلوک‌ها در یک فضای مرجع چیده می‌شوند و بعد *یکجا* به
            اندازه‌ی قاب کوچک می‌شوند، پس هر چیزی — عرض، فاصله، تورفتگی، قلم —
            با یک نسبت کم می‌شود و هیچ‌وقت از تصویر بیرون نمی‌زند. */}
        <div className={`a-overlay-scale grid grid-cols-1 ${OVERLAY_VERTICAL[data.contentPosition] || OVERLAY_VERTICAL.center}`}>
        {overlay.map(({ child, node }) => {
          const box = blockBoxProps(child);
          const alignSelf = BLOCK_ALIGN_SELF[child?.layout?.alignY];
          return <div
            key={child.id}
            className={`pointer-events-auto min-w-0 *:my-0${box ? ` ${box.className}` : ""}`}
            style={box || alignSelf ? { ...(box?.style || {}), ...(alignSelf ? { alignSelf } : null) } : undefined}
          >{node}</div>;
        })}
        </div>
      </div> : null}
    </div> : grid}
    {data.caption ? <figcaption className="mt-3 text-center text-xs leading-6 text-gray-500">{data.caption}</figcaption> : null}
  </figure>;
}

// ——— دکمه ————————————————————————————————————————————————————————————
// همه‌ی کلیدها اختیاری‌اند: دکمه‌ی قدیمی (فقط label/href/style) دقیقاً مثل قبل
// رندر می‌شود — جز آیکنِ فلش که دیگر اجباری نیست و پیش‌فرض ندارد.
const BUTTON_SIZE_CLASS = { sm: "px-4 py-2 text-sm", md: "px-6 py-3", lg: "px-8 py-4 text-lg" };
const BUTTON_VARIANT_CLASS = {
  outline: "border-black/20 hover:bg-gray-900 hover:text-white",
  secondary: "border-[var(--color-secondary)] bg-[var(--color-secondary)] text-gray-900",
  primary: "border-[var(--color-primary)] bg-[var(--color-primary)] text-white hover:bg-transparent hover:text-[var(--color-primary)]",
};
// سند RTL است: «راست» یعنی شروعِ خط.
const BUTTON_JUSTIFY = { right: "flex-start", center: "center", left: "flex-end" };
const BUTTON_ICON = { arrow: FiArrowLeft, external: FiExternalLink, download: FiDownload };

function videoEmbed(url) {
  try {
    const value = new URL(url);
    if (value.hostname.includes("youtube.com")) return `https://www.youtube-nocookie.com/embed/${value.searchParams.get("v") || ""}`;
    if (value.hostname === "youtu.be") return `https://www.youtube-nocookie.com/embed/${value.pathname.slice(1)}`;
    if (value.hostname.includes("vimeo.com")) return `https://player.vimeo.com/video/${value.pathname.split("/").filter(Boolean).pop()}`;
  } catch {}
  return null;
}

/**
 * هدرِ تمام‌عرضِ صفحه — *بیرونِ* هر ظرفی رندر می‌شود، پس مثلِ صفحه‌ی ورزش تمامِ
 * عرضِ صفحه را می‌گیرد. فاصله‌ی نوارِ بالا را خودِ Navbar با اسپیسرِ سراسری‌اش
 * می‌گذارد (h-[64px] lg:h-[75px])، پس اینجا هیچ فاصله‌ی دستی‌ای لازم نیست.
 */
// title: متنِ تیتر به جای data.title (H1 ِ پنل سئو)؛ alt ِ تصویر همان عنوانِ خودِ بلوک می‌ماند.
export function ArticleHeaderBlock({ block, headingTag = "h1", headingHidden = false, title = "" }) {
  const data = block?.data || {};
  if (!data.url && !data.title) return null;
  return <SportHero image={data.url} title={title || data.title} alt={data.title} headingTag={headingTag} headingHidden={headingHidden} />;
}

export default function ArticleBlockRenderer({ blocks = [], entities, preview = false, interactive = false }) {
  const maps = entities?.maps || {};
  const rate = entities?.rate || 1;
  /**
   * inMerged یعنی «این بلوک داخلِ خانه‌ی یک بلوکِ ادغام‌شده رندر می‌شود».
   *
   * تنها چیزی که با آن عوض می‌شود، شبکه‌ی *داخلیِ* خودِ بلوک است: بیرون، ستون‌ها
   * از نقطه‌شکن‌های صفحه می‌آیند (که همان اندازه‌ی همیشگیِ کارت را می‌دهد)، و
   * داخل، از عرضِ خانه‌ای که والد به بلوک داده است. محتوای بلوک دست‌نخورده است —
   * سلسله‌مراتب همان می‌ماند: ادغام جای بلوک را تعیین می‌کند، بلوک محتوای خودش را.
   */
  const renderBlock = (block, inMerged = false) => {
    const data = block.data || {};
    const v = blockVisuals(block);
    if (isMergedBlock(block)) {
      // فرزندان با همین renderBlock رندر می‌شوند — هر نوع بلوک داخلِ ادغام دقیقاً
      // همان‌طور دیده می‌شود که بیرونِ آن.
      const items = mergedChildren(block).map((child) => ({ child, node: renderBlock(child, true) })).filter((item) => item.node);
      if (!items.length) return null;
      // بدونِ grid: همان ردیفِ پیش‌فرضِ قبلی، بدونِ هیچ تغییری.
      // پیش‌نمایشِ ادمین وضعیتِ ذخیره‌نشده را رندر می‌کند، پس grid اینجا هم پاک‌سازی می‌شود.
      const grid = sanitizeMergedGrid(data.grid);
      const merged = grid
        ? <MergedGrid key={block.id} items={items} grid={grid} spacing={v.spacing} />
        : <MergedBlock key={block.id} items={items} spacing={v.spacing} />;
      // فقط از بلوک‌های لبه‌به‌لبه ساخته شده (مثلاً دو بنرِ کنارِ هم)؟ پس خودش هم
      // لبه‌به‌لبه است — مثلِ همان ردیفِ صفحه‌ی اصلی. ادغامِ تودرتو در خانه‌ی خودش می‌ماند.
      const bleeds = !inMerged && items.every(({ child }) => FULL_BLEED_BLOCK_TYPES.has(child.type));
      return bleeds ? <FullBleed key={block.id}>{merged}</FullBleed> : merged;
    }
    if (block.type === "tenadorTitle") {
      // متنِ نارنجی و ادامه‌ی عنوان یک عنوان‌اند؛ برشِ رنگ از همان رشته انجام
      // می‌شود، پس چندواژه‌ای هم درست رنگ می‌گیرد.
      const highlight = (data.highlight || "").trim();
      const rest = (data.title || "").trim();
      const title = [highlight, rest].filter(Boolean).join(" ");
      if (!title && !data.subtitle) return null;
      return <div key={block.id} className={blockSection} style={v.spacing || undefined}>
        <HomeSectionHeading id={safeHeadingId(block)} title={title} highlight={highlight} subtitle={data.subtitle || ""} />
      </div>;
    }
    if (block.type === "header") {
      // SportHero منبعِ یگانه است: ارتفاع، گرادیان، برشِ تصویر، تایپوگرافیِ h1 و
      // خطِ زیرِ آن همه از همان‌جا می‌آید. نبودنِ تصویر را هم خودش fallback دارد.
      // درونِ جریانِ بلوک‌ها (مینی‌مقاله، متنِ معرفی، پیش‌نمایش) صفحه H1 ِ خودش را
      // دارد، پس عنوان همان ظاهر را با <p> می‌گیرد تا H1 ِ دوم ساخته نشود.
      if (!data.url && !data.title) return null;
      return <div key={block.id} className={blockSection} style={v.spacing || undefined}>
        <SportHero image={data.url} title={data.title} alt={data.title} headingTag="p" />
      </div>;
    }
    if (block.type === "heading") {
      const level = ["h2", "h3", "h4"].includes(data.level) ? data.level : "h2";
      const Tag = level;
      const sizes = { h2: "text-2xl md:text-3xl", h3: "text-xl md:text-2xl", h4: "text-lg md:text-xl" };
      // «مثلِ پاراگراف»: همان کلاس‌های بلوکِ پاراگراف، تا فقط تگ عوض شود نه ظاهر.
      const look = data.look === "text" ? "rt-flow text-[16px] text-gray-700 md:text-[17px]" : `${sizes[level]} rt-flow font-black text-gray-900`;
      return <Tag key={block.id} id={safeHeadingId(block)} className={`${blockSection} ${look}`} style={merge(v.spacing, padded(v), v.text && { color: v.text }, v.align && { textAlign: v.align })} {...richContent(data)} />;
    }
    if (block.type === "paragraph") {
      const content = richContent(data);
      // شکستِ خط در حالتِ HTML با <br> می‌آید، پس whitespace-pre-line آنجا فقط
      // فاصله‌های اضافیِ خودِ نشانه‌گذاری را دوباره نمایش می‌داد.
      return <p key={block.id} className={`${content.children === undefined ? "" : "whitespace-pre-line "}rt-flow text-[16px] text-gray-700 md:text-[17px]`} style={merge(v.spacing, padded(v), v.text && { color: v.text }, v.align && { textAlign: v.align })} {...content} />;
    }
    // تصویرِ محتوا با نسبتِ واقعیِ خودش رندر می‌شود: عرض/ارتفاعِ ذخیره‌شده فقط
    // جا را پیش از بارگذاری رزرو می‌کند (aspect-ratio: auto w/h) و پس از بارگذاری
    // نسبتِ ذاتیِ تصویر جای آن را می‌گیرد — پس هیچ بُرشی رخ نمی‌دهد.
    if (block.type === "iconLogo") return data.url ? <IconLogoBlock key={block.id} data={data} visuals={v} spacing={v.spacing} /> : null;
    if (block.type === "imageSlider") {
      // تصویرها *همان* بلوکِ تصویرند و با همین renderBlock رندر می‌شوند، پس هر
      // توانایی‌ای که بیرون دارند (چند تصویر، پیوند، لایه‌ی تیره، بلوکِ رویی)
      // داخلِ اسلایدر هم دارند. inMerged چون سهمشان یک قابِ محدود است.
      const slides = imageSliderChildren(block).map((child) => ({ child, node: renderBlock(child, true) })).filter((item) => item.node);
      if (!slides.length) return null;
      const height = Math.min(IMAGE_SLIDER_HEIGHT.max, Math.max(IMAGE_SLIDER_HEIGHT.min, Number(data.height) || IMAGE_SLIDER_HEIGHT.default));
      const delay = Math.min(IMAGE_SLIDER_DELAY.max, Math.max(IMAGE_SLIDER_DELAY.min, Number(data.delay) || IMAGE_SLIDER_DELAY.default));
      return <div key={block.id} className={`${blockSection} relative`} style={v.spacing || undefined}>
        {/* ظرفِ اسکرولِ بومی + snap: کشیدن با ماوس کارِ DragScroll است و
            «رفتن به اسلایدِ درست» را خودِ snap انجام می‌دهد. */}
        <div
          data-image-slider
          role="region"
          aria-label="اسلایدر تصویر — برای دیدنِ بقیه به چپ و راست بکشید"
          tabIndex={0}
          className="a-slider snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-[var(--radius)] focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]"
          style={{ "--slide-h": `${height}px` }}
        >
          <DragScroll />
          <div className="flex">
            {slides.map(({ child, node }) => <div key={child.id} className="a-slide w-full shrink-0 snap-start">{node}</div>)}
          </div>
        </div>
        <ImageSliderControls delay={delay} />
      </div>;
    }
    if (block.type === "image" && !isPlainImageBlock(data)) {
      // بلوک‌های رویِ تصویر با همین renderBlock رندر می‌شوند و inMerged می‌گیرند:
      // سهمشان یک ناحیه‌ی محدود است، پس شبکه‌ی داخلیِ خودشان باید از عرضِ همان
      // ناحیه بیاید، نه از نقطه‌شکنِ صفحه — همان قاعده‌ی خانه‌ی بلوکِ ادغام‌شده.
      const overlay = imageOverlayChildren(block).map((child) => ({ child, node: renderBlock(child, true) })).filter((item) => item.node);
      return <ImageBlock key={block.id} data={data} spacing={v.spacing} inMerged={inMerged} overlay={overlay} />;
    }
    if (block.type === "image" && data.url) return <figure key={block.id} className={blockSection} style={v.spacing || undefined}><Image src={data.url} alt={data.alt || "تصویر مقاله"} width={data.width || 1600} height={data.height || 900} sizes="(max-width: 1024px) 100vw, 820px" className="h-auto w-full rounded-[var(--radius)]" />{data.caption ? <figcaption className="mt-3 text-center text-xs leading-6 text-gray-500">{data.caption}</figcaption> : null}</figure>;
    // هیچ بلوکی زیرِ تصویر رنگِ توپُر نمی‌گذارد: کاشیِ گالری یک bg-gray-100 داشت
    // (نگهدارنده‌ی زمانِ بارگذاری) که هر PNG شفافی را روی یک مستطیلِ خاکستری صاف
    // می‌کرد — جای پس‌زمینه‌ی صفحه. ابعادِ کاشی از aspect-* می‌آید نه از رنگ، پس
    // حذفش نه پرش می‌سازد نه چیزی از تصویرهای بدونِ شفافیت کم می‌کند.
    if (block.type === "video" && data.url) {
      const embed = videoEmbed(data.url);
      return <figure key={block.id} className={blockSection} style={v.spacing || undefined}><div className="aspect-video overflow-hidden rounded-[var(--radius)] bg-black">{embed ? <iframe src={embed} title={data.title || "ویدئوی مقاله"} loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen className="h-full w-full" /> : <video src={data.url} controls preload="metadata" className="h-full w-full" />}</div>{data.title ? <figcaption className="mt-3 text-center text-xs text-gray-500">{data.title}</figcaption> : null}</figure>;
    }
    if (block.type === "quote") return <blockquote key={block.id} className={`${blockSection} border-r-4 border-[var(--color-primary)] bg-[color-mix(in_srgb,var(--color-primary)_6%,white)] px-6 py-5 rt-flow text-lg font-bold text-gray-800`} style={merge(v.spacing, v.accent && { borderRightColor: v.accent }, v.background && { backgroundColor: v.background }, v.text && { color: v.text }, v.align && { textAlign: v.align })}><p {...richContent(data)} />{data.author ? <footer className="mt-3 text-sm font-normal text-gray-500">— {data.author}</footer> : null}</blockquote>;
    if (block.type === "divider") return <hr key={block.id} className="my-10 border-gray-200" style={merge(v.spacing, v.accent && { borderColor: v.accent })} />;
    if (block.type === "button" && data.href) {
      // رنگِ دلخواه، حالتِ hover کلاس‌ها را کنار می‌گذارد (inline همیشه برنده است)
      // که رفتارِ قابلِ پیش‌بینی‌تری است تا ترکیبِ نیمه‌کاره‌ی دو رنگ.
      const label = v.text || (v.accent ? readableOn(v.accent) : null);
      const Icon = BUTTON_ICON[data.icon];
      return <div key={block.id} className={blockSection} style={merge(v.spacing, data.align && { textAlign: data.align })}>
        <Link
          href={siteHref(data.href)}
          className={`a-btn ${data.fullWidth ? "flex w-full" : "inline-flex"} items-center gap-2 rounded-[var(--radius)] border-2 font-bold transition-colors ${BUTTON_SIZE_CLASS[data.size] || BUTTON_SIZE_CLASS.md} ${BUTTON_VARIANT_CLASS[data.style] || BUTTON_VARIANT_CLASS.primary}`}
          style={merge(
            v.accent && { backgroundColor: v.accent, borderColor: v.accent },
            label && { color: label },
            data.fontSize && { fontSize: `${data.fontSize}px` },
            // چینشِ متن فقط وقتی دیده می‌شود که دکمه از متنش پهن‌تر باشد (تمام‌عرض).
            data.fullWidth && { justifyContent: BUTTON_JUSTIFY[data.textAlign] || "center" },
          )}
        >{data.label || "مشاهده"}{Icon ? <Icon aria-hidden="true" /> : null}</Link>
      </div>;
    }
    if (block.type === "callout") return <aside key={block.id} className={`${blockSection} flex gap-4 rounded-[var(--radius)] border border-[color-mix(in_srgb,var(--color-primary)_25%,transparent)] bg-[color-mix(in_srgb,var(--color-primary)_7%,white)] p-5`} style={merge(v.spacing, v.background && { backgroundColor: v.background }, v.accent && { borderColor: v.accent })}><FiInfo className="mt-1 shrink-0 text-xl text-[var(--color-primary)]" style={v.accent ? { color: v.accent } : undefined} /><div style={v.align ? { textAlign: v.align } : undefined}>{data.title ? <strong className="mb-2 block text-gray-900" style={v.text ? { color: v.text } : undefined}>{data.title}</strong> : null}<RichParagraph className="text-sm leading-7 text-gray-700" style={v.text ? { color: v.text } : undefined} html={data.html} text={data.text} preLine /></div></aside>;
    if (block.type === "table") {
      const variant = TABLE_VARIANTS[v.tableVariant] || TABLE_VARIANTS.default;
      const head = v.accent ? { backgroundColor: v.accent, color: readableOn(v.accent) } : undefined;
      const cell = v.text ? { color: v.text } : undefined;
      return <div key={block.id} className={`${blockSection} ${variant.wrapper}`} style={v.spacing || undefined}><DragScroll /><table className="w-full min-w-[560px] text-right text-sm"><thead className={variant.head} style={head}><tr>{(data.headers || []).map((header, index) => <th key={index} scope="col" className={variant.th}>{header}</th>)}</tr></thead><tbody>{(data.rows || []).map((row, rowIndex) => <tr key={rowIndex} className={variant.row}>{row.map((cellValue, index) => <td key={index} className={variant.cell} style={cell}>{cellValue}</td>)}</tr>)}</tbody></table></div>;
    }
    if (block.type === "faq") return <section key={block.id} className={blockSection} style={v.spacing || undefined}><div className="space-y-3">{(data.items || []).filter((item) => item.question).map((item, index) => <details key={index} className="group rounded-[var(--radius)] border border-gray-200 bg-white p-5" style={merge(v.background && { backgroundColor: v.background }, v.accent && { borderColor: v.accent })}><summary className="cursor-pointer list-none font-bold text-gray-900" style={v.text ? { color: v.text } : undefined}>{item.question}</summary><RichParagraph className="mt-4 border-t border-gray-100 pt-4 leading-8 text-gray-600" style={merge(v.text && { color: v.text }, item.answerAlign && { textAlign: item.answerAlign })} html={item.answerHtml} text={item.answer} /></details>)}</div></section>;
    if (block.type === "productCard") {
      // محصولِ نو با کارتِ محصول، آگهیِ دست‌دوم با کارتِ دست‌دوم — همان کارت‌های سایت.
      const products = outOfStockLast(ordered(data.product, maps.products));
      const used = products.length ? [] : ordered(data.usedProduct, maps.usedProducts);
      if (!products.length && !used.length) return null;
      return <section key={block.id} className={blockSection} style={v.spacing || undefined}>
        {data.title ? <h2 className="mb-5 text-xl font-black" style={v.text ? { color: v.text } : undefined}>{data.title}</h2> : null}
        {products.length ? <PublicProductGrid products={products} rate={rate} fill={inMerged} /> : <PublicUsedProductGrid products={used} fill={inMerged} />}
      </section>;
    }
    if (block.type === "productSlider" || block.type === "usedProductSlider") {
      // همان اسلایدرِ «پرفروش‌ترین‌ها»ی صفحه‌ی اصلی (BestSellers)، لبه‌به‌لبه. عنوان
      // یک متن است و واژه‌ی اولش نارنجی، مثلِ صفحه‌ی اصلی. کلیدِ غایب (اسلایدرِ قدیمی)
      // پیش‌فرضِ خودِ کامپوننت را می‌گیرد.
      // «اسلایدر محصولات دست دوم» همین است، با آگهی‌ها و نشانیِ دکمه‌ی دسته‌ی خودش.
      const secondHand = block.type === "usedProductSlider" ? entities?.usedSliders?.[String(block.id)] || {} : null;
      const products = secondHand ? [] : ordered(data.products, maps.products);
      const usedProducts = secondHand ? inOrder(data.usedProducts, secondHand.products) : ordered(data.usedProducts, maps.usedProducts);
      if (!products.length && !usedProducts.length) return null;
      const title = typeof data.title === "string" ? data.title.trim() : undefined;
      const slider = <BestSellers
        products={products}
        usedProducts={usedProducts}
        rate={rate}
        title={title}
        highlight={title === undefined ? undefined : title.split(/\s+/)[0]}
        subtitle={data.subtitle}
        ctaLabel={data.cta}
        ctaHref={secondHand ? secondHand.href : siteHref(data.ctaHref)}
        isolated
        fitContainer={inMerged}
      />;
      return <div key={block.id} className={blockSection} style={v.spacing || undefined}>{inMerged ? slider : <FullBleed>{slider}</FullBleed>}</div>;
    }
    if (block.type === "brandBar") {
      // همان نوارِ برندهای صفحه‌ی اصلی (BrandsTicker) با همان ترتیب؛ brands غایب یعنی
      // همه، وگرنه فقط برندهای انتخاب‌شده.
      const all = entities?.tickerBrands || [];
      const chosen = Array.isArray(data.brands) ? new Set(data.brands.map(String)) : null;
      const brands = chosen ? all.filter((brand) => chosen.has(brand.id)) : all;
      if (!brands.length) return null;
      const bar = <BrandsTicker brands={brands} />;
      return <div key={block.id} className={blockSection} style={v.spacing || undefined}>{inMerged ? bar : <FullBleed>{bar}</FullBleed>}</div>;
    }
    if (block.type === "sportSeriesSlider") {
      // همان اسلایدرِ سری‌های صفحه‌ی ورزش (SeriesSlider)؛ فقط عنوان از داده‌ی بلوک
      // می‌آید و کارت‌ها به /ورزش/برند/سری می‌روند. داخلِ خانه‌ی ادغام، تعدادِ کارت
      // از عرضِ همان خانه حساب می‌شود (fitContainer)، نه از پنجره.
      const resolved = entities?.sportSeries?.[String(block.id)];
      const series = inOrder(data.series, resolved?.series);
      if (!series.length) return null;
      const slider = <SeriesSlider
        series={series}
        sportSlug={resolved.sport.slug}
        sportTitle={resolved.sport.title}
        heading={{ highlight: data.highlight || "", title: data.title || "", subtitle: data.subtitle || "" }}
        fitContainer={inMerged}
      />;
      // مثلِ صفحه‌ی ورزش لبه‌به‌لبه؛ داخلِ خانه‌ی ادغام یا روی تصویر در همان خانه می‌ماند.
      return <div key={block.id} className={blockSection} style={v.spacing || undefined}>
        {inMerged ? slider : <FullBleed>{slider}</FullBleed>}
      </div>;
    }
    if (block.type === "reviewSlider") {
      const reviews = ordered(data.reviews, maps.reviews);
      if (!reviews.length) return null;
      // بلوکی که پیش از عنوان‌دار شدن ذخیره شده کلیدها را ندارد → عنوانِ پیش‌فرض.
      const heading = Object.fromEntries(Object.entries(REVIEW_SLIDER_HEADING).map(([key, fallback]) => [key, data[key] ?? fallback]));
      const slider = <ReviewSlider reviews={reviews} heading={heading} />;
      // مثلِ اسلایدرِ سری‌ها لبه‌به‌لبه؛ داخلِ خانه‌ی ادغام یا روی تصویر در همان خانه.
      return <div key={block.id} className={blockSection} style={v.spacing || undefined}>{inMerged ? slider : <FullBleed>{slider}</FullBleed>}</div>;
    }
    if (block.type === "comparisonBanner" || block.type === "matchBanner") {
      // همان دو بنرِ صفحه‌ی اصلی، فقط با متن‌های بلوک. کلیدِ غایب (undefined) پیش‌فرضِ
      // خودِ بنر را می‌گیرد. اندازه‌ها با container query از عرضِ خودِ بلوک می‌آیند،
      // پس در ستونِ مقاله، تمام‌عرض یا کنارِ هم در یک بلوکِ ادغام‌شده درست است.
      // لبه‌به‌لبه مثلِ صفحه‌ی اصلی؛ دو بنرِ کنارِ هم در یک بلوکِ ادغام‌شده را خودِ
      // بلوکِ ادغام‌شده لبه‌به‌لبه می‌کند (FULL_BLEED_BLOCK_TYPES).
      const Banner = block.type === "comparisonBanner" ? ComparisonBanner : MatchBanner;
      const banner = <Banner title={data.title} highlight={data.highlight} description={data.description} cta={data.cta} />;
      return <div key={block.id} className={blockSection} style={v.spacing || undefined}>{inMerged ? banner : <FullBleed>{banner}</FullBleed>}</div>;
    }
    if (block.type === "relatedArticles") {
      const articles = ordered(data.articles, maps.articles).filter((item) => item.category?.status !== "archived");
      return articles.length ? <section key={block.id} className={blockSection} style={v.spacing || undefined}><h2 className="mb-5 text-xl font-black" style={v.text ? { color: v.text } : undefined}>{data.title || "مقالات مرتبط"}</h2><div className={`grid gap-4 ${inMerged ? slotGrid(articles.length) : "md:grid-cols-2"}`}>{articles.map((article) => <ArticleCard key={article._id} article={article} />)}</div></section> : null;
    }
    if (block.type === "newsletterCta") return <section key={block.id} className={`${blockSection} rounded-[var(--radius)] bg-[#20232a] p-6 text-white md:p-8`} style={merge(v.spacing, v.background && { backgroundColor: v.background }, v.text && { color: v.text })}><h2 className="text-2xl font-black">{data.title || "عضویت در خبرنامه تنادور"}</h2><RichParagraph className="mt-2 leading-8 text-gray-300" style={v.text ? { color: v.text } : undefined} html={data.descriptionHtml} text={data.description || "جدیدترین راهنماها و پیشنهادهای تنادور را دریافت کنید."} />{preview ? <div className="mt-4 inline-flex rounded-[var(--radius)] bg-[var(--color-secondary)] px-5 py-2.5 text-sm font-bold text-gray-900" style={v.accent ? { backgroundColor: v.accent, color: readableOn(v.accent) } : undefined}>{data.buttonLabel || "\u0639\u0636\u0648\u06cc\u062a"}</div> : <ArticleNewsletterForm buttonLabel={data.buttonLabel} />}</section>;
    if (block.type === "customHtml" && data.html) return <div key={block.id} className={`${blockSection} rt-flow text-gray-700`} style={merge(v.spacing, padded(v), v.text && { color: v.text })} dangerouslySetInnerHTML={{ __html: sanitizeArticleHtml(data.html) }} />;
    return null;
  };

  // بلوک‌هایی که چیزی رندر نمی‌کنند پیش از گروه‌بندی کنار می‌روند تا نه جایی در
  // سطر بگیرند و نه دنباله‌ی کنارِ‌هم را بی‌دلیل بشکنند.
  /**
   * جعبه‌ی چیدمان دورِ بلوک — *فقط* وقتی چیزی برای اعمال هست. بلوکی که چیدمان
   * ندارد هیچ wrapper اضافه‌ای نمی‌گیرد، پس خروجیِ محتوای موجود بایت‌به‌بایت
   * همان قبلی است.
   *
   * در حالتِ interactive (پیش‌نمایشِ قابلِ ویرایش) همین wrapper شناسه‌ی بلوک را
   * هم حمل می‌کند: کلیک روی هر فرزندی — از جمله فرزندِ یک بلوکِ ادغام‌شده — با
   * closest به همین بیرونی‌ترین بلوک می‌رسد، پس انتخابِ بلوکِ ادغام‌شده هرگز به
   * فرزندش نمی‌شکند.
   */
  const boxed = (block, node) => {
    const box = blockBoxProps(block);
    if (!box && !interactive) return node;
    const hooks = interactive ? { "data-block-id": block.id, "data-block-type": block.type } : null;
    // دستگیره‌ی کشیدن باید *داخلِ* همین wrapper باشد تا با بلوک جابه‌جا شود.
    // نویسه‌ی ⠿ است تا رندرِ عمومی به هیچ آیکونی وابسته نشود؛ استایلش در تمِ
    // ادمین است و بیرونِ پیش‌نمایش اصلاً کلاسی برای نمایشش وجود ندارد.
    // دستگیره‌ی کشیدن و دکمه‌ی ویرایش. دکمه‌ی ویرایش لازم است چون در پیش‌نمایش
    // دابل‌کلیک روی یک *پیوند* آن را در زبانه‌ی تازه باز می‌کند؛ بلوکی که تمامش
    // یک پیوند است (کارتِ محصول) بدونِ این دکمه راهی برای ویرایش نداشت.
    const handle = interactive
      ? [
        <span key="handle" data-drag-handle="" className="preview-handle" aria-hidden="true">⠿</span>,
        <span key="edit" data-edit-block="" className="preview-edit" role="button" tabIndex={-1} title="ویرایش این بلوک" aria-hidden="true">✎</span>,
      ]
      : null;
    // بدونِ چیدمان، wrapper فقط یک div خالیِ بی‌اثر است (نه flex) تا در حالتِ
    // interactive هم پیش‌نمایش دقیقاً همان چیزی باشد که سایت نشان می‌دهد.
    if (!box) return <div key={block.id} {...hooks}>{handle}{node}</div>;
    return <div key={block.id} className={box.className} style={box.style} {...hooks}>{handle}{node}</div>;
  };

  const rendered = [];
  // محتوای ذخیره‌شده پیش از حذفِ گالری/محصولاتِ دست‌دوم/اسلایدرِ برند به جانشینش
  // رندر می‌شود؛ بی‌جانشین‌ها (بلوک‌های پویا و اسلایدرهای کالکشن/دسته/ورزش) هیچ.
  const current = hasLegacyBlocks(blocks) ? upgradeLegacyBlocks(blocks) : blocks;
  for (const block of normalizeHeadingLevels(current)) {
    const node = renderBlock(block);
    if (node) rendered.push({ block, node: boxed(block, node) });
  }

  return groupBlockRows(rendered, (item) => blockWidth(item.block)).map((row) => {
    // سطرِ تمام‌عرض بدونِ هیچ wrapper اضافه‌ای برمی‌گردد؛ مقاله‌های قدیمی دقیقاً
    // همان خروجیِ قبلی را می‌دهند.
    if (!row.sized) return row.blocks[0].node;
    // زیرِ md اصلاً grid نیست، پس فرزندها بلوکی می‌مانند و طبیعی روی هم می‌چینند.
    return (
      <div key={`row-${row.blocks[0].block.id}`} className="md:grid md:grid-cols-6 md:items-start md:gap-x-6">
        {row.blocks.map((item) => {
          const alignSelf = BLOCK_ALIGN_SELF[item.block?.layout?.alignY];
          return <div key={item.block.id} className={`min-w-0 ${BLOCK_WIDTH_CLASS[blockWidth(item.block)]}`} style={alignSelf ? { alignSelf } : undefined}>{item.node}</div>;
        })}
      </div>
    );
  });
}

