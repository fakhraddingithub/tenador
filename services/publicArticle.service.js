import mongoose from "mongoose";
import { flattenArticleBlocks } from "@/lib/articleBlockTypes";
import { unstable_cache } from "next/cache";
import connectToDB from "base/configs/db";
import "base/models/registerModels";
import Article from "base/models/Article";
import ArticleCategory from "base/models/ArticleCategory";
import ArticleRedirect from "base/models/ArticleRedirect";
import Product from "base/models/Product";
import Brand from "base/models/Brand";
import Sport from "base/models/Sport";
import UsedProduct from "base/models/UsedProduct";
import SiteSetting from "base/models/SiteSetting";
import { buildArticlePath, normalizeArticleSlug } from "base/utils/articleSlug";
import { getCachedRate } from "@/lib/Exchangerate";
import { eurToToman } from "@/lib/currency";
import { attachListingPrices } from "base/services/priceEngine";
import { getReviewCardsByIds } from "base/services/comment.service";
import { getTickerBrands } from "base/services/brandTicker.service";
import { hasLegacyBlocks, upgradeLegacyBlocks } from "@/lib/legacyArticleBlocks";
import { CARD_BRAND_FIELDS, CARD_CATEGORY_FIELDS } from "@/lib/publicProductFields";
import { getSportSeriesBlock } from "base/services/series.service";
import { getUsedSliderBlock } from "base/services/usedListings.service";
import { isReservedArticleRoot, publicArticleFilter } from "base/utils/articleRoutes";


const ids = (value) => [...new Set((Array.isArray(value) ? value : value ? [value] : [])
  .map(String).filter((id) => mongoose.isValidObjectId(id)))];
const serialise = (value) => JSON.parse(JSON.stringify(value));
async function rootSlugIsOccupied(slug) {
  if (isReservedArticleRoot(slug)) return true;
  const [sport, brand] = await Promise.all([Sport.exists({ slug }), Brand.exists({ slug })]);
  return Boolean(sport || brand);
}

function collectBlockReferences(blocks = []) {
  const refs = { products: [], articles: [], usedProducts: [], reviews: [] };
  for (const block of blocks) {
    const data = block?.data || {};
    if (block.type === "productCard") {
      refs.products.push(...ids(data.product));
      refs.usedProducts.push(...ids(data.usedProduct));
    }
    if (block.type === "productSlider") {
      refs.products.push(...ids(data.products));
      refs.usedProducts.push(...ids(data.usedProducts));
    }
    if (block.type === "relatedArticles") refs.articles.push(...ids(data.articles));
    if (block.type === "reviewSlider") refs.reviews.push(...ids(data.reviews));
  }
  for (const key of Object.keys(refs)) refs[key] = [...new Set(refs[key])];
  return refs;
}

export async function resolveArticleEntities(article) {
  // فرزندانِ بلوکِ ادغام‌شده هم محصول/برند/… ارجاع می‌دهند؛ بدونِ این در رندر خالی می‌ماندند.
  // محتوای پیش از حذفِ گالری/محصولاتِ دست‌دوم/اسلایدرِ برند همان‌طور رندر می‌شود که
  // جانشینش (ArticleBlockRenderer هم همین را می‌کند) — پس ارجاع‌هایش هم از جانشین.
  const source = hasLegacyBlocks(article.blocks) ? upgradeLegacyBlocks(article.blocks) : article.blocks;
  const allBlocks = flattenArticleBlocks(source);
  const refs = collectBlockReferences(allBlocks);
  // نوارِ برندها همان داده‌ی نوارِ صفحه‌ی اصلی را می‌خواند (کش‌شده، با ترتیبِ برندها).
  const needsTickerBrands = allBlocks.some((block) => block.type === "brandBar");
  // «اسلایدر سری‌های ورزش»: داده‌ی هر بلوک همان شکلِ اسلایدرِ صفحه‌ی ورزش است
  // (تصویرِ مخصوصِ همین ورزش، برند، رنگ‌ها) و فقط سری‌هایی که هنوز در این ورزش
  // محصول دارند — به ترتیبِ انتخابِ ادمین.
  const sportSeriesBlocks = allBlocks.filter((block) => block.type === "sportSeriesSlider");

  // «اسلایدر محصولات دست دوم»: آگهی‌های قابلِ خریدِ دسته‌ی هر بلوک و نشانیِ صفحه‌اش.
  const usedSliderBlocks = allBlocks.filter((block) => block.type === "usedProductSlider");

  const [rate, products, articles, usedProducts, sportSeries, reviews, tickerBrands] = await Promise.all([
    refs.products.length || refs.usedProducts.length || usedSliderBlocks.length ? getCachedRate() : Promise.resolve(1),
    refs.products.length ? Product.find({ _id: { $in: refs.products }, isActive: true }).populate("brand", CARD_BRAND_FIELDS).populate("category", CARD_CATEGORY_FIELDS).populate("variants").lean() : [],
    refs.articles.length ? Article.find({ _id: { $in: refs.articles }, ...publicArticleFilter() }).select("title slug excerpt cover category publishedAt readingTime").populate("category", "name slug status").lean() : [],
    refs.usedProducts.length ? UsedProduct.find({ _id: { $in: refs.usedProducts }, status: { $ne: "sold" } }).populate({ path: "baseProduct", select: "mainImage brand", populate: { path: "brand", select: "title icon" } }).lean() : [],
    Promise.all(sportSeriesBlocks.map(async (block) => [String(block.id), await getSportSeriesBlock(block.data?.sport, block.data?.series)])),
    getReviewCardsByIds(refs.reviews),
    needsTickerBrands ? getTickerBrands() : [],
  ]);

  const usedSliders = await Promise.all(usedSliderBlocks.map(async (block) => [String(block.id), await getUsedSliderBlock(block.data, rate)]));
  const pricedProducts = products.length ? await attachListingPrices(products, rate) : [];

  const maps = {};
  // قیمتِ کالای دست‌دوم به یورو ذخیره می‌شود؛ مثلِ صفحه‌ی دست‌دوم همین‌جا به تومان می‌رود.
  const pricedUsedProducts = usedProducts.map((item) => ({ ...item, price: eurToToman(item.price, rate) }));
  for (const [key, list] of Object.entries({ products: pricedProducts, articles, usedProducts: pricedUsedProducts })) {
    maps[key] = Object.fromEntries(list.map((item) => [String(item._id), item]));
  }
  maps.reviews = Object.fromEntries(reviews.map((review) => [review.id, review]));
  return serialise({ rate, maps, tickerBrands, sportSeries: Object.fromEntries(sportSeries.filter(([, value]) => value)), usedSliders: Object.fromEntries(usedSliders.filter(([, value]) => value)) });
}

async function getCategoryInternal(slug) {
  await connectToDB();
  const normalizedSlug = normalizeArticleSlug(slug);
  if (await rootSlugIsOccupied(normalizedSlug)) return null;
  const category = await ArticleCategory.findOne({ slug: normalizedSlug, status: "active" }).lean();
  if (!category) return null;
  const articles = await Article.find({ category: category._id, ...publicArticleFilter() })
    .select("title slug excerpt cover author publishedAt updatedAt readingTime featured pinned tags")
    .populate("author", "name lastName avatar")
    .populate("tags", "name slug")
    .sort({ pinned: -1, featured: -1, publishedAt: -1 })
    .limit(48)
    .lean();
  return serialise({ category, articles });
}

async function getArticleInternal(categorySlug, articleSlug) {
  await connectToDB();
  const normalizedCategorySlug = normalizeArticleSlug(categorySlug);
  if (await rootSlugIsOccupied(normalizedCategorySlug)) return null;
  const category = await ArticleCategory.findOne({ slug: normalizedCategorySlug, status: "active" }).lean();
  if (category) {
    const article = await Article.findOne({ category: category._id, slug: normalizeArticleSlug(articleSlug), ...publicArticleFilter() })
      .populate("category", "name slug description seo cover")
      .populate("author", "name lastName avatar")
      .populate("tags", "name slug")
      .lean();
    if (article) {
      const tagIds = (article.tags || []).map((tag) => tag._id);
      const relatedFilter = { _id: { $ne: article._id }, ...publicArticleFilter(), $and: [{ $or: [{ category: category._id }, ...(tagIds.length ? [{ tags: { $in: tagIds } }] : [])] }] };
      const [entities, relatedArticles] = await Promise.all([
        resolveArticleEntities(article),
        Article.find(relatedFilter).select("title slug excerpt cover category publishedAt readingTime").populate("category", "name slug").sort({ pinned: -1, publishedAt: -1 }).limit(4).lean(),
      ]);
      return serialise({ kind: "article", article, relatedArticles, entities });
    }
  }

  const redirect = await ArticleRedirect.findOne({ fromCategorySlug: normalizedCategorySlug, fromArticleSlug: normalizeArticleSlug(articleSlug), active: true }).lean();
  if (!redirect) return null;
  const target = await Article.findOne({ _id: redirect.article, ...publicArticleFilter() }).select("slug category").populate("category", "slug status").lean();
  if (!target || target.category?.status !== "active") return null;
  return { kind: "redirect", statusCode: redirect.statusCode, location: buildArticlePath(target.category.slug, target.slug) };
}

const getCachedPublicArticleCategory = unstable_cache(getCategoryInternal, ["public-article-category"], { revalidate: 300, tags: ["articles"] });
const getCachedPublicArticle = unstable_cache(getArticleInternal, ["public-article"], { revalidate: 300, tags: ["articles", "products", "used-products", "categories", "brands", "sports", "series", "comments"] });

// Blocks a public page renders outside an article (brochures, the root brand mini article).
// Same lifetime and tags as an article, which embeds the same entities. Admin previews keep
// calling resolveArticleEntities directly, so they always show live data.
export const getCachedBlockEntities = unstable_cache(
  (blocks) => resolveArticleEntities({ blocks }),
  ["block-entities-v1"],
  { revalidate: 300, tags: ["articles", "products", "used-products", "categories", "brands", "sports", "series", "comments"] },
);

// Only cache known content. Caching null for arbitrary catch-all URLs lets bots
// create an unbounded number of unique ISR entries.
export async function getPublicArticleCategory(slug) {
  const normalizedSlug = normalizeArticleSlug(slug);
  if (!normalizedSlug || normalizedSlug.length > 160) return null;
  await connectToDB();
  if (await rootSlugIsOccupied(normalizedSlug)) return null;
  const exists = await ArticleCategory.exists({ slug: normalizedSlug, status: "active" });
  if (!exists) return null;
  return getCachedPublicArticleCategory(normalizedSlug);
}

export async function getPublicArticle(categorySlug, articleSlug) {
  const normalizedCategorySlug = normalizeArticleSlug(categorySlug);
  const normalizedArticleSlug = normalizeArticleSlug(articleSlug);
  if (
    !normalizedCategorySlug ||
    !normalizedArticleSlug ||
    normalizedCategorySlug.length > 160 ||
    normalizedArticleSlug.length > 160
  ) return null;
  await connectToDB();
  if (await rootSlugIsOccupied(normalizedCategorySlug)) return null;

  const category = await ArticleCategory.findOne({
    slug: normalizedCategorySlug,
    status: "active",
  }).select("_id").lean();
  const [articleExists, redirectExists] = await Promise.all([
    category
      ? Article.exists({
          category: category._id,
          slug: normalizedArticleSlug,
          ...publicArticleFilter(),
        })
      : Promise.resolve(null),
    ArticleRedirect.exists({
      fromCategorySlug: normalizedCategorySlug,
      fromArticleSlug: normalizedArticleSlug,
      active: true,
    }),
  ]);

  if (!articleExists && !redirectExists) return null;
  return getCachedPublicArticle(normalizedCategorySlug, normalizedArticleSlug);
}

export const getPublicArticleSitemap = unstable_cache(async () => {
  await connectToDB();
  const [categories, articles] = await Promise.all([
    ArticleCategory.find({ status: "active", "seo.noIndex": { $ne: true } }).select("slug updatedAt seo.canonicalUrl").lean(),
    Article.find({ ...publicArticleFilter(), "seo.noIndex": { $ne: true } }).select("slug category updatedAt publishedAt seo.canonicalUrl").populate("category", "slug status").lean(),
  ]);
  return serialise({ categories, articles: articles.filter((article) => article.category?.status === "active") });
}, ["public-article-sitemap-v2"], { revalidate: 3600, tags: ["articles"] });

export const getPublicArticleFeed = unstable_cache(async () => {
  await connectToDB();
  const [articles, sports, brands] = await Promise.all([
    Article.find({ ...publicArticleFilter(), "seo.noIndex": { $ne: true } }).select("title slug excerpt cover category publishedAt updatedAt author").populate("category", "name slug status").populate("author", "name lastName").sort({ publishedAt: -1 }).limit(50).lean(),
    Sport.find({}).select("slug").lean(),
    Brand.find({}).select("slug").lean(),
  ]);
  const occupied = new Set([...sports, ...brands].map((item) => item.slug).filter(Boolean));
  return serialise(articles.filter((article) => article.category?.status === "active" && !occupied.has(article.category.slug) && !isReservedArticleRoot(article.category.slug)));
}, ["public-article-feed"], { revalidate: 900, tags: ["articles"] });

export const getPublicArticleHub = unstable_cache(async () => {
  await connectToDB();
  const [categories, articles, sports, brands] = await Promise.all([
    ArticleCategory.find({ status: "active" }).select("name slug description cover order updatedAt").sort({ order: 1, name: 1 }).lean(),
    Article.find(publicArticleFilter()).select("title slug excerpt cover category publishedAt updatedAt readingTime featured pinned").populate("category", "name slug status").sort({ pinned: -1, featured: -1, publishedAt: -1 }).limit(24).lean(),
    Sport.find({}).select("slug").lean(),
    Brand.find({}).select("slug").lean(),
  ]);
  const occupied = new Set([...sports, ...brands].map((item) => item.slug).filter(Boolean));
  for (const category of categories) if (isReservedArticleRoot(category.slug)) occupied.add(category.slug);
  return serialise({
    categories: categories.filter((category) => !occupied.has(category.slug)),
    articles: articles.filter((article) => article.category?.status === "active" && !occupied.has(article.category.slug)),
  });
}, ["public-article-hub"], { revalidate: 300, tags: ["articles"] });

export const getHomeFeaturedArticles = unstable_cache(async () => {
  await connectToDB();
  const setting = await SiteSetting.findOne({ key: "home_featured_article_ids" })
    .select("value")
    .lean();
  const selectedIds = ids(setting?.value).slice(0, 8);
  if (selectedIds.length !== 8) return [];

  const articles = await Article.find({
    _id: { $in: selectedIds },
    "cover.url": { $nin: ["", null] },
    ...publicArticleFilter(),
  })
    .select("title slug cover category")
    .populate("category", "name slug status")
    .lean();
  const articleMap = new Map(articles.map((article) => [String(article._id), article]));
  const ordered = selectedIds
    .map((id) => articleMap.get(id))
    .filter((article) => article?.category?.status === "active");

  return ordered.length === 8 ? serialise(ordered) : [];
}, ["home-featured-articles"], { revalidate: 300, tags: ["articles", "home-featured-articles"] });

