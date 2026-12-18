import { notFound } from "next/navigation";
import { getPageContent } from "base/services/pageContent.service";
import { buildPageMetadata } from "@/lib/pageMeta";
import { pathSeoKey } from "@/lib/seo/seoKeys";
import { getPageSeo, seoH1Hidden } from "@/lib/seo/pageSeo";
import CmsPageBody from "@/components/pages/CmsPageBody";

const SLUG = "how-to-order";
// CMS با تگِ "pages" کش/باطل می‌شود؛ TTL زمان‌محور → ۲۴ساعت برای کاهشِ ISR Writes.
export const revalidate = 86400;

export async function generateMetadata() {
  const content = await getPageContent(SLUG);
  return buildPageMetadata(content, SLUG, await getPageSeo(pathSeoKey(`/${SLUG}`)));
}

export default async function Page() {
  const [content, seo] = await Promise.all([getPageContent(SLUG), getPageSeo(pathSeoKey(`/${SLUG}`))]);
  if (!content) notFound();
  return <CmsPageBody content={content} h1Override={seo?.h1 || ""} h1Hidden={seoH1Hidden(seo)} enableLightbox />;
}
