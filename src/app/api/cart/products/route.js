import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import connectToDB from "base/configs/db";
import { verifyToken } from "base/utils/auth";
import Product from "base/models/Product";
import Variant from "base/models/Variant";
import UsedProduct from "base/models/UsedProduct";
import { computeCartPrice } from "base/services/priceEngine";
import { PUBLIC_VARIANT_ATTRIBUTES } from "@/lib/publicProductFields";
import {
  buildLabelMap,
  variantAttributeImages,
  variantAttributeUnits,
} from "@/lib/variantImages";

async function getUserFromToken() {
  const cookieStore = await cookies();
  const token = cookieStore.get("accessToken")?.value;
  if (!token) return null;
  return verifyToken(token) || null;
}

export async function POST(request) {
  try {
    await connectToDB();
    
    const { items } = await request.json();
    
    if (!items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { error: "آیتم‌های سبد خرید معتبر نیست" },
        { status: 400 },
      );
    }
    
    const user = await getUserFromToken();
    
    // ۱. تفکیک آی‌دی‌ها
    const productIds = items
      .filter((i) => i.itemType === "product" && i.productId)
      .map((i) => i.productId);

    const variantIds = items
      .filter((i) => i.itemType === "product" && i.variantId)
      .map((i) => i.variantId);

    const usedProductIds = items
      .filter((i) => i.itemType === "used_product" && i.usedProductId)
      .map((i) => i.usedProductId);

    // ۲. دریافت اطلاعات از دیتابیس به صورت موازی
    const [products, variants, usedProducts] = await Promise.all([
      productIds.length
        ? Product.find({ _id: { $in: productIds } })
            .populate("brand", "_id name")
            .populate("category", `_id name ${PUBLIC_VARIANT_ATTRIBUTES}`)
            .populate("serie", "_id name")
            .lean()
        : Promise.resolve([]),
      variantIds.length
        ? Variant.find({ _id: { $in: variantIds } }).lean()
        : Promise.resolve([]),
      usedProductIds.length
        ? UsedProduct.find({ _id: { $in: usedProductIds } })
            .populate({
              path: "baseProduct",
              populate: [
                { path: "brand", select: "_id name" },
                { path: "category", select: `_id name ${PUBLIC_VARIANT_ATTRIBUTES}` },
                { path: "serie", select: "_id name" }
              ]
            })
            .lean()
        : Promise.resolve([]),
    ]);

    const productMap = new Map(products.map((p) => [p._id.toString(), p]));
    const variantMap = new Map(variants.map((v) => [v._id.toString(), v]));
    const usedProductMap = new Map(usedProducts.map((up) => [up._id.toString(), up]));

    // ۳. قیمت از همان تابعی می‌آید که checkout با آن سفارش را ثبت می‌کند؛ محاسبه‌ی جدا
    // در اینجا یعنی سبد مبلغی نشان دهد که هنگامِ ثبت عوض می‌شود.
    const validCartItems = items
      .filter((ci) => ci.itemType === "used_product" ? usedProductMap.has(ci.usedProductId) : productMap.has(ci.productId))
      .map((ci) => ({ ...ci, quantity: Math.max(1, Math.floor(ci.quantity || 1)) }));
    const priced = await computeCartPrice(validCartItems, user);

    // ۴. غنی‌سازی نهایی داده‌های سبد خرید
    const enrichedItems = validCartItems.map((ci, index) => {
      const price = priced.items[index];
      const up = ci.itemType === "used_product" ? usedProductMap.get(ci.usedProductId) : null;
      const p = up ? up.baseProduct : productMap.get(ci.productId);
      const v = !up && ci.variantId ? variantMap.get(ci.variantId) : null;
      const flowSelectionsEnriched = price.flowSelections || [];

      let inStock = false;

      if (ci.itemType === "used_product" && up) {
        // کالای دست دوم تک‌نسخه است و فقط در صورت available بودن قابل سفارش است
        inStock = up.status === "available";
      } else if (p) {
        // موجودیِ عددی نداریم؛ فقط وضعیتِ «ناموجود»ِ خودِ محصول یا محصولِ انتخاب‌شده در فرایند
        inStock = !p.outOfStock && !flowSelectionsEnriched.some((sel) => sel.outOfStock);
      }

      return {
        productId: p?._id?.toString() ?? null,
        variantId: v?._id?.toString() ?? null,
        usedProductId: up?._id?.toString() ?? null,
        itemType: ci.itemType,
        quantity: price.quantity,

        // اصلاح نام و تصویر محصول بر اساس دست دوم یا نو بودن کالا
        product: p ? {
          _id: p._id.toString(),
          href: up
            ? `/second-hand/${up.slug || up._id}`
            : `/products/${p.slug}`,
          name: up ? up.name : p.name, // اگر دست دوم بود نام خود دست دوم، در غیر این صورت نام اصلی
          // برای دست دوم اولین تصویر گالری خودش نمایش داده می‌شود نه تصویر محصول پایه
          mainImage: up ? (up.images?.[0] || p.mainImage) : p.mainImage,
          sku: p.sku,
          brand: p.brand?.name ?? null,
        } : null,

        variant: v ? {
          _id: v._id,
          sku: v.sku,
          attributes: v.attributes instanceof Map ? Object.fromEntries(v.attributes) : v.attributes || {},
          images: v.images || [],
          // تصویرِ نماینده‌ی هر ویژگیِ تصویری (برای نمایش thumbnail در سبد) — Change 4
          attributeImages: variantAttributeImages(v, p),
          // مقادیرِ واحدهای هر ویژگیِ چندواحدی (برای نمایش در سبد/سفارش) — Change 3
          attributeUnits: variantAttributeUnits(v, p),
          // نام داخلی ویژگی (مثلاً size) نباید در رابط فارسی نمایش داده شود.
          attributeLabels: buildLabelMap(p?.category?.variantAttributes),
        } : null,

        usedProduct: up ? {
          _id: up._id,
          name: up.name,
          overallScore: up.overallScore,
          healthScores: up.healthScores,
          images: up.images || [],
          status: up.status,
        } : null,

        inStock,

        basePriceToman: price.basePriceToman,
        unitPriceToman: price.unitFinalPrice,
        discountToman: price.unitDiscount,
        itemFinalToman: price.lineTotalToman,
        appliedRules: price.appliedRules,
        hasDiscount: price.unitDiscount > 0,

        // فرایند سفارش
        flowSelections: flowSelectionsEnriched,
        flowAddonToman: price.flowAddonToman || 0,
      };
    });

    return NextResponse.json({
      items: enrichedItems,
      grandTotalToman: priced.finalTotalToman,
      grandDiscountToman: priced.discountToman,
      rate: priced.rate,
    });
  } catch (error) {
    console.error("خطا در دریافت محصولات سبد خرید:", error);
    return NextResponse.json(
      { error: "خطا در دریافت اطلاعات قیمت" },
      { status: 500 },
    );
  }
}
