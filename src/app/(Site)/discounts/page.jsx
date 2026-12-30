import Link from "next/link";
import { notFound } from "next/navigation";
import BrandMiniArticleSection from "@/components/features/brands/BrandMiniArticleSection";
import SeoIntro from "@/components/seo/SeoIntro";
import ActiveFiltersLine from "@/components/templates/products/ActiveFiltersLine";
import ProductListClient from "@/components/templates/products/ProductListClient";
import SportHero from "@/components/templates/sports/SportHero";
import { getDiscountsPage } from "base/services/discountsPage.service";
import { getDiscountedProducts, getFilterableAttributes } from "base/services/product.service";
import { getProductListingPage } from "base/services/productListing.service";
import { getCachedBlockEntities } from "base/services/publicArticle.service";
import { TARGET_AUDIENCE } from "base/utils/targetAudience";
import { DISCOUNTS_PAGE_DEFAULT_TITLE } from "@/lib/discountsPage";
import { getCachedRate } from "@/lib/Exchangerate";
import { listingCanonical, listingPage, listingTitle } from "@/lib/seo/listingPagination";
import { getPageSeo, seoH1, seoH1Hidden } from "@/lib/seo/pageSeo";
import { applySeoOverrides } from "@/lib/seo/seoFields";
import { pathSeoKey } from "@/lib/seo/seoKeys";
import { getFirstSport } from "@/lib/sportService";

const SEO_KEY = pathSeoKey("/discounts");

export async function generateMetadata({ searchParams }) {
  const page = (await searchParams)?.page;
  const [settings, seo] = await Promise.all([getDiscountsPage(), getPageSeo(SEO_KEY)]);
  return applySeoOverrides(
    {
      title: listingTitle(settings.title || DISCOUNTS_PAGE_DEFAULT_TITLE, page),
      description: "همه‌ی تجهیزات تنیس و پدلِ تخفیف‌دار تنادور در یک صفحه؛ راکت، کفش، پوشاک و لوازم جانبی از برندهای معتبر با ضمانت اصالت.",
      alternates: { canonical: listingCanonical("/discounts", page) },
    },
    seo,
    { page },
  );
}

async function MiniArticle({ blocks }) {
  if (!blocks.length) return null;
  return <BrandMiniArticleSection blocks={blocks} entities={await getCachedBlockEntities(blocks)} label="درباره تخفیف‌ها" />;
}

/** همان صفحه‌ی /products، فقط با محصولاتِ تخفیف‌دار؛ هدر و مینی‌مقاله‌ها از «صفحات سایت» در پنل. */
export default async function DiscountsPage({ searchParams }) {
  const query = await searchParams;
  const page = listingPage(query?.page);
  const offset = (page - 1) * 20;

  const [firstPage, rate, filterableAttributes, firstSport, seo, settings] = await Promise.all([
    getDiscountedProducts(),
    getCachedRate(),
    getFilterableAttributes(),
    getFirstSport(),
    getPageSeo(SEO_KEY),
    getDiscountsPage(),
  ]);
  const { kidsTotal } = firstPage;
  const listing = page === 1 ? firstPage : await getProductListingPage({ filter: { discounted: true }, offset });

  const kidsSelected = [query?.targetAudience].flat().includes(TARGET_AUDIENCE.KIDS);
  if (page > 1 && offset >= listing.totalResults + (kidsSelected ? kidsTotal : 0)) notFound();

  const title = settings.title || DISCOUNTS_PAGE_DEFAULT_TITLE;

  return (
    <>
      <SportHero
        image={settings.image || firstSport?.image}
        title={seoH1(seo, title)}
        headingHidden={seoH1Hidden(seo)}
        alt={title}
        headerExtra={<ActiveFiltersLine filterableAttributes={filterableAttributes} />}
      />

      <MiniArticle blocks={settings.blocks} />

      <div className="max-w-7xl mx-auto px-4 py-8">
        {/* H1 همان عنوانِ هدر است؛ این تیترِ بخش است. */}
        <h2 className="text-xl font-bold mb-6 text-[#1a1a1a]">محصولات تخفیف‌دار</h2>

        {listing.totalResults + kidsTotal > 0 ? (
          <ProductListClient
            key={page}
            discounted
            initialOffset={offset}
            products={listing.products}
            totalResults={listing.totalResults}
            rate={rate}
            filterableAttributes={filterableAttributes}
            kidsTotal={kidsTotal}
          />
        ) : (
          <div className="text-center py-20 bg-gray-50 rounded-[6px] border border-dashed border-gray-200">
            <p className="text-gray-500 font-bold">در حال حاضر محصول تخفیف‌داری نداریم.</p>
            <Link href="/products" className="mt-4 inline-block text-sm font-bold text-[var(--color-primary)]">مشاهده همه محصولات</Link>
          </div>
        )}
      </div>

      <MiniArticle blocks={settings.blocksBottom} />
      <SeoIntro blocks={seo?.introBlocks} />
    </>
  );
}
