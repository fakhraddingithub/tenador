import LimitedEditionForm from '@/components/admin/LimitedEditionForm';
import SeoSettingsButton from "@/components/admin/seo/SeoSettingsButton";

export default async function EditLimitedEditionPage({ params }) {
  const { brandId, limitedEditionId } = await params;

  return (
    <>
      <div className="mx-auto mb-3 flex w-full max-w-7xl justify-end">
        <SeoSettingsButton type="limitedEdition" id={limitedEditionId} />
      </div>
      <LimitedEditionForm brandId={brandId} limitedEditionId={limitedEditionId} />
    </>
  );
}
