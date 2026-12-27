/**
 * services/usedListings.service.js
 *
 * آگهی‌های دست‌دومِ (جمعه‌بازار) قابلِ خریدِ یک محصول، به شکلی که UsedProductCard و
 * پیش‌نمایشِ سریعش می‌خواهند. عمداً کش نمی‌شود: وضعیتِ آگهی با هر سفارش عوض می‌شود و
 * هیچ تگی را باطل نمی‌کند؛ کوئری روی ایندکسِ baseProduct است.
 */
import "base/models/registerModels";
import connectToDB from "base/configs/db";
import UsedProduct from "base/models/UsedProduct";
import HealthCard from "base/models/HealthCard";
import { eurToToman } from "@/lib/currency";
import { CARD_BRAND_FIELDS } from "@/lib/publicProductFields";

export async function getAvailableUsedListings(productId, rate) {
  await connectToDB();
  const listings = await UsedProduct.find({ baseProduct: productId, status: "available", order: null })
    .select("name slug status price images overallScore tested description healthScores customFields baseProduct")
    .populate({ path: "baseProduct", select: "name slug mainImage shortDescription brand category", populate: { path: "brand", select: CARD_BRAND_FIELDS } })
    .sort({ createdAt: -1 })
    .lean();
  if (!listings.length) return [];

  // همه‌ی آگهی‌ها یک محصولِ پایه دارند، پس یک کارتِ سلامت برای برچسب و ترتیبِ امتیازها کافی است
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
