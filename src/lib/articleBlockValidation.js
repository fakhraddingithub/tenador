import mongoose from "mongoose";
// نسبی، نه با نامک @: این فایل مستقیم زیر node هم تست می‌شود.
import { normalizeFontSizePx, richTextValue } from "./sanitizeRichText.js";
import {
  IMAGE_CONTENT_POSITIONS, IMAGE_DISPLAY_HEIGHT, IMAGE_SHADE_DEFAULTS, IMAGE_SHADE_DIRECTIONS, MAX_IMAGE_BLOCK_ITEMS, clampImageShade, mirrorFirstImage, normalizeHexColor, normalizeImageHref,
} from "./articleImageBlock.js";
import { FAQ_ANSWER_ALIGNS, IMAGE_SLIDER_DELAY, IMAGE_SLIDER_HEIGHT, REVIEW_SLIDER_HEADING } from "./articleBlockTypes.js";
import { COMPARISON_BANNER_TEXT, MATCH_BANNER_TEXT, PRODUCT_SLIDER_TEXT, USED_PRODUCT_SLIDER_TEXT } from "./homeBannerTexts.js";
import { ICON_LOGO_BACKGROUND, ICON_LOGO_PADDING, ICON_LOGO_RADIUS, ICON_LOGO_SIZE, parseImageSource } from "./entityImages.js";

const string = (value, max) => typeof value === "string" ? value.trim().slice(0, max) : "";

/** عدد را روی پله‌ی تعریف‌شده و داخلِ بازه می‌نشاند؛ نامعتبر → پیش‌فرض. */
const clampStep = (value, spec) => {
  const number = Math.round(Number(value) / spec.step) * spec.step;
  if (!Number.isFinite(number)) return spec.default;
  return Math.min(spec.max, Math.max(spec.min, number));
};

// کلیدِ html فقط وقتی ساخته می‌شود که قالب‌بندیِ واقعی وجود داشته باشد؛ در غیر
// این صورت شیءِ خالی برمی‌گردد و دادهٔ بلوک دقیقاً همان شکلِ قبلی را دارد.
// key: کلیدِ html کنارِ متنِ ساده‌اش — "html" برای متنِ اصلیِ بلوک، و `<کلید>Html`
// برای فیلدهای دیگر (پاسخِ پرسش، توضیحِ خبرنامه) که متنِ ساده‌شان نامِ خودش را دارد.
const rich = (value, key = "html") => {
  const html = richTextValue(value);
  return html ? { [key]: html } : {};
};

export function safeArticleUrl(value, { media = false } = {}) {
  const raw = string(value, 2000);
  if (!raw) return "";
  if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
  try {
    const url = new URL(raw);
    const allowed = media ? ["http:", "https:"] : ["http:", "https:", "mailto:", "tel:"];
    return allowed.includes(url.protocol) ? url.toString() : "";
  } catch {
    return "";
  }
}

// ——— استایلِ سطحِ بلوک ————————————————————————————————————————————————
// واژگان بسته و کوچک است: فقط همین کلیدها و همین مقادیر. هر چیزِ دیگری دور
// ریخته می‌شود تا هیچ مقدارِ دلخواهِ CSS به DOM نرسد.
export const BLOCK_SPACINGS = ["none", "sm", "md", "lg"];
export const BLOCK_TABLE_VARIANTS = ["default", "striped", "bordered", "plain"];
export const BLOCK_COLOR_KEYS = ["textColor", "background", "accent"];
export const BLOCK_ALIGNS = ["left", "center", "right"];

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function hexColor(value) {
  if (typeof value !== "string") return undefined;
  const raw = value.trim();
  return HEX_COLOR.test(raw) ? raw.toLowerCase() : undefined;
}

/**
 * مقادیرِ پیش‌فرض ("md" و "default") عمداً حذف می‌شوند و اگر هیچ کلیدی باقی
 * نماند خروجی undefined است — یعنی «بدونِ استایل» هرگز به‌صورتِ یک شیءِ truthy
 * ذخیره نمی‌شود و بلوک دقیقاً مثل قبل رندر می‌گردد.
 */
export function sanitizeArticleBlockStyle(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;

  const style = {};
  // پیش‌فرض حالا «بدونِ فاصله» است، پس همان یکی حذف می‌شود و "md" (فاصله‌ی
  // ۳۶پیکسلیِ قدیمی، که مهاجرت روی محتوای موجود نوشته) باید ذخیره بماند.
  if (value.spacing !== "none" && BLOCK_SPACINGS.includes(value.spacing)) style.spacing = value.spacing;
  for (const key of BLOCK_COLOR_KEYS) {
    const color = hexColor(value[key]);
    if (color) style[key] = color;
  }
  if (value.tableVariant !== "default" && BLOCK_TABLE_VARIANTS.includes(value.tableVariant)) {
    style.tableVariant = value.tableVariant;
  }
  if (BLOCK_ALIGNS.includes(value.align)) style.align = value.align;

  return Object.keys(style).length ? style : undefined;
}

function url(value, errors, field, options) {
  const raw = string(value, 2000);
  const safe = safeArticleUrl(raw, options);
  if (raw && !safe) errors[field] = "URL is invalid or uses an unsupported protocol";
  return safe;
}

function id(value, errors, field) {
  if (value == null || value === "") return null;
  if (!mongoose.isValidObjectId(value)) {
    errors[field] = "Entity id is invalid";
    return null;
  }
  return String(value);
}

function idList(value, errors, field, max = 50) {
  if (!Array.isArray(value)) return [];
  const result = [...new Set(value.map(String))].slice(0, max);
  if (result.some((item) => !mongoose.isValidObjectId(item))) {
    errors[field] = "Entity list contains an invalid id";
    return result.filter((item) => mongoose.isValidObjectId(item));
  }
  if (value.length > max) errors[field] = `Entity list cannot exceed ${max} items`;
  return result;
}

const positiveInt = (value) => (Number.isInteger(value) && value > 0 ? value : undefined);

// بلوکِ تصویرِ بدونِ کلیدهای جدید دقیقاً همان خروجیِ قبلی را می‌دهد؛ کلیدهای
// images / displayHeight / shade / contentPosition فقط وقتی اضافه می‌شوند که
// واقعاً مقدار دارند.
function imageBlock(data, errors, field) {
  const result = { url: url(data.url, errors, `${field}.url`, { media: true }), alt: string(data.alt, 300), caption: string(data.caption, 500), width: positiveInt(data.width), height: positiveInt(data.height) };

  if (Array.isArray(data.images)) {
    if (data.images.length > MAX_IMAGE_BLOCK_ITEMS) errors[`${field}.images`] = `Image block cannot exceed ${MAX_IMAGE_BLOCK_ITEMS} images`;
    const images = data.images.slice(0, MAX_IMAGE_BLOCK_ITEMS).map((item, index) => {
      const image = item && typeof item === "object" && !Array.isArray(item) ? item : {};
      const at = `${field}.images.${index}`;
      const entry = { url: url(image.url, errors, `${at}.url`, { media: true }), alt: string(image.alt, 300) };
      if (positiveInt(image.width)) entry.width = image.width;
      if (positiveInt(image.height)) entry.height = image.height;
      const href = normalizeImageHref(image.href);
      if (href === null) errors[`${at}.href`] = `پیوندِ تصویرِ ${index + 1} نامعتبر است (مثلاً ‎/tennis/racket‎ یا ‎https://…‎)`;
      else if (href) entry.href = href;
      return entry;
    }).filter((image) => image.url);
    if (images.length) Object.assign(result, { images }, mirrorFirstImage(images));
  }

  if (data.displayHeight != null && data.displayHeight !== "") {
    const height = Math.round(Number(data.displayHeight));
    if (Number.isFinite(height)) {
      result.displayHeight = Math.min(IMAGE_DISPLAY_HEIGHT.max, Math.max(IMAGE_DISPLAY_HEIGHT.min, height));
    }
  }

  // لایه‌ی تیره و جای عمودیِ بلوک‌های روی تصویر. پیش‌فرض‌ها ذخیره نمی‌شوند، پس
  // بلوکِ تصویرِ موجود بایت‌به‌بایت همان داده‌ی قبلی را نگه می‌دارد. خودِ
  // data.blocks اینجا نیست: بلوک‌های تودرتو در sanitizeBlock بازگشتی پاک می‌شوند،
  // با همان اعتبارسنجی‌ای که بیرون دارند.
  const shade = clampImageShade(data.shade);
  if (shade) result.shade = shade;
  // رنگ، گرادیان و جای لایه: فقط مقدارِ معتبر و غیرپیش‌فرض نوشته می‌شود. رنگِ دوم و
  // جهت حتی در حالتِ «رنگِ ساده» نگه داشته می‌شوند تا برگشتن به گرادیان آن‌ها را گم نکند.
  const colour = normalizeHexColor(data.shadeColor);
  if (colour && colour !== IMAGE_SHADE_DEFAULTS.color) result.shadeColor = colour;
  const colour2 = normalizeHexColor(data.shadeColor2);
  if (colour2 && colour2 !== IMAGE_SHADE_DEFAULTS.color2) result.shadeColor2 = colour2;
  if (data.shadeMode === "gradient") result.shadeMode = "gradient";
  if (data.shadeDirection !== IMAGE_SHADE_DEFAULTS.direction && IMAGE_SHADE_DIRECTIONS.includes(data.shadeDirection)) result.shadeDirection = data.shadeDirection;
  if (data.shadeLayer === "below") result.shadeLayer = "below";
  if (data.contentPosition !== "center" && IMAGE_CONTENT_POSITIONS.includes(data.contentPosition)) result.contentPosition = data.contentPosition;
  return result;
}

// واژگانِ بسته‌ی دکمه (هم‌نام با کنترل‌های ویرایشگر).
export const BUTTON_ALIGNS = ["right", "center", "left"];
export const BUTTON_SIZES = ["sm", "md", "lg"];
export const BUTTON_ICONS = ["none", "arrow", "external", "download"];

// دو بنرِ صفحه‌ی اصلی: فقط چهار متن. کلیدِ غایب = متنِ پیش‌فرض، رشته‌ی خالیِ صریح خالی می‌ماند.
const homeBanner = (defaults) => (data) => ({
  title: string(data.title ?? defaults.title, 200),
  highlight: string(data.highlight ?? defaults.highlight, 200),
  description: string(data.description ?? defaults.description, 600),
  cta: string(data.cta ?? defaults.cta, 120),
});

/** عددِ صحیح داخلِ بازه؛ غیرعددی یا غایب → پیش‌فرضِ همان بازه. */
const clampInt = (value, spec) => {
  const number = Math.round(Number(value));
  if (value === null || value === "" || !Number.isFinite(number)) return spec.default;
  return Math.min(spec.max, Math.max(spec.min, number));
};

/**
 * «آیکن و لوگو»: یک تصویر از ورزش/برند/سری/دسته، با اندازه، زمینه (همان لایه‌ی رنگِ
 * بلوکِ تصویر)، گردی و فاصله‌ی داخلی، متنِ غنیِ اختیاری و پیوندِ اختیاری.
 * height = null یعنی «نسبتِ تصویر حفظ شود» (پیش‌فرض). زمینه‌ی غایب = زمینه‌ی پیش‌فرض؛
 * شدتِ ۰ِ صریح یعنی بی‌زمینه.
 */
function iconLogo(data, errors, field) {
  const source = parseImageSource(data.source);
  const result = {
    source: source ? `${source.type}:${source.id}` : null,
    url: url(data.url, errors, `${field}.url`, { media: true }),
    alt: string(data.alt, 300),
    imageLabel: string(data.imageLabel, 200),
    width: clampInt(data.width, ICON_LOGO_SIZE),
    height: data.height == null || data.height === "" ? null : clampInt(data.height, ICON_LOGO_SIZE),
    radius: clampInt(data.radius, ICON_LOGO_RADIUS),
    padding: clampInt(data.padding, ICON_LOGO_PADDING),
    text: string(data.text, 5000),
    ...rich(data.html),
    href: url(data.href, errors, `${field}.href`),
    shade: data.shade === undefined ? ICON_LOGO_BACKGROUND.shade : clampImageShade(data.shade),
    shadeColor: normalizeHexColor(data.shadeColor) || ICON_LOGO_BACKGROUND.shadeColor,
    shadeColor2: normalizeHexColor(data.shadeColor2) || ICON_LOGO_BACKGROUND.shadeColor2,
  };
  if (data.shadeMode === "gradient") result.shadeMode = "gradient";
  if (IMAGE_SHADE_DIRECTIONS.includes(data.shadeDirection) && data.shadeDirection !== IMAGE_SHADE_DEFAULTS.direction) result.shadeDirection = data.shadeDirection;
  return result;
}

const entitySlider = (key) => (data, errors, field) => ({
  title: string(data.title, 300),
  [key]: idList(data[key], errors, `${field}.${key}`),
});

const validators = {
  // look: "text" — تیترِ واقعی (برای ساختارِ صفحه) با ظاهرِ پاراگراف. پیش‌فرض ذخیره نمی‌شود.
  heading: (data) => ({ text: string(data.text, 500), ...rich(data.html), level: ["h2", "h3", "h4"].includes(data.level) ? data.level : "h2", ...(data.look === "text" ? { look: "text" } : null) }),
  paragraph: (data) => ({ text: string(data.text, 50000), ...rich(data.html) }),
  // فقط سه متن؛ بقیه‌ی ظاهر از HomeSectionHeading می‌آید و قابلِ تنظیم نیست.
  tenadorTitle: (data) => ({ highlight: string(data.highlight, 200), title: string(data.title, 300), subtitle: string(data.subtitle, 500) }),
  // هدر: فقط تیتر و تصویر. بقیه‌ی ظاهر از SportHero می‌آید و تنظیم‌پذیر نیست،
  // پس width/height ای که کادرِ تصویر می‌فرستد هم ذخیره نمی‌شود (<img> ساده است).
  header: (data, errors, field) => ({ title: string(data.title, 300), url: url(data.url, errors, `${field}.url`, { media: true }) }),
  image: imageBlock,
  // مکث و ارتفاع؛ فرزندان در sanitizeBlock بازگشتی پاک می‌شوند. هر دو همیشه
  // ذخیره می‌شوند چون «اندازه‌ی ثابت» ویژگیِ تعریفیِ این بلوک است، نه یک افزونه.
  imageSlider: (data) => ({
    delay: clampStep(data.delay, IMAGE_SLIDER_DELAY),
    height: clampStep(data.height, IMAGE_SLIDER_HEIGHT),
  }),
  video: (data, errors, field) => ({ url: url(data.url, errors, `${field}.url`, { media: true }), title: string(data.title, 300) }),
  quote: (data) => ({ text: string(data.text, 5000), ...rich(data.html), author: string(data.author, 300) }),
  divider: () => ({}),
  // گزینه‌های تازه همه اختیاری‌اند و مقدارِ پیش‌فرض *ذخیره نمی‌شود*، پس دکمه‌های
  // موجود دقیقاً همان داده‌ی قبلی را نگه می‌دارند.
  button: (data, errors, field) => {
    const result = { label: string(data.label, 160), href: url(data.href, errors, `${field}.href`), style: ["primary", "outline", "secondary"].includes(data.style) ? data.style : "primary" };
    if (BUTTON_ALIGNS.includes(data.align) && data.align !== "right") result.align = data.align;
    if (BUTTON_ALIGNS.includes(data.textAlign) && data.textAlign !== "center") result.textAlign = data.textAlign;
    if (BUTTON_SIZES.includes(data.size) && data.size !== "md") result.size = data.size;
    const fontSize = normalizeFontSizePx(data.fontSize);
    if (fontSize) result.fontSize = fontSize;
    if (data.fullWidth === true) result.fullWidth = true;
    if (BUTTON_ICONS.includes(data.icon) && data.icon !== "none") result.icon = data.icon;
    return result;
  },
  callout: (data) => ({ title: string(data.title, 300), text: string(data.text, 10000), ...rich(data.html), tone: ["info", "success", "warning", "danger"].includes(data.tone) ? data.tone : "info" }),
  table: (data, errors, field) => {
    const headers = (Array.isArray(data.headers) ? data.headers : []).slice(0, 30).map((item) => string(item, 500));
    const rows = (Array.isArray(data.rows) ? data.rows : []).slice(0, 100).map((row) => (Array.isArray(row) ? row : []).slice(0, headers.length || 30).map((item) => string(item, 2000)));
    if ((data.headers || []).length > 30) errors[`${field}.headers`] = "Table cannot exceed 30 columns";
    if ((data.rows || []).length > 100) errors[`${field}.rows`] = "Table cannot exceed 100 rows";
    return { headers, rows };
  },
  faq: (data, errors, field) => {
    const items = Array.isArray(data.items) ? data.items : [];
    if (items.length > 50) errors[`${field}.items`] = "FAQ cannot exceed 50 items";
    // answerAlign فقط وقتی ذخیره می‌شود که تنظیم شده باشد؛ پاسخِ قدیمی همان شکل را دارد.
    return { items: items.slice(0, 50).map((item) => ({ question: string(item?.question, 500), answer: string(item?.answer, 5000), ...rich(item?.answerHtml, "answerHtml"), ...(FAQ_ANSWER_ALIGNS.includes(item?.answerAlign) ? { answerAlign: item.answerAlign } : {}) })) };
  },
  // یا محصولِ نو یا آگهیِ دست‌دوم — یکی. کارتِ قدیمی فقط product دارد و همان می‌ماند.
  iconLogo,
  productCard: (data, errors, field) => {
    const product = id(data.product, errors, `${field}.product`);
    return { product, usedProduct: product ? null : id(data.usedProduct, errors, `${field}.usedProduct`) };
  },
  // همان اسلایدرِ «پرفروش‌ترین‌ها»ی صفحه‌ی اصلی. اسلایدرِ قدیمی فقط title/products
  // دارد: کلیدِ غایب = پیش‌فرض، رشته‌ی خالیِ صریح خالی می‌ماند (دکمه‌ی بی‌متن یا
  // بی‌نشانی اصلاً رندر نمی‌شود).
  productSlider: (data, errors, field) => ({
    products: idList(data.products, errors, `${field}.products`),
    usedProducts: idList(data.usedProducts, errors, `${field}.usedProducts`),
    title: string(data.title ?? PRODUCT_SLIDER_TEXT.title, 300),
    subtitle: string(data.subtitle ?? PRODUCT_SLIDER_TEXT.subtitle, 500),
    cta: string(data.cta ?? PRODUCT_SLIDER_TEXT.cta, 120),
    ctaHref: data.ctaHref === undefined ? PRODUCT_SLIDER_TEXT.ctaHref : url(data.ctaHref, errors, `${field}.ctaHref`),
  }),
  // usedProducts غایب = خودکار (آخرین آگهی‌های دسته)؛ آرایه = فهرست و ترتیبی که ادمین چیده.
  usedProductSlider: (data, errors, field) => ({
    category: id(data.category, errors, `${field}.category`),
    ...(Array.isArray(data.usedProducts) ? { usedProducts: idList(data.usedProducts, errors, `${field}.usedProducts`) } : {}),
    title: string(data.title ?? USED_PRODUCT_SLIDER_TEXT.title, 300),
    subtitle: string(data.subtitle ?? USED_PRODUCT_SLIDER_TEXT.subtitle, 500),
    cta: string(data.cta ?? USED_PRODUCT_SLIDER_TEXT.cta, 120),
  }),
  // نوارِ برندهای صفحه‌ی اصلی. brands غایب = همه‌ی برندها (برندِ تازه هم خودکار
  // می‌آید)؛ آرایه = همان برندها — یعنی ادمین دست‌کم یکی را برداشته است.
  brandBar: (data, errors, field) => (Array.isArray(data.brands) ? { brands: idList(data.brands, errors, `${field}.brands`, 500) } : {}),
  // همان سه متنِ «تیتر تنادور» (نارنجی، ادامه، زیرعنوان) + ورزش و سری‌های انتخابی.
  // اینکه هر سری واقعاً در این ورزش محصول داشته باشد را رندر می‌سنجد، نه ذخیره:
  // محصولات بعداً عوض می‌شوند و ذخیره نباید به آن وابسته باشد.
  sportSeriesSlider: (data, errors, field) => ({
    sport: id(data.sport, errors, `${field}.sport`),
    series: idList(data.series, errors, `${field}.series`),
    highlight: string(data.highlight, 200),
    title: string(data.title, 300),
    subtitle: string(data.subtitle, 500),
  }),
  comparisonBanner: homeBanner(COMPARISON_BANNER_TEXT),
  matchBanner: homeBanner(MATCH_BANNER_TEXT),
  // فقط شناسه‌ها؛ اینکه نظر هنوز تأییدشده باشد را رندر می‌سنجد (ممکن است بعداً رد شود).
  // بلوکی که پیش از عنوان‌دار شدن ذخیره شده کلیدهای عنوان را ندارد: عنوانِ پیش‌فرض
  // می‌گیرد، نه خالی. رشته‌ی خالیِ صریح (ادمین پاکش کرده) خالی می‌ماند.
  reviewSlider: (data, errors, field) => ({
    reviews: idList(data.reviews, errors, `${field}.reviews`),
    highlight: string(data.highlight ?? REVIEW_SLIDER_HEADING.highlight, 200),
    title: string(data.title ?? REVIEW_SLIDER_HEADING.title, 300),
    subtitle: string(data.subtitle ?? REVIEW_SLIDER_HEADING.subtitle, 500),
  }),
  relatedArticles: entitySlider("articles"),
  newsletterCta: (data) => ({ title: string(data.title, 300), description: string(data.description, 2000), ...rich(data.descriptionHtml, "descriptionHtml"), buttonLabel: string(data.buttonLabel, 160) }),
  customHtml: (data) => ({ html: typeof data.html === "string" ? data.html.slice(0, 250000) : "" }),
};

export function sanitizeArticleBlockData(type, value, errors, field) {
  const data = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  return validators[type](data, errors, field);
}

