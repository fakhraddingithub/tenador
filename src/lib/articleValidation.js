import mongoose from "mongoose";
import { isValidArticleSlug, normalizeArticleSlug } from "base/utils/articleSlug";
import { hasLegacyBlocks, upgradeLegacyBlocks } from "@/lib/legacyArticleBlocks";
import { ARTICLE_BLOCK_TYPE_SET, IMAGE_BLOCK_TYPE, IMAGE_SLIDER_BLOCK_TYPE, IMAGE_SLIDER_CHILD_TYPES, MAX_MERGED_CHILDREN, MERGED_BLOCK_TYPE, normalizeHeaderPosition, sanitizeMergedGrid } from "@/lib/articleBlockTypes";
import { safeArticleUrl, sanitizeArticleBlockData, sanitizeArticleBlockStyle } from "@/lib/articleBlockValidation";
import { sanitizeArticleBlockLayout } from "@/lib/articleBlockLayout";

export const ARTICLE_STATUSES = ["draft", "review", "scheduled", "published", "archived"];
export const ARTICLE_CATEGORY_STATUSES = ["draft", "active", "archived"];
export const ARTICLE_TAG_STATUSES = ["active", "archived"];

const MAX_BLOCKS = 500;
const MAX_BLOCK_BYTES = 2 * 1024 * 1024;

function text(value, maxLength) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function optionalObjectId(value, field, errors, { required = false } = {}) {
  if (value == null || value === "") {
    if (required) errors[field] = `${field} is required`;
    return null;
  }
  if (!mongoose.isValidObjectId(value)) {
    errors[field] = `${field} is invalid`;
    return null;
  }
  return String(value);
}

function sanitizeSeo(value) {
  const seo = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  return {
    title: text(seo.title, 70),
    description: text(seo.description, 320),
    keywords: Array.isArray(seo.keywords)
      ? [...new Set(seo.keywords.map((item) => text(item, 80)).filter(Boolean))].slice(0, 30)
      : [],
    canonicalUrl: safeArticleUrl(seo.canonicalUrl),
    noIndex: seo.noIndex === true,
    ogTitle: text(seo.ogTitle, 95),
    ogDescription: text(seo.ogDescription, 320),
    ogImage: safeArticleUrl(seo.ogImage, { media: true }),
    // فیلدهای پنل سئو: فرم مقاله آن‌ها را نشان نمی‌دهد ولی با spread برمی‌گرداند؛
    // اگر اینجا نباشند، هر ذخیره‌ی فرم مقاله آن‌ها را پاک می‌کرد.
    h1: text(seo.h1, 200),
    h1Hidden: seo.h1Hidden === true,
    focusKeyword: text(seo.focusKeyword, 100),
  };
}

function sanitizeCover(value) {
  const cover = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  return {
    url: safeArticleUrl(cover.url, { media: true }),
    alt: text(cover.alt, 300),
    width: Number.isInteger(cover.width) && cover.width > 0 ? cover.width : null,
    height: Number.isInteger(cover.height) && cover.height > 0 ? cover.height : null,
    publicId: text(cover.publicId, 500),
    provider: text(cover.provider, 80),
  };
}

// عمقِ تودرتویی سقف ندارد (ادغام، روی تصویر، اسلاید — در هر ترکیبی). ساختارِ خراب
// (حلقه، یا عمقی که پشته را تمام کند) در sanitizeArticleBlocks گرفته می‌شود.
function sanitizeBlock(block, errors, path, ids) {
  const item = block && typeof block === "object" && !Array.isArray(block) ? block : {};
  const id = text(item.id, 120);
  const type = text(item.type, 80);
  if (!id) errors[`${path}.id`] = "block id is required";
  if (id && ids.has(id)) errors[`${path}.id`] = "block id must be unique";
  ids.add(id);
  if (!type) errors[`${path}.type`] = "block type is required";
  if (type && !ARTICLE_BLOCK_TYPE_SET.has(type)) errors[`${path}.type`] = "block type is not supported";
  const nest = (children) => children.slice(0, MAX_MERGED_CHILDREN).map((child, index) => sanitizeBlock(child, errors, `${path}.data.blocks.${index}`, ids));

  let data = {};
  if (type === MERGED_BLOCK_TYPE) {
    // فرزندان با همین تابع پاک‌سازی می‌شوند — هیچ مسیرِ فرعی‌ای برای دور زدنِ
    // اعتبارسنجیِ یک نوع بلوک از راهِ ادغام وجود ندارد.
    const children = Array.isArray(item.data?.blocks) ? item.data.blocks : [];
    if (children.length > MAX_MERGED_CHILDREN) errors[`${path}.data.blocks`] = `merged block cannot hold more than ${MAX_MERGED_CHILDREN} blocks`;
    data = { blocks: nest(children) };
    // grid فقط وقتی ذخیره می‌شود که تنظیم شده باشد؛ نبودنش یعنی چیدمانِ ردیفیِ پیش‌فرض.
    const grid = sanitizeMergedGrid(item.data?.grid);
    if (grid) data.grid = grid;
  } else if (ARTICLE_BLOCK_TYPE_SET.has(type)) {
    data = sanitizeArticleBlockData(type, item.data, errors, `${path}.data`);
    if (type === IMAGE_SLIDER_BLOCK_TYPE) {
      // فقط بلوکِ تصویر. نوعِ دیگری که از هر راهی برسد، *اینجا* می‌افتد — نه در
      // ویرایشگر، که فقط بازخوردِ کاربر است.
      const children = (Array.isArray(item.data?.blocks) ? item.data.blocks : []).filter((child) => IMAGE_SLIDER_CHILD_TYPES.includes(child?.type));
      if (children.length > MAX_MERGED_CHILDREN) errors[`${path}.data.blocks`] = `image slider cannot hold more than ${MAX_MERGED_CHILDREN} images`;
      const nested = nest(children);
      if (nested.length) data.blocks = nested;
    }
    if (type === IMAGE_BLOCK_TYPE) {
      // بلوک‌های روی تصویر با *همین* تابع پاک‌سازی می‌شوند، پس هیچ نوعی از راهِ
      // تصویر از اعتبارسنجیِ خودش فرار نمی‌کند — در هر عمقی.
      const children = Array.isArray(item.data?.blocks) ? item.data.blocks : [];
      if (children.length > MAX_MERGED_CHILDREN) errors[`${path}.data.blocks`] = `image block cannot hold more than ${MAX_MERGED_CHILDREN} blocks`;
      const nested = nest(children);
      if (nested.length) data.blocks = nested;
    }
  }

  const sanitized = {
    id,
    type,
    data,
    version: Number.isInteger(item.version) && item.version > 0 ? item.version : 1,
  };
  // فقط وقتی کلید اضافه می‌شود که واقعاً استایلی تنظیم شده باشد؛ در غیر این
  // صورت بلوک دقیقاً همان شکلِ قبلی را دارد.
  const style = sanitizeArticleBlockStyle(item.style);
  if (style) sanitized.style = style;
  const layout = sanitizeArticleBlockLayout(item.layout);
  if (layout) sanitized.layout = layout;
  return sanitized;
}

export function sanitizeArticleBlocks(value, errors) {
  if (!Array.isArray(value)) {
    errors.blocks = "blocks must be an array";
    return [];
  }
  if (value.length > MAX_BLOCKS) errors.blocks = `blocks cannot exceed ${MAX_BLOCKS} items`;

  // شناسه‌ها در کلِ درخت یکتا هستند (فرزندانِ بلوکِ ادغام‌شده هم)، چون در
  // ویرایشگر شناسه‌ی DOM و در رندر کلید و لنگرِ تیترها از همین ساخته می‌شوند.
  const ids = new Set();
  // هدر همیشه اولین بلوک است و فقط یکی: صفحه آن را بالای بردکرامب و بیرونِ ستونِ
  // محتوا رندر می‌کند، پس جایش در آرایه باید همان باشد که رندر می‌شود. قاعده
  // اینجاست نه در ویرایشگر، تا از هیچ مسیری (کشیدن، پیش‌نمایش، API) دور نخورد.
  // بلوک‌های حذف‌شده پیش از هر چیز به جانشینشان تبدیل می‌شوند (گالری → تصویر، …)؛
  // بی‌جانشین‌ها می‌افتند — legacyArticleBlocks.js. وگرنه هر سندی که هنوز یکی از
  // آن‌ها را دارد با «block type is not supported» دیگر ذخیره نمی‌شد.
  let blocks;
  try {
    const current = hasLegacyBlocks(value) ? upgradeLegacyBlocks(value) : value;
    blocks = normalizeHeaderPosition(current.slice(0, MAX_BLOCKS)).map((block, index) => sanitizeBlock(block, errors, `blocks.${index}`, ids));
  } catch (error) {
    // بلوکی که خودش را در خود دارد (حلقه) یا عمقی که پشته‌ی جاوااسکریپت را تمام
    // کند (هزاران سطح) — هیچ‌کدام از ویرایشگر نمی‌آید. ۴۰۰ و هیچ نوشتنی: نه ۵۰۰،
    // نه ذخیره‌ی نیمه‌کاره. عمقِ واقعی (ده‌ها سطح) هرگز به اینجا نمی‌رسد.
    if (!(error instanceof RangeError)) throw error;
    errors.blocks = "blocks structure is malformed (circular or unbounded nesting)";
    return [];
  }

  try {
    if (Buffer.byteLength(JSON.stringify(blocks), "utf8") > MAX_BLOCK_BYTES) {
      errors.blocks = "blocks payload is too large";
    }
  } catch {
    errors.blocks = "blocks must contain JSON-compatible data";
  }
  return blocks;
}

export function validateArticleInput(input, { partial = false } = {}) {
  const body = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const errors = {};
  const value = {};

  if (!partial || "title" in body) {
    value.title = text(body.title, 300);
    if (!value.title) errors.title = "title is required";
  }
  if (!partial || "slug" in body) {
    value.slug = normalizeArticleSlug(body.slug || body.title);
    if (!isValidArticleSlug(value.slug)) errors.slug = "slug is invalid";
  }
  if (!partial || "category" in body) {
    value.category = optionalObjectId(body.category, "category", errors, { required: true });
  }
  if (!partial || "author" in body) {
    value.author = optionalObjectId(body.author, "author", errors, { required: true });
  }
  if (!partial || "excerpt" in body) value.excerpt = text(body.excerpt, 1000);
  if (!partial || "cover" in body) value.cover = sanitizeCover(body.cover);
  if (!partial || "blocks" in body) value.blocks = sanitizeArticleBlocks(body.blocks ?? [], errors);
  if (!partial || "seo" in body) value.seo = sanitizeSeo(body.seo);
  if (!partial || "status" in body) {
    value.status = body.status || "draft";
    if (!ARTICLE_STATUSES.includes(value.status)) errors.status = "status is invalid";
  }
  if (!partial || "publishedAt" in body) {
    value.publishedAt = body.publishedAt ? new Date(body.publishedAt) : null;
    if (value.publishedAt && Number.isNaN(value.publishedAt.getTime())) {
      errors.publishedAt = "publishedAt is invalid";
    }
  }
  if (!partial || "tags" in body) {
    if (!Array.isArray(body.tags)) {
      errors.tags = "tags must be an array";
      value.tags = [];
    } else {
      value.tags = [...new Set(body.tags.map(String))];
      if (value.tags.length > 50) errors.tags = "tags cannot exceed 50 items";
      if (value.tags.some((id) => !mongoose.isValidObjectId(id))) errors.tags = "tags contains an invalid id";
    }
  }
  if (!partial || "featured" in body) value.featured = body.featured === true;
  if (!partial || "pinned" in body) value.pinned = body.pinned === true;

  return { ok: Object.keys(errors).length === 0, errors, value };
}

export function validateArticleCategoryInput(input, { partial = false } = {}) {
  const body = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const errors = {};
  const value = {};
  if (!partial || "name" in body) {
    value.name = text(body.name, 160);
    if (!value.name) errors.name = "name is required";
  }
  if (!partial || "slug" in body) {
    value.slug = normalizeArticleSlug(body.slug || body.name);
    if (!isValidArticleSlug(value.slug)) errors.slug = "slug is invalid";
  }
  if (!partial || "description" in body) value.description = text(body.description, 3000);
  if (!partial || "seo" in body) value.seo = sanitizeSeo(body.seo);
  if (!partial || "cover" in body) value.cover = sanitizeCover(body.cover);
  if (!partial || "status" in body) {
    value.status = body.status || "draft";
    if (!ARTICLE_CATEGORY_STATUSES.includes(value.status)) errors.status = "status is invalid";
  }
  if (!partial || "order" in body) value.order = Number.isFinite(Number(body.order)) ? Number(body.order) : 0;
  if (!partial || "parent" in body) value.parent = optionalObjectId(body.parent, "parent", errors);
  return { ok: Object.keys(errors).length === 0, errors, value };
}

export function validateArticleTagInput(input, { partial = false } = {}) {
  const body = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const errors = {};
  const value = {};
  if (!partial || "name" in body) {
    value.name = text(body.name, 120);
    if (!value.name) errors.name = "name is required";
  }
  if (!partial || "slug" in body) {
    value.slug = normalizeArticleSlug(body.slug || body.name);
    if (!isValidArticleSlug(value.slug)) errors.slug = "slug is invalid";
  }
  if (!partial || "description" in body) value.description = text(body.description, 1000);
  if (!partial || "status" in body) {
    value.status = body.status || "active";
    if (!ARTICLE_TAG_STATUSES.includes(value.status)) errors.status = "status is invalid";
  }
  return { ok: Object.keys(errors).length === 0, errors, value };
}

export function articleListQuery(searchParams) {
  const page = Math.max(1, Number.parseInt(searchParams.get("page") || "1", 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(searchParams.get("limit") || "20", 10) || 20));
  const status = searchParams.get("status");
  const category = searchParams.get("category");
  const query = text(searchParams.get("q"), 200);
  const filter = { deletedAt: null };
  if (ARTICLE_STATUSES.includes(status)) filter.status = status;
  if (mongoose.isValidObjectId(category)) filter.category = category;
  if (query) filter.$text = { $search: query };
  return { page, limit, filter };
}

