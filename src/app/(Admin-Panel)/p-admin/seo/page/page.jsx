import PageHeader from "@/components/admin/PageHeader";
import { SeoNav } from "@/components/admin/seo/seoUi";
import SeoPageEditor from "@/components/admin/seo/SeoPageEditor";

export default async function Page({ searchParams }) {
  const { url = "" } = await searchParams;
  return (
    <div>
      <PageHeader title="سئوی صفحه" subtitle="عنوان، توضیحات، H1، کنونیکال، متن معرفی و alt تصاویرِ یک صفحه" />
      <SeoNav />
      <SeoPageEditor key={String(url)} url={typeof url === "string" ? url : ""} />
    </div>
  );
}
