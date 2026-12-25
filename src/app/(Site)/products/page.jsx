import { listingPage, listingCanonical, listingTitle } from "@/lib/seo/listingPagination";
import { getProductListingPage } from "base/services/productListing.service";
import { notFound } from "next/navigation";
import ProductListClient from "@/components/templates/products/ProductListClient";
import SportHero from "@/components/templates/sports/SportHero";
import ActiveFiltersLine from "@/components/templates/products/ActiveFiltersLine";
import { getProducts, getKidsProductCount, getFilterableAttributes } from "base/services/product.service";
import { getFirstSport } from "@/lib/sportService";
import { getCachedRate } from "@/lib/Exchangerate";
import { applySeoOverrides } from "@/lib/seo/seoFields";
import { pathSeoKey } from "@/lib/seo/seoKeys";
import { getPageSeo, seoH1, seoH1Hidden } from "@/lib/seo/pageSeo";
import { TARGET_AUDIENCE } from "base/utils/targetAudience";
import SeoIntro from "@/components/seo/SeoIntro";

// داده‌ها با تگِ "products" کش و بعد از تغییرِ ادمین (revalidateContent) باطل می‌شوند؛
// TTL زمان‌محور از ۶۰ث به ۱ساعت افزایش یافت تا ISR Writes کاهش یابد.
export const revalidate = 3600;

const metadata = {
  title: "خرید تجهیزات تنیس و پدل",
  description:
    "مشاهده و خرید تجهیزات تخصصی تنیس و پدل از برندهای معتبر؛ شامل راکت، کفش، پوشاک و لوازم جانبی با ضمانت اصالت.",
  alternates: { canonical: "/products" },
};

export async function generateMetadata({ searchParams }) {
  const page = (await searchParams)?.page;
  return applySeoOverrides(
    { ...metadata, title: listingTitle(metadata.title, page), alternates: { canonical: listingCanonical("/products", page) } },
    await getPageSeo(pathSeoKey("/products")),
    { page },
  );
}

export default async function ProductsPage({ searchParams }) {
  const query = await searchParams;
  const page = listingPage(query?.page);

  const [listing, rate, filterableAttributes, firstSport, seo, kidsTotal] = await Promise.all([
    page === 1 ? getProducts() : getProductListingPage({ offset: (page - 1) * 20 }),
    getCachedRate(),
    getFilterableAttributes(),
    getFirstSport(),
    getPageSeo(pathSeoKey("/products")),
    getKidsProductCount(),
  ]);

  // با فیلترِ «بچگانه» لیست از لیستِ پیش‌فرض بلندتر می‌شود و صفحه‌های بیشتری دارد
  const kidsSelected = [query?.targetAudience].flat().includes(TARGET_AUDIENCE.KIDS);
  if (page > 1 && (page - 1) * 20 >= listing.totalResults + (kidsSelected ? kidsTotal : 0)) notFound();

  return (
    <>
      {/* هدر تمام‌عرض — همان کامپوننت هدرِ صفحه‌ی ورزش، با تصویرِ اولین ورزش.
          خطِ فیلترهای فعال زیرِ خط‌جداکننده‌ی عنوان (اسلاتِ headerExtra) رندر می‌شود. */}
      <SportHero
        image={firstSport?.image}
        title={seoH1(seo, "لیست محصولات")}
        headingHidden={seoH1Hidden(seo)}
        alt="لیست محصولات"
        headerExtra={<ActiveFiltersLine filterableAttributes={filterableAttributes} />}
      />

      <div className="max-w-7xl mx-auto px-4 py-8">
        {/* H1 همان عنوانِ هدر است؛ این تیترِ بخش است. */}
        <h2 className="text-xl font-bold mb-6 text-[#1a1a1a]">
          لیست محصولات
        </h2>

        <ProductListClient
          key={page}
          initialOffset={(page - 1) * 20}
          products={listing.products}
          totalResults={listing.totalResults}
          rate={rate}
          filterableAttributes={filterableAttributes}
          kidsTotal={kidsTotal}
        />
      </div>
      <SeoIntro blocks={seo?.introBlocks} />
    </>
  );
}
