import { notFound } from "next/navigation";
import PageEditor from "@/components/admin/pages/PageEditor";
import { PAGE_SLUGS } from "@/lib/pageDefaults";
import SeoSettingsButton from "@/components/admin/seo/SeoSettingsButton";

export const metadata = {
  title: "ویرایش صفحه | پنل تنادور",
};

export default async function AdminPageEditorPage({ params }) {
  const { slug } = await params;
  if (!PAGE_SLUGS.includes(slug)) notFound();
  return (
    <>
      <div className="mb-3 flex justify-end">
        <SeoSettingsButton path={`/${slug}`} />
      </div>
      <PageEditor slug={slug} />
    </>
  );
}
