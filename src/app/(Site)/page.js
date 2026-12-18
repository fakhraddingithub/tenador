import Hero from "@/components/features/hero/Hero";
import BannerSection from "@/components/banners/BannerSection";
import SportsGrid from "@/components/features/sportsGrid/SportsGrid";
import BestSellers from "@/components/features/bestSellers/BestSellers";
import BrandsTicker from "@/components/features/brandsTicker/BrandsTicker";
import AmazingOffers from "@/components/features/amazingOffers/AmazingOffers";
import RolandGarros from "@/components/features/rolandGarros/RolandGarros";
import ComparisonBanner from "@/components/features/comparisonBanner/ComparisonBanner";
import MatchBanner from "@/components/features/matchBanner/MatchBanner";
import ShowcaseAthletes from "@/components/features/ShowcaseAthletes/ShowcaseAthletes";
import FeaturedArticles from "@/components/features/articles/FeaturedArticles";

// سرویس‌ها را وارد کنید (فرض بر این است که این سرویس‌ها را دارید یا باید بسازید)
import { getHomeSliderProducts } from "base/services/product.service";
import connectToDB from "base/configs/db";
import SlideModel from "base/models/Slide";
import SportModel from "base/models/Sport";
import { getCachedRate } from "@/lib/Exchangerate";
import { getShowcaseAthletes } from "@/lib/athleteService";
import { getTickerBrands } from "base/services/brandTicker.service";
import { getHomeRolandGarrosBanner } from "base/services/homeRolandGarros.service";
import { getHomeFeaturedArticles } from "base/services/publicArticle.service";
import { applySeoOverrides } from "@/lib/seo/seoFields";
import { pathSeoKey } from "@/lib/seo/seoKeys";
import { getPageSeo, seoH1, seoH1Hidden } from "@/lib/seo/pageSeo";
import PageH1 from "@/components/common/PageH1";
import HomeCustomSection from "@/components/features/home/HomeCustomSection";
import { getHomeCustomSections } from "base/services/homeCustomSections.service";
import { groupHomeCustomSections } from "@/lib/homeCustomSections";

// ISR: داده‌ها با تگ‌های unstable_cache (products/banners/sports/...) کش می‌شوند و
// بعد از هر تغییرِ ادمین از طریقِ revalidateContent باطل می‌شوند؛ پس نیازی به
// بازتولیدِ پرتکرارِ زمان‌محور نیست. TTL از ۶۰ث به ۱ساعت افزایش یافت تا ISR Writes کم شود.
export const revalidate = 3600;

const HOME_HEADING = "فروشگاه آنلاین تجهیزات تنیس و پدل";

const HOME_SEO_KEY = pathSeoKey("/");

// title.template ِ layout روی page.js ِ همان سطح اعمال نمی‌شود، پس نامِ برند اینجا صریح است.
const HOME_METADATA = {
  title: `${HOME_HEADING} | تنادور`,
  description:
    "خرید آنلاین راکت، کفش، پوشاک و تجهیزات تخصصی تنیس و پدل از برندهای معتبر با ضمانت اصالت و ارسال سریع.",
  alternates: {
    canonical: "/",
    // Homepage alternates only; other pages must reference their own URLs.
    languages: {
      fa: "/",
      "x-default": "/",
    },
  },
};

export async function generateMetadata() {
  return applySeoOverrides(HOME_METADATA, await getPageSeo(HOME_SEO_KEY));
}

export default async function Home() {
  // ۱. اتصال به دیتابیس
  await connectToDB();

  // ۲. دریافت موازی همه داده‌ها برای افزایش سرعت (Parallel Fetching)
  //    فقط ۱۰ محصول برای هر اسلایدر — نه کل کاتالوگ
  const [
    homeProducts,
    slides,
    sports,
    athletes,
    rate,
    tickerBrands,
    rolandGarrosBanner,
    featuredArticles,
    customSections,
  ] =
    await Promise.all([
      getHomeSliderProducts(),
      SlideModel.find({ isActive: true }).sort({ priority: 1 }).lean(),
      SportModel.find({}).sort({ order: 1 }).lean(),
      getShowcaseAthletes(),
      getCachedRate(),
      getTickerBrands(),
      getHomeRolandGarrosBanner(),
      getHomeFeaturedArticles(),
      getHomeCustomSections(),
    ]);
  const seo = await getPageSeo(HOME_SEO_KEY);
  const { bestSellers, offers } = homeProducts;
  // سکشن‌های کاستوم (پنل ← صفحه اصلی سایت ← سکشن‌های کاستوم)، هر کدام در جایگاهِ خودش.
  const customBySlot = groupHomeCustomSections(customSections);
  const slot = (key) =>
    (customBySlot[key] || []).map((section) => <HomeCustomSection key={section._id} section={section} />);

  return (
    <>
      {slot("top")}
      <Hero slides={JSON.parse(JSON.stringify(slides))} />
      {/* اسلایدرِ هیرو تیتر متنی ندارد؛ H1 ِ صفحه همین نوارِ باریک است (متن از پنل سئو). با «فقط در کد» نوار دیده نمی‌شود. */}
      <PageH1 hidden={seoH1Hidden(seo)} className="px-4 py-4 text-center text-lg font-bold text-[var(--color-text)] md:text-2xl">{seoH1(seo, HOME_HEADING)}</PageH1>
      {slot("afterHero")}
      <BannerSection />
      {slot("afterBanners")}
      <SportsGrid categories={JSON.parse(JSON.stringify(sports))} />
      {slot("afterSports")}
      {/* بنرهای مقایسه و تطبیق — دسکتاپ کنار هم، موبایل زیر هم */}
      <div className="grid grid-cols-1 lg:grid-cols-2 items-stretch">
        <ComparisonBanner />
        <MatchBanner />
      </div>
      {slot("afterToolBanners")}
      <BestSellers products={bestSellers} rate={rate} />
      {slot("afterBestSellers")}
      <AmazingOffers products={offers} rate={rate} />
      {slot("afterOffers")}
      <RolandGarros content={rolandGarrosBanner} />
      {slot("afterRolandGarros")}
      <BrandsTicker brands={tickerBrands} />
      {slot("afterBrands")}
      <FeaturedArticles articles={featuredArticles} />
      {slot("afterArticles")}
      <ShowcaseAthletes data={athletes} />
      {slot("bottom")}
    </>
  );
}
