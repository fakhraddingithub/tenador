import "base/models/registerModels";
import mongoose from "mongoose";
import { unstable_cache } from "next/cache";
import connectToDB from "base/configs/db";
import Product from "base/models/Product";
import { getCachedRate } from "@/lib/Exchangerate";
import { LISTING_CATEGORY_FIELDS } from "@/lib/publicProductFields";
import { LISTING_SORT } from "@/lib/outOfStock";
import { attachListingPrices } from "base/services/priceEngine";
import {
  TARGET_AUDIENCE_VALUES,
  buildTargetAudienceMatch,
  buildStorefrontAudienceMatch,
} from "base/utils/targetAudience";
import { applyProductSportVisibility } from "base/services/categorySportVisibility.service";
import { applyCategorySubtree } from "base/services/categorySubtree.service";

export { TARGET_AUDIENCE_VALUES, buildTargetAudienceMatch };

export const STOREFRONT_PAGE_SIZE = 20;
export const STOREFRONT_MAX_PAGE_SIZE = 60;

// Detail-only fields must not be serialized into every product card.
// صادر می‌شود تا سرویس‌های گروه‌بندیِ برند/سری هم دقیقاً همین قرارداد را
// به‌کار ببرند و پاسخ‌های لیستی در سراسر سایت یک شکل بمانند.
export const LISTING_FIELDS = [
  "name", "slug", "shortDescription", "basePrice", "label", "mainImage",
  "gallery", "brand", "sport", "athlete", "category", "serie", "limitedEdition",
  "attributes", "variantMeta", "variants", "order", "targetAudience",
  "outOfStock",
].join(" ");

export const POPULATES = [
  { path: "brand", select: "name title slug icon logo" },
  { path: "sport", select: "name title slug image headImage" },
  { path: "athlete", select: "name title slug image" },
  // variantAttributes لازم است تا کوییک‌ویو برچسبِ فارسیِ ویژگی‌ها و واحدهای
  // چندواحدی را داشته باشد (بدونش کلیدِ خام مثل gripSize نمایش داده می‌شود).
  { path: "category", select: LISTING_CATEGORY_FIELDS },
  { path: "serie", select: "name title slug level" },
  { path: "limitedEdition", select: "name title slug" },
  { path: "variants", select: "sku price attributes images stock isActive" },
];

export function sanitizeListingFilter(input = {}) {
  const filter = { isActive: true };
  for (const key of ["sport", "category", "brand", "athlete", "serie", "limitedEdition"]) {
    const value = input[key];
    if (!value) continue;
    if (!mongoose.isValidObjectId(value)) {
      throw new TypeError(`Invalid product listing filter: ${key}`);
    }
    filter[key] = value;
  }
  if (input.targetAudience) {
    const match = buildTargetAudienceMatch(input.targetAudience);
    if (!match) {
      throw new TypeError("Invalid product listing filter: targetAudience");
    }
    filter.targetAudience = match;
  }
  filter.targetAudience = buildStorefrontAudienceMatch(input.targetAudience);
  return filter;
}

/**
 * محصولاتی که همین حالا (برای بازدیدکننده‌ی مهمان) تخفیف دارند. تخفیف فیلدِ محصول نیست و
 * از قوانین حساب می‌شود، پس همان موتورِ قیمتِ کارت‌ها تصمیم می‌گیرد؛ معیار هم همان درصدی
 * است که روی کارت دیده می‌شود. ۵ دقیقه: شروع و پایانِ بازه‌ی یک قانون هیچ تگی را باطل نمی‌کند.
 */
export const DISCOUNTED_TTL = 300;
export const getDiscountedProductIds = unstable_cache(
  async () => {
    await connectToDB();
    const [products, rate] = await Promise.all([
      Product.find({ isActive: true }).select("basePrice brand category serie").lean(),
      getCachedRate(),
    ]);
    const priced = await attachListingPrices(products, rate);
    return priced.filter((product) => product.discountPercent > 0).map((product) => String(product._id));
  },
  ["discounted-product-ids"],
  { revalidate: DISCOUNTED_TTL, tags: ["products", "exchange-rate"] },
);

/** @param filter.discounted فقط محصولاتِ تخفیف‌دار (صفحه‌ی /discounts) */
export async function getProductListingPage({ filter = {}, offset = 0, limit = STOREFRONT_PAGE_SIZE } = {}) {
  await connectToDB();

  const safeOffset = Math.max(0, Number(offset) || 0);
  const safeLimit = Math.min(
    STOREFRONT_MAX_PAGE_SIZE,
    Math.max(1, Number(limit) || STOREFRONT_PAGE_SIZE),
  );
  const safeFilter = sanitizeListingFilter(filter);
  if (filter.discounted) safeFilter._id = { $in: await getDiscountedProductIds() };
  const effectiveFilter = safeFilter.category
    ? await applyCategorySubtree(
        Object.fromEntries(Object.entries(safeFilter).filter(([key]) => key !== "sport" && key !== "category")),
        { categoryId: safeFilter.category, sportId: safeFilter.sport },
      )
    : safeFilter.sport
    ? await applyProductSportVisibility(
        Object.fromEntries(
          Object.entries(safeFilter).filter(([key]) => key !== "sport"),
        ),
        {
          sportId: safeFilter.sport,
          categoryId: safeFilter.category || null,
        },
      )
    : safeFilter;

  let productsQuery = Product.find(effectiveFilter)
    .select(LISTING_FIELDS)
    .sort(LISTING_SORT)
    .skip(safeOffset)
    .limit(safeLimit)
    .lean();

  for (const populate of POPULATES) productsQuery = productsQuery.populate(populate);

  const [products, totalResults, rate] = await Promise.all([
    productsQuery,
    Product.countDocuments(effectiveFilter),
    getCachedRate(),
  ]);
  const priced = await attachListingPrices(products, rate);

  return JSON.parse(JSON.stringify({
    products: priced,
    totalResults,
    offset: safeOffset,
    limit: safeLimit,
    hasMore: safeOffset + priced.length < totalResults,
  }));
}
