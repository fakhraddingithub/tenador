import SerieEditPage from "@/components/admin/SerieEditForm";
import SeoSettingsButton from "@/components/admin/seo/SeoSettingsButton";

export default async function Page({ params }) {
    const { serieId, brandId } = await params

    return (
        <>
            <div className="mx-auto mb-3 flex w-full max-w-7xl justify-end">
                <SeoSettingsButton type="serie" id={serieId} />
            </div>
            <div className="flex justify-center">
                <SerieEditPage brandId={brandId} id={serieId} />
            </div>
        </>
    );
}