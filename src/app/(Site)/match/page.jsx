import { getCompareCategories } from "base/services/compareCategory.service";
import MatchPageClient from "@/components/templates/productMatch/MatchPageClient";
import ToolSeoContent from "@/components/seo/ToolSeoContent";
import { matchableCategories } from "@/lib/matchTools";
import { applySeoOverrides } from "@/lib/seo/seoFields";
import { pathSeoKey } from "@/lib/seo/seoKeys";
import { getPageSeo, seoH1, seoH1Hidden } from "@/lib/seo/pageSeo";
import { metadata as baseMetadata } from "./layout";

export const revalidate = 3600;

const SEO_KEY = pathSeoKey("/match");

// متادیتای پایه در layout است (برای زیرصفحه‌ها هم)؛ تنظیماتِ پنل فقط روی خودِ /match.
export async function generateMetadata() {
  return applySeoOverrides(baseMetadata, await getPageSeo(SEO_KEY));
}

export default async function MatchPage() {
  const [categories, seo] = await Promise.all([
    getCompareCategories().then(matchableCategories),
    getPageSeo(SEO_KEY),
  ]);

  return (
    <>
      <MatchPageClient categories={categories} h1={seoH1(seo, undefined)} h1Hidden={seoH1Hidden(seo)} />
      <ToolSeoContent type="match" canonicalPath="/match" />
    </>
  );
}
