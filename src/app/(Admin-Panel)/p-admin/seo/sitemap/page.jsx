import PageHeader from "@/components/admin/PageHeader";
import { SeoNav } from "@/components/admin/seo/seoUi";
import SitemapSettings from "@/components/admin/seo/SitemapSettings";

export default async function Page() {
  return (
    <div>
      <PageHeader title="نقشه‌ی سایت" subtitle="نوع صفحه‌ها و آدرس‌هایی که در sitemap.xml می‌آیند" />
      <SeoNav />
      <SitemapSettings />
    </div>
  );
}
