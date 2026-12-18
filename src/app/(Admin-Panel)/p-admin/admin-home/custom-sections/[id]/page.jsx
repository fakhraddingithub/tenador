import HomeCustomSectionEditor from "@/components/admin/home/HomeCustomSectionEditor";

export const metadata = { title: "ویرایش سکشن کاستوم | پنل تنادور" };

export default async function AdminHomeCustomSectionEditPage({ params }) {
  const { id } = await params;
  return <HomeCustomSectionEditor id={id} />;
}
