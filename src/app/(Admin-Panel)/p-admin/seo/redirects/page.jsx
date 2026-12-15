import PageHeader from "@/components/admin/PageHeader";
import { SeoNav } from "@/components/admin/seo/seoUi";
import RedirectsManager from "@/components/admin/seo/RedirectsManager";

export default async function Page() {
  return (
    <div>
      <PageHeader title="ریدایرکت‌ها" subtitle="ریدایرکت ۳۰۱ و ۳۰۲ برای صفحه‌های عمومی" />
      <SeoNav />
      <RedirectsManager />
    </div>
  );
}
