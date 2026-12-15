import PageHeader from "@/components/admin/PageHeader";
import { SeoNav } from "@/components/admin/seo/seoUi";
import SeoHome from "@/components/admin/seo/SeoHome";

export default async function Page() {
  return (
    <div>
      <PageHeader title="سئو" subtitle="تنظیمات سئوی صفحه‌ها، robots.txt، نقشه‌ی سایت و ریدایرکت‌ها" />
      <SeoNav />
      <SeoHome />
    </div>
  );
}
