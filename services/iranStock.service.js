/**
 * services/iranStock.service.js
 *
 * «کالاهای در دسترس، ارسال فوری»: محصولاتی که همین حالا در انبارهای ایران موجودند،
 * با تعدادِ هر واریانت. منطقِ شمارش در src/lib/iranStock.js است؛ این‌جا فقط داده
 * خوانده می‌شود و به شکلِ کارتِ محصول (همان LISTING_FIELDS/POPULATES/قیمت) درمی‌آید.
 */
import "base/models/registerModels";
import { unstable_cache } from "next/cache";
import connectToDB from "base/configs/db";
import Product from "base/models/Product";
import Variant from "base/models/Variant";
import Order from "base/models/Order";
import { connectWarehouseDB, getItemTrackingModel, getWarehouseModel } from "@/lib/warehouseDb";
import { computeIranStock, OPEN_ORDER_STATUSES } from "@/lib/iranStock";
import { buildVariantSnapshot } from "@/lib/variantImages";
import { LISTING_FIELDS, POPULATES } from "base/services/productListing.service";
import { attachListingPrices } from "base/services/priceEngine";
import { getCachedRate } from "@/lib/Exchangerate";

export async function loadIranStock() {
  await connectToDB();
  const conn = await connectWarehouseDB();
  const ItemTracking = getItemTrackingModel(conn);
  const iranWarehouses = await getWarehouseModel(conn).find({ locationType: "IRAN" }).distinct("_id");

  const [units, orders] = await Promise.all([
    // strict: false تا variantKey/variantText (که اسکیمای این اپ تعریف نکرده) خوانده شوند
    ItemTracking.find({
      status: "IR_WAREHOUSE",
      currentWarehouse: { $in: iranWarehouses },
      tenadorOrderId: { $in: [null, ""] },
      relatedOrder: null,
    }, "productRef variantRef variantKey variantText", { strict: false }).lean(),
    Order.find({ fulfillmentStatus: { $in: OPEN_ORDER_STATUSES } })
      .select("items.itemType items.product items.variant items.variantSnapshot items.quantity items.manualTracking items.flowSelections")
      .lean(),
  ]);

  const productIds = [...new Set(units.map((u) => String(u.productRef)))];
  const [variants, orderTrackings] = await Promise.all([
    Variant.find({ productId: { $in: productIds } }).select("productId attributes").lean(),
    orders.length
      ? ItemTracking.find({ tenadorOrderId: { $in: orders.map((o) => String(o._id)) } })
          .select("tenadorOrderId productRef variantRef orderItemIndex flowNodeId")
          .lean()
      : [],
  ]);

  return computeIranStock({ units, variants, orders, orderTrackings });
}

async function loadIranStockProducts() {
  const stock = await loadIranStock();
  if (!stock.size) return [];

  let query = Product.find({ _id: { $in: [...stock.keys()] }, isActive: true })
    .select(LISTING_FIELDS)
    .sort({ order: 1, createdAt: -1 })
    .lean();
  for (const populate of POPULATES) query = query.populate(populate);
  const [products, rate] = await Promise.all([query, getCachedRate()]);
  const priced = await attachListingPrices(products, rate);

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
  return JSON.parse(JSON.stringify(withStock));
}

const variantSortKey = (v) => v.entries.map((e) => e.value).join("|");

// پروژه‌ی انبار بیرون از این اپ بارکدها را جابه‌جا می‌کند و هیچ تگی را باطل نمی‌کند؛
// پس سقفِ کهنگی همین TTL است. تگ‌ها فقط تغییراتِ همین اپ را فوراً می‌رسانند.
export const getIranStockProducts = unstable_cache(loadIranStockProducts, ["iran-stock-products-v1"], {
  revalidate: 60,
  tags: ["products", "orders", "exchange-rate"],
});
