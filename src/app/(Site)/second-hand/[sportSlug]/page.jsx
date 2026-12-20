import mongoose from "mongoose";
import connectToDB from "base/configs/db";
import UsedProduct from "base/models/UsedProduct";
import HealthCard from "base/models/HealthCard";
import Product from "base/models/Product";
import Brand from "base/models/Brand";
import Category from "base/models/Category";
import UsedProductTemplate from "@/components/templates/secondHand/UsedProductTemplate";
import { notFound } from "next/navigation";
import { getCachedRate, eurToToman } from "@/lib/Exchangerate";
import TaxonomyBreadcrumbs from "@/components/seo/TaxonomyBreadcrumbs";
import { filterAttributesByAudience } from "base/utils/targetAudience";
import { PUBLIC_ATTRIBUTES, PUBLIC_VARIANT_ATTRIBUTES } from "@/lib/publicProductFields";
import { applySeoOverrides } from "@/lib/seo/seoFields";
import { entitySeoKey } from "@/lib/seo/seoKeys";
import { getPageSeo } from "@/lib/seo/pageSeo";

// ⚠️ اسلاگ‌های فارسی با هدر x-next-cache-tags ناسازگارند (باگ Next: کاراکتر
// غیر-ASCII در هدر → ERR_INVALID_CHAR → خطای ۵۰۰). داینامیک رندر می‌شود تا هدر
// کش روت ساخته نشود؛ کوئری‌ها همچنان با unstable_cache کش می‌مانند.
export const dynamic = "force-dynamic";

// اسلاگ‌های فارسی در URL به صورت percent-encoded می‌آیند — قبل از کوئری دیکد می‌کنیم
function decodeSlug(slug) {
  try {
    return decodeURIComponent(slug);
  } catch {
    return slug;
  }
}

// آدرس‌دهی با اسلاگ — برای رکوردهای قدیمی بدون اسلاگ، fallback به ObjectId
function buildLookup(rawSlug) {
  const slug = decodeSlug(rawSlug);
  return mongoose.Types.ObjectId.isValid(slug)
    ? { $or: [{ slug }, { _id: slug }] }
    : { slug };
}

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://tenador.com").replace(/\/+$/, "");

// نام پارامتر [sportSlug] است چون Next.js اجازه‌ی دو نامِ متفاوت برای یک سطحِ
// داینامیک را نمی‌دهد (این مسیر با second-hand/[sportSlug]/[categorySlug] هم‌سطح
// است)؛ مقدارِ واقعیِ آن اسلاگِ محصولِ دست دوم است.
export async function generateMetadata({ params }) {
  const { sportSlug: slug } = await params;
  await connectToDB();
  const item = await UsedProduct.findOne(buildLookup(slug))
    .select("name slug images status")
    .populate({ path: "baseProduct", select: "mainImage" })
    .lean();

  const name = item?.name || "محصول دست دوم";
  const description = item?.status === "sold"
    ? `مشخصات و کارت سلامت ${name} دست دوم در تنادور | ناموجود`
    : `خرید ${name} دست دوم با ضمانت اصالت و ارسال سریع از تنادور`;
  const canonicalSlug = item?.slug || decodeSlug(slug);
  const canonical = `${SITE_URL}/second-hand/${encodeURIComponent(canonicalSlug)}`;
  const rawImage = item?.images?.[0] || item?.baseProduct?.mainImage || null;
  const imageUrl = rawImage
    ? rawImage.startsWith("http") ? rawImage : `${SITE_URL}${rawImage}`
    : null;

  const seo = item ? await getPageSeo(entitySeoKey("usedProduct", item)) : null;
  return applySeoOverrides({
    title: name,
    description,
    metadataBase: new URL(SITE_URL),
    alternates: { canonical },
    robots: {
      index: Boolean(item),
      follow: true,
    },
    openGraph: {
      title: name,
      description,
      url: canonical,
      siteName: "تنادور",
      locale: "fa_IR",
      type: "website",
      ...(imageUrl && {
        images: [{ url: imageUrl, width: 1200, height: 630, alt: name }],
      }),
    },
    twitter: {
      card: imageUrl ? "summary_large_image" : "summary",
      title: name,
      description,
      ...(imageUrl && { images: [imageUrl] }),
    },
  }, seo);
}

export default async function UsedProductPage({ params }) {
  const { sportSlug: slug } = await params;

  await connectToDB();

  const raw = await UsedProduct.findOne(buildLookup(slug))
    .populate({
      path: "baseProduct",
      populate: [
        { path: "brand", select: "title slug logo icon" },
        {
          path: "category",
          select: `title slug technicalStats ${PUBLIC_ATTRIBUTES} ${PUBLIC_VARIANT_ATTRIBUTES}`,
          populate: { path: "technicalStats" },
        },
      ],
    })
    .populate({
      path: "baseVariant",
      select: "sku price attributes images",
    })
    .lean();

  if (!raw || (!raw.baseProduct && raw.status !== "sold")) notFound();

  // بعد از حذف محصول پایه، مشخصات خود کالای فروخته‌شده همچنان قابل مشاهده است.
  raw.baseProduct ??= { isActive: false };

  const rate = await getCachedRate();
  const priceInToman = eurToToman(raw.price, rate);

  const card = raw.baseProduct.category?._id
    ? await HealthCard.findOne({ category: raw.baseProduct.category._id }).lean()
    : null;

  const cardFieldMap = Object.fromEntries(
    (card?.fields || []).map((f) => [f.key, f.label])
  );

  // ترتیب فیلدها در کارت سلامت تعیین‌کننده‌ی ترتیب نمایش در صفحه‌ی محصول است
  const cardFieldOrder = new Map(
    (card?.fields || []).map((f, i) => [f.key, i])
  );
  const orderOf = (key) =>
    cardFieldOrder.has(key) ? cardFieldOrder.get(key) : Infinity;

  // همان قاعده‌ی صفحه‌ی محصولِ نو: ویژگیِ محدودشده به مخاطبِ دیگر ردیف نمی‌گیرد
  const mergedAttributes = filterAttributesByAudience(
    raw.baseProduct.category?.attributes || [],
    raw.baseProduct.targetAudience,
  ).map((attr) => ({
    ...attr,
    value: raw.baseProduct.attributes?.[attr.name] ?? null,
  }));

  // attributes توی Variant به صورت Map ذخیره می‌شه — باید به Object تبدیل بشه
  const variantAttributes = raw.baseVariant?.attributes
    ? Object.fromEntries(
        raw.baseVariant.attributes instanceof Map
          ? raw.baseVariant.attributes
          : Object.entries(raw.baseVariant.attributes)
      )
    : null;

  const seo = await getPageSeo(entitySeoKey("usedProduct", raw));
  const product = {
    pageSeo:      { h1: seo?.h1 || "", h1Hidden: seo?.h1Hidden === true, imageAlts: seo?.imageAlts || [] },
    _id:          raw._id.toString(),
    name:         raw.name,
    price:        priceInToman,
    priceEur:     raw.price,
    description:  raw.description || "",
    images:       raw.images || [],
    status:       raw.status,
    tested:       !!raw.tested,
    overallScore: raw.overallScore,
    healthScores: (raw.healthScores || [])
      .map((s) => ({
        key:    s.key,
        label:  cardFieldMap[s.key] || s.key,
        rating: s.rating,
        note:   s.note || "",
      }))
      .sort((a, b) => orderOf(a.key) - orderOf(b.key)),
    customFields: (raw.customFields || []).map((f) => ({
      label:  f.label,
      rating: f.rating,
      note:   f.note || "",
    })),
    baseVariant: raw.baseVariant
      ? {
          _id:        raw.baseVariant._id.toString(),
          sku:        raw.baseVariant.sku,
          price:      raw.baseVariant.price,
          images:     raw.baseVariant.images || [],
          attributes: variantAttributes,
        }
      : null,
    baseProduct: {
      _id:              raw.baseProduct._id?.toString() || null,
      name:             raw.baseProduct.name,
      slug:             raw.baseProduct.slug,
      isActive:         raw.baseProduct.isActive !== false,
      mainImage:        raw.baseProduct.mainImage,
      gallery:          raw.baseProduct.gallery || [],
      shortDescription: raw.baseProduct.shortDescription || "",
      longDescription:  raw.baseProduct.longDescription  || "",
      attributes:       mergedAttributes,
      technicalStats:   raw.baseProduct.technicalStats   || [],
      // نمودار رادار برای محصولِ بچگانه نمایش داده نمی‌شود (ProductAttributesTable)
      targetAudience:   raw.baseProduct.targetAudience   || null,
      color:            raw.baseProduct.color,
      brand: raw.baseProduct.brand
        ? {
            _id:   raw.baseProduct.brand._id.toString(),
            title: raw.baseProduct.brand.title,
            slug:  raw.baseProduct.brand.slug,
            logo:  raw.baseProduct.brand.logo,
            icon:  raw.baseProduct.brand.icon,
          }
        : null,
      category: raw.baseProduct.category
        ? {
            _id:               raw.baseProduct.category._id.toString(),
            title:             raw.baseProduct.category.title,
            slug:              raw.baseProduct.category.slug,
            technicalStats:    raw.baseProduct.category.technicalStats    || [],
            variantAttributes: raw.baseProduct.category.variantAttributes || [],
          }
        : null,
    },
  };

  return (
    <>
      <TaxonomyBreadcrumbs
        items={[
          { name: "خانه", href: "/", url: SITE_URL },
          {
            name: "بازار دست دوم",
            href: "/second-hand",
            url: `${SITE_URL}/second-hand`,
          },
          {
            name: product.name,
            href: `/second-hand/${encodeURIComponent(raw.slug || slug)}`,
            url: `${SITE_URL}/second-hand/${encodeURIComponent(raw.slug || slug)}`,
          },
        ]}
      />
      <div className="max-w-7xl mx-auto px-4 py-8">
        <UsedProductTemplate product={product} />
      </div>
    </>
  );
}
