import { getCompareCategories } from "base/services/compareCategory.service";
import ComparePageClient from "@/components/templates/productCompare/ComparePageClient";
import ToolSeoContent from "@/components/seo/ToolSeoContent";
import { applySeoOverrides } from "@/lib/seo/seoFields";
import { pathSeoKey } from "@/lib/seo/seoKeys";
import { getPageSeo, seoH1, seoH1Hidden } from "@/lib/seo/pageSeo";
import { metadata as baseMetadata } from "./layout";

export const revalidate = 3600;

const SEO_KEY = pathSeoKey("/compare");

// متادیتای پایه در layout است (برای زیرصفحه‌ها هم)؛ تنظیماتِ پنل فقط روی خودِ /compare.
export async function generateMetadata() {
  return applySeoOverrides(baseMetadata, await getPageSeo(SEO_KEY));
}

export default async function ComparePage() {
  const [categories, seo] = await Promise.all([getCompareCategories(), getPageSeo(SEO_KEY)]);
  return (
    <>
      <ComparePageClient initialCategories={categories} h1={seoH1(seo, undefined)} h1Hidden={seoH1Hidden(seo)} />
      <ToolSeoContent type="compare" canonicalPath="/compare" />
    </>
  );
}
