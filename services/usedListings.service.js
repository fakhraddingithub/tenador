/**
 * services/usedListings.service.js
 *
 * آگهی‌های دست‌دومِ (جمعه‌بازار) قابلِ خریدِ یک محصول، به شکلی که UsedProductCard و
 * پیش‌نمایشِ سریعش می‌خواهند. عمداً کش نمی‌شود: وضعیتِ آگهی با هر سفارش عوض می‌شود و
 * هیچ تگی را باطل نمی‌کند؛ کوئری روی ایندکسِ baseProduct است.
 */
import "base/models/registerModels";
import mongoose from "mongoose";
import connectToDB from "base/configs/db";
import UsedProduct from "base/models/UsedProduct";
import HealthCard from "base/models/HealthCard";
import Category from "base/models/Category";
import Product from "base/models/Product";
import { eurToToman } from "@/lib/currency";
import { CARD_BRAND_FIELDS } from "@/lib/publicProductFields";
import { USED_SLIDER_COUNT } from "@/lib/articleBlockTypes";
import { matchesSearch } from "@/lib/search";
import { isSharedCategory } from "base/utils/categorySportVisibility";
import { applyProductSportVisibility } from "base/services/categorySportVisibility.service";

const AVAILABLE = { status: "available", order: null };
const NEWEST = { createdAt: -1, _id: -1 };

export async function getAvailableUsedListings(productId, rate) {
  await connectToDB();
  return listingCards({ ...AVAILABLE, baseProduct: productId }, rate);
}

/** کارت‌های آگهی‌هایی که همه از یک دسته‌اند، تازه‌ترین اول. limit = 0 یعنی همه. */
async function listingCards(filter, rate, limit = 0) {
  const listings = await UsedProduct.find(filter)
    .select("name slug status price images overallScore tested description healthScores customFields baseProduct")
    .populate({ path: "baseProduct", select: "name slug mainImage shortDescription brand category", populate: { path: "brand", select: CARD_BRAND_FIELDS } })
    .sort(NEWEST)
    .limit(limit)
    .lean();
  if (!listings.length) return [];

  // همه‌ی آگهی‌ها یک دسته دارند، پس یک کارتِ سلامت برای برچسب و ترتیبِ امتیازها کافی است
  const card = await HealthCard.findOne({ category: listings[0].baseProduct?.category }).select("fields").lean();
  const fields = card?.fields || [];
  const position = (key) => { const i = fields.findIndex((f) => f.key === key); return i < 0 ? Infinity : i; };

  return JSON.parse(JSON.stringify(listings.map((item) => ({
    ...item,
    isUsed: true, // نشانِ «دست دوم» روی کارت، چون کنارِ کالای نو می‌آید
    price: eurToToman(item.price, rate),
    description: item.description?.trim() ? item.description : item.baseProduct?.shortDescription || "",
    healthScores: (item.healthScores || [])
      .map((score) => ({ ...score, label: fields[position(score.key)]?.label || score.key }))
      .sort((a, b) => (position(a.key) < position(b.key) ? -1 : position(a.key) > position(b.key) ? 1 : 0)),
  }))));
}

// ——— بلوکِ «اسلایدر محصولات دست دوم» ————————————————————————————————————————

/**
 * دسته و فیلترِ آگهی‌های قابلِ خریدش، با همان قاعده‌ی صفحه‌ی
 * /second-hand/[ورزش]/[دسته]، تا اسلایدر چیزی نشان ندهد که آن صفحه ندارد.
 * دسته‌ی مشترک در صفحه‌ی همه‌ی ورزش‌هایش یک فهرست دارد؛ ورزشِ صاحبش ملاک است.
 */
async function usedCategoryScope(categoryId) {
  if (!mongoose.isValidObjectId(categoryId)) return null;
  await connectToDB();
  const category = await Category.findById(categoryId).select("slug sport additionalSports").populate("sport", "slug").lean();
  if (!category?.slug || !category.sport?.slug) return null;
  const productIds = await Product.find(await applyProductSportVisibility(
    { category: category._id },
    { sportId: category.sport._id, categoryId: category._id, category },
  )).distinct("_id");
  return { category, filter: { ...AVAILABLE, baseProduct: { $in: productIds } } };
}

/** دسته‌هایی که دست‌کم یک آگهیِ قابلِ خرید دارند، پرآگهی‌ترین اول (انتخابگرِ ادمین). */
export async function getUsedCategoryOptions() {
  await connectToDB();
  const listings = await UsedProduct.find(AVAILABLE).select("baseProduct").populate({
    path: "baseProduct",
    select: "category sport",
    populate: { path: "category", select: "title name slug icon image sport additionalSports", populate: { path: "sport", select: "title name slug" } },
  }).lean();

  const options = new Map();
  for (const { baseProduct } of listings) {
    const category = baseProduct?.category;
    if (!category?.slug || !category.sport?.slug) continue;
    // محصولی که ورزشش با ورزشِ دسته نمی‌خواند در صفحه‌ی آن دسته نیست (usedCategoryScope)
    if (!isSharedCategory(category) && String(baseProduct.sport) !== String(category.sport._id)) continue;
    const key = String(category._id);
    const option = options.get(key) || { ...category, count: 0 };
    option.count += 1;
    options.set(key, option);
  }
  return [...options.values()].sort((a, b) => b.count - a.count);
}

/** آگهی‌های قابلِ خریدِ یک دسته برای انتخابگرِ ادمین، تازه‌ترین اول. */
export async function searchCategoryUsedListings(categoryId, { q = "", limit = USED_SLIDER_COUNT } = {}) {
  const scope = await usedCategoryScope(categoryId);
  if (!scope) return [];
  const listings = await UsedProduct.find(scope.filter).select("name images status order createdAt baseProduct").populate("baseProduct", "mainImage").sort(NEWEST).lean();
  return listings.filter((item) => matchesSearch(q, item.name)).slice(0, limit);
}

/**
 * داده‌ی رندرِ بلوک: نشانیِ صفحه‌ی دست‌دومِ دسته و کارت‌ها. بدونِ usedProducts آخرین
 * آگهی‌های دسته، وگرنه همان فهرست به ترتیبِ ادمین. فروخته‌شده‌ها کنار می‌روند.
 */
export async function getUsedSliderBlock({ category: categoryId, usedProducts } = {}, rate) {
  const scope = await usedCategoryScope(categoryId);
  if (!scope) return null;
  const wanted = Array.isArray(usedProducts) ? usedProducts.map(String).filter((id) => mongoose.isValidObjectId(id)) : null;
  let products = await listingCards(wanted ? { ...scope.filter, _id: { $in: wanted } } : scope.filter, rate, wanted ? 0 : USED_SLIDER_COUNT);
  if (wanted) products = products.sort((a, b) => wanted.indexOf(a._id) - wanted.indexOf(b._id));
  if (!products.length) return null;
  return { href: `/second-hand/${scope.category.sport.slug}/${scope.category.slug}`, products };
}
