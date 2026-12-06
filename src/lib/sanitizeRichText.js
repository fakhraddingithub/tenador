import sanitizeHtml from "sanitize-html";
import { siteHref } from "./siteHref.js";

/**
 * پاک‌سازیِ متنِ غنیِ بلوک‌های متنی (تیتر، پاراگراف، نقل‌قول).
 *
 * عمداً از sanitizeArticleHtml جداست: آن یکی برای بلوکِ «HTML سفارشی» است و
 * واژگانِ بازتری دارد. اینجا فقط قالب‌بندیِ درون‌خطی اجازه دارد، پس مرزِ امنیتیِ
 * آن بلوک با افزودنِ این قابلیت گشاد نمی‌شود.
 */

// اندازه‌ی متن به پیکسل، مثلِ Word: عددی که ادمین می‌بیند همان است که در سایت
// رندر می‌شود. فهرستِ پیش‌فرضِ کشویی + هر عددِ صحیحِ دلخواه در همین بازه.
export const RICH_TEXT_PX_SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 22, 24, 26, 28, 32, 36, 40, 48, 56, 64, 72, 96];
export const RICH_TEXT_PX_RANGE = { min: 8, max: 96 };

// اندازه‌های نسبیِ قدیمی. دیگر ساخته نمی‌شوند ولی محتوای ذخیره‌شده با آن‌ها
// باید همچنان معتبر بماند — این پاک‌ساز هنگامِ رندرِ عمومی هم اجرا می‌شود.
export const RICH_TEXT_LEGACY_EM_SIZES = ["0.8em", "1em", "1.25em", "1.5em", "2em"];

// ارتفاعِ خط به‌صورتِ *ضریب* ذخیره می‌شود، نه طول. عددِ بی‌واحد با اندازه‌ی قلمِ
// همان متن حساب می‌شود، پس تغییرِ اندازه هم آن را خراب نمی‌کند و هم لازم نیست
// دوباره تنظیم شود — چیزی که "24px" نمی‌دهد.
export const RICH_TEXT_LINE_HEIGHTS = [1, 1.15, 1.25, 1.5, 1.75, 2, 2.5];
export const RICH_TEXT_LINE_HEIGHT_RANGE = { min: 0.8, max: 3 };

/**
 * ورودیِ دلخواهِ کاربر ("1.5", "۱٫۵", "1,5") → ضریبِ ارتفاعِ خط در بازه، یا null.
 * حداکثر دو رقمِ اعشار (همان چیزی که الگوی پاک‌سازی می‌پذیرد).
 */
export function normalizeLineHeight(value) {
  const raw = String(value ?? "")
    .trim()
    .replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
    .replace(/[٫,]/g, ".")
    .trim();
  if (!/^\d+(?:\.\d+)?$/.test(raw)) return null;
  const height = Math.round(Number(raw) * 100) / 100;
  return height >= RICH_TEXT_LINE_HEIGHT_RANGE.min && height <= RICH_TEXT_LINE_HEIGHT_RANGE.max ? height : null;
}

/**
 * ورودیِ دلخواهِ کاربر ("18", "18px", " ۱۸ ") → عددِ صحیحِ px در بازه، یا null.
 * اعشار گرد می‌شود؛ خارج از بازه رد می‌شود (نه اینکه بی‌صدا به لبه بچسبد).
 */
export function normalizeFontSizePx(value) {
  const raw = String(value ?? "")
    .trim()
    .replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
    .replace(/px$/i, "")
    .trim();
  if (!/^\d+(?:\.\d+)?$/.test(raw)) return null;
  const size = Math.round(Number(raw));
  return size >= RICH_TEXT_PX_RANGE.min && size <= RICH_TEXT_PX_RANGE.max ? size : null;
}

// ۸ تا ۹۶، فقط عددِ صحیح — همان بازه‌ی normalizeFontSizePx.
const PX_SIZE_PATTERN = /^(?:[89]|[1-8]\d|9[0-6])px$/;
const LEGACY_EM_PATTERN = new RegExp(`^(?:${RICH_TEXT_LEGACY_EM_SIZES.map((size) => size.replace(".", "\\.")).join("|")})$`);
const LINE_HEIGHT_PATTERN = /^(?:0?\.(?:8\d?|9\d?)|[12](?:\.\d{1,2})?|3(?:\.0{1,2})?)$/;
const STYLEABLE = ["span", "b", "strong", "i", "em", "u", "s"];
const MAX_INPUT = 100000;

const OPTIONS = {
  allowedTags: ["b", "strong", "i", "em", "u", "s", "a", "span", "br"],
  allowedAttributes: {
    // style روی پیوند هم: وقتی ادمین رنگ را روی *تمامِ* متنِ یک پیوند می‌گذارد،
    // کروم آن را مستقیم روی خودِ <a> می‌نویسد، نه روی span ای داخلش. بدونِ این،
    // رنگ هنگامِ ذخیره دور ریخته می‌شد. مقدارها همان فهرستِ allowedStyles است.
    a: ["href", "target", "rel", "style"],
    ...Object.fromEntries(STYLEABLE.map((tag) => [tag, ["style"]])),
  },
  allowedStyles: {
    "*": {
      // execCommand در مرورگرها rgb() می‌دهد و انتخابگرِ رنگ هگز؛ هر دو پذیرفته
      // می‌شوند، ولی هیچ شکلِ دیگری (نام، var، url، expression) نه.
      color: [/^#[0-9a-fA-F]{6}$/, /^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/],
      "font-size": [PX_SIZE_PATTERN, LEGACY_EM_PATTERN],
      // ۰٫۸ تا ۳، بی‌واحد، حداکثر دو رقمِ اعشار — همان بازه‌ی normalizeLineHeight.
      "line-height": [LINE_HEIGHT_PATTERN],
    },
  },
  allowedSchemes: ["http", "https", "mailto", "tel"],
  allowProtocolRelative: false,
  transformTags: {
    // contentEditable برای هر خطِ تازه یک div (یا p) می‌سازد. تبدیلشان به br
    // هم شکستِ خط را نگه می‌دارد و هم از تودرتوییِ نامعتبرِ block داخلِ <p>
    // در رندرِ عمومی جلوگیری می‌کند.
    div: "br",
    p: "br",
    // پیوندِ مطلق به خودِ سایت (با www یا بی آن) نسبی می‌شود؛ این پاک‌ساز هنگامِ
    // رندر هم اجرا می‌شود، پس محتوای ذخیره‌شده هم بی‌مهاجرت درست درمی‌آید.
    a: (tagName, attribs) => ({
      tagName,
      attribs: {
        ...attribs,
        ...(attribs.href ? { href: siteHref(attribs.href) } : {}),
        ...(attribs.target === "_blank" ? { rel: "noopener noreferrer" } : {}),
      },
    }),
  },
};

const EDGE_BREAKS = /^(?:\s|<br\s*\/?>)+|(?:\s|<br\s*\/?>)+$/g;

export function sanitizeRichText(value) {
  if (typeof value !== "string" || !value) return "";
  return sanitizeHtml(value.slice(0, MAX_INPUT), OPTIONS).replace(EDGE_BREAKS, "");
}

// «قالب‌بندیِ واقعی» یعنی یک تگِ معنادار یا یک spanِ استایل‌دار. spanِ خالی
// (که استایلش رد شده) و br به‌تنهایی به حساب نمی‌آیند.
const MEANINGFUL = /<(?:b|strong|i|em|u|s|a)(?:\s|>)|<span\s+style=/i;

/**
 * مقداری که باید در data.html ذخیره شود — یا رشته‌ی خالی، اگر متن هیچ
 * قالب‌بندی‌ای ندارد. رشته‌ی خالی یعنی کلیدِ html اصلاً نوشته نمی‌شود و بلوک
 * دقیقاً از همان مسیرِ رندرِ متنِ ساده‌ی قبلی عبور می‌کند.
 */
export function richTextValue(value) {
  const html = sanitizeRichText(value);
  return MEANINGFUL.test(html) ? html : "";
}
