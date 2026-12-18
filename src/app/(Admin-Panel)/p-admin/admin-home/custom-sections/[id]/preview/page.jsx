import { notFound } from "next/navigation";
import { isValidObjectId } from "mongoose";
import connectToDB from "base/configs/db";
import HomeCustomSection from "base/models/HomeCustomSection";
import { getAdminContext } from "@/lib/adminContext";
import { canAccessAdminRoute } from "@/lib/permissions";
import { resolveArticleEntities } from "base/services/publicArticle.service";
import MiniArticlePreview from "@/components/admin/articles/MiniArticlePreview";
import { HOME_CUSTOM_SECTION_SLOTS } from "@/lib/homeCustomSections";

export const metadata = { title: "پیش‌نمایش سکشن کاستوم | پنل تنادور" };

export default async function AdminHomeCustomSectionPreviewPage({ params }) {
  const ctx = await getAdminContext();
  if (!ctx?.can("homeCustomSections.view")) notFound();
  const { id } = await params;
  if (!isValidObjectId(id)) notFound();

  await connectToDB();
  const section = await HomeCustomSection.findById(id).lean();
  if (!section) notFound();

  const blocks = section.blocks || [];
  const entities = blocks.length ? await resolveArticleEntities({ blocks }) : null;
  const plain = (value) => JSON.parse(JSON.stringify(value ?? null));
  const canEdit = canAccessAdminRoute(ctx?.permissions || [], "/p-admin/admin-home/custom-sections/[id]");
  const slot = HOME_CUSTOM_SECTION_SLOTS.find((item) => item.key === section.position);

  return (
    <MiniArticlePreview
      title={`پیش‌نمایش سکشن «${section.name}»`}
      note={`${slot?.label || ""} · ${section.enabled ? "نمایش در سایت" : "غیرفعال (پیش‌نویس)"}`}
      editHref={canEdit ? `/p-admin/admin-home/custom-sections/${id}` : null}
      liveHref={section.enabled && blocks.length ? "/" : null}
      canEdit={canEdit}
      blocks={plain(blocks)}
      entities={plain(entities)}
      endpoint={{ url: `/api/admin/home-custom-sections/${id}`, method: "PUT", key: "blocks" }}
    />
  );
}
