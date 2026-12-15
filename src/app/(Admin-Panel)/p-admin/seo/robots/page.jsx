import PageHeader from "@/components/admin/PageHeader";
import { SeoNav } from "@/components/admin/seo/seoUi";
import RobotsEditor from "@/components/admin/seo/RobotsEditor";

export default async function Page() {
  return (
    <div>
      <PageHeader title="robots.txt" subtitle="قوانینِ خزنده‌ها؛ خطِ Sitemap الزامی است" />
      <SeoNav />
      <RobotsEditor />
    </div>
  );
}
