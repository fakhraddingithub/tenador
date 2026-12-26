/**
 * services/iranStock.service.js
 *
 * «کالاهای در دسترس، ارسال فوری»: محصولاتی که همین حالا در انبارهای ایران موجودند،
 * با تعدادِ هر واریانت. منطقِ شمارش در src/lib/iranStock.js است؛ این‌جا فقط داده
 * خوانده می‌شود و به شکلِ کارتِ محصول (همان LISTING_FIELDS/POPULATES/قیمت) درمی‌آید.
 *
 * کالاهای دست‌دومِ موجود در انبارِ ایران هم در همین لیست می‌آیند (isUsed: true)، هرکدام
 * درست بعد از محصولِ نوِ همان مدل. برند/ورزش/دسته/سری/ویژگی‌ها را از محصولِ پایه
 * می‌گیرند تا همه‌ی فیلترهای صفحه بدونِ شاخه‌ی جدا رویشان کار کنند.
 */
import "base/models/registerModels";
import mongoose from "mongoose";
import { unstable_cache } from "next/cache";
import connectToDB from "base/configs/db";
import Product from "base/models/Product";
import Variant from "base/models/Variant";
import UsedProduct from "base/models/UsedProduct";
import HealthCard from "base/models/HealthCard";
import { connectWarehouseDB, getItemTrackingModel, getUsedItemTrackingModel, getWarehouseModel } from "@/lib/warehouseDb";
import { computeIranStock, freeUsedProductIds, mergeUsedAfterBase } from "@/lib/iranStock";
import { NOT_RESERVED } from "@/lib/trackingReservation";
import { buildVariantSnapshot } from "@/lib/variantImages";
import { LISTING_FIELDS, POPULATES } from "base/services/productListing.service";
import { attachListingPrices } from "base/services/priceEngine";
import { outOfStockLast } from "@/lib/outOfStock";
import { getCachedRate, eurToToman } from "@/lib/Exchangerate";

async function iranWarehouses() {
  const conn = await connectWarehouseDB();
  return { conn, warehouses: await getWarehouseModel(conn).find({ locationType: "IRAN" }).distinct("_id") };
}

export async function loadIranStock() {
  await connectToDB();
  const { conn, warehouses } = await iranWarehouses();
  const ItemTracking = getItemTrackingModel(conn);

  // بارکدهای اسکن‌شده روی سفارش را computeIranStock کنار می‌گذارد (قاعده آن‌جا تست می‌شود).
  // strict: false تا variantKey/variantText (که اسکیمای این اپ تعریف نکرده) خوانده شوند
  // واحدِ رزروشده در انبار قابل فروش نیست، پس موجودیِ آماده‌ی ارسال هم شمرده نمی‌شود
  const units = await ItemTracking.find(
    { status: "IR_WAREHOUSE", currentWarehouse: { $in: warehouses }, ...NOT_RESERVED },
    "productRef variantRef variantKey variantText tenadorOrderId relatedOrder",
    { strict: false, strictQuery: false },
  ).lean();

  const productIds = [...new Set(units.map((u) => String(u.productRef)))];
  const variants = await Variant.find({ productId: { $in: productIds } }).select("productId attributes").lean();

  return computeIranStock({ units, variants });
}

/** شناسه‌ی کالاهای دست‌دومی که همین حالا آزاد در انبارِ ایران‌اند (کالکشنِ جدای useditemtrackings) */
export async function loadIranUsedProductIds() {
  const { conn, warehouses } = await iranWarehouses();
  const trackings = await getUsedItemTrackingModel(conn).find(
    { status: "IR_WAREHOUSE", currentWarehouse: { $in: warehouses }, ...NOT_RESERVED },
    "usedProductRef tenadorOrderId",
    { strictQuery: false },
  ).lean();
  return freeUsedProductIds(trackings).filter((x) => mongoose.isValidObjectId(x));
}

async function loadIranStockProducts() {
  await connectToDB();
  const [stock, usedIds] = await Promise.all([loadIranStock(), loadIranUsedProductIds()]);
  // رکوردِ انبار ممکن است از وضعیتِ فروش عقب باشد؛ کالای رزرو/فروخته‌شده نمایش داده نمی‌شود
  const used = usedIds.length
    ? await UsedProduct.find({ _id: { $in: usedIds }, status: "available", order: null })
        .select("name slug price images overallScore tested description healthScores customFields baseProduct baseVariant")
        .populate({ path: "baseVariant", select: "attributes" })
        .sort({ createdAt: -1 })
        .lean()
    : [];
  if (!stock.size && !used.length) return [];

  // محصولِ پایه‌ی کالای دست‌دوم ممکن است غیرفعال باشد (صفحه‌ی دست‌دوم هم نشانش می‌دهد)؛
  // isActive فقط برای کارتِ کالای نو شرط است
  const ids = [...new Set([...stock.keys(), ...used.map((u) => String(u.baseProduct))])];
  let query = Product.find({ _id: { $in: ids } })
    .select(`${LISTING_FIELDS} isActive`)
    .sort({ order: 1, createdAt: -1 })
    .lean();
  for (const populate of POPULATES) query = query.populate(populate);
  const [bases, rate] = await Promise.all([query, getCachedRate()]);
  const baseById = new Map(bases.map((b) => [String(b._id), b]));

  const fresh = bases.filter((p) => p.isActive && stock.has(String(p._id)));
  const priced = await attachListingPrices(fresh, rate);

  const withStock = priced.map((product) => {
    const s = stock.get(String(product._id));
    return {
      ...product,
      iranStock: {
        total: s.total,
        // برچسب و واحدهای چندواحدی (سایز EU/US…) همان اسنپ‌شاتِ سبد/سفارش
        variants: s.variants
          .map((v) => ({ variantId: v.variantId, count: v.count, entries: buildVariantSnapshot({ attributes: v.attributes }, product) }))
          .sort((a, b) => variantSortKey(a).localeCompare(variantSortKey(b), "fa", { numeric: true })),
        unresolved: s.unresolved,
      },
    };
  });

  const usedWithBase = used.filter((u) => baseById.has(String(u.baseProduct)));
  const categoryIds = [...new Set(usedWithBase.map((u) => baseById.get(String(u.baseProduct)).category?._id).filter(Boolean).map(String))];
  const cards = categoryIds.length ? await HealthCard.find({ category: { $in: categoryIds } }).select("category fields").lean() : [];
  const cardByCategory = new Map(cards.map((c) => [String(c.category), c]));

  const usedItems = usedWithBase.map((u) => {
    const base = baseById.get(String(u.baseProduct));
    return toUsedItem(u, base, eurToToman(u.price, rate), cardByCategory.get(String(base.category?._id)));
  });

  return JSON.parse(JSON.stringify(outOfStockLast(mergeUsedAfterBase(withStock, usedItems))));
}

/** کارتِ کالای دست‌دوم (همان شکلِ صفحه‌ی دست‌دوم) + فیلدهای فیلترِ محصولِ پایه + موجودیِ ۱ */
function toUsedItem(u, base, priceToman, card) {
  const order = new Map((card?.fields || []).map((f, i) => [f.key, i]));
  const label = new Map((card?.fields || []).map((f) => [f.key, f.label]));
  const entries = u.baseVariant ? buildVariantSnapshot(u.baseVariant, base) : [];
  return {
    _id: u._id,
    isUsed: true,
    slug: u.slug || null,
    name: u.name,
    price: priceToman,
    // قراردادِ فیلترِ قیمت (getListingPriceToman)
    basePriceToman: priceToman,
    finalPriceToman: priceToman,
    images: u.images || [],
    overallScore: u.overallScore,
    tested: !!u.tested,
    description: u.description?.trim() ? u.description : base.shortDescription || "",
    healthScores: (u.healthScores || [])
      .map((s) => ({ key: s.key, label: label.get(s.key) || s.key, rating: s.rating, note: s.note || "" }))
      .sort((a, b) => (order.get(a.key) ?? Infinity) - (order.get(b.key) ?? Infinity)),
    customFields: (u.customFields || []).map((f) => ({ label: f.label, rating: f.rating, note: f.note || "" })),
    brand: base.brand,
    sport: base.sport,
    category: base.category,
    serie: base.serie,
    attributes: base.attributes,
    targetAudience: base.targetAudience,
    baseProduct: {
      _id: base._id,
      name: base.name,
      slug: base.slug,
      mainImage: base.mainImage,
      brand: base.brand,
      category: base.category ? { _id: base.category._id, title: base.category.title, slug: base.category.slug } : null,
    },
    iranStock: {
      total: 1,
      variants: entries.length ? [{ variantId: String(u.baseVariant._id), count: 1, entries }] : [],
      unresolved: [],
    },
  };
}

const variantSortKey = (v) => v.entries.map((e) => e.value).join("|");

// پروژه‌ی انبار بیرون از این اپ بارکدها را جابه‌جا می‌کند و هیچ تگی را باطل نمی‌کند؛
// پس سقفِ کهنگی همین TTL است. تگ‌ها فقط تغییراتِ همین اپ را فوراً می‌رسانند.
// (ثبت/ویرایشِ کالای دست‌دوم تگی ندارد؛ همین ۶۰ث آن را هم می‌رساند.)
export const getIranStockProducts = unstable_cache(loadIranStockProducts, ["iran-stock-products-v3-audience"], {
  revalidate: 60,
  tags: ["products", "orders", "exchange-rate"],
});
