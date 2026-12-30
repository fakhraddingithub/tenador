import { notFound } from "next/navigation";
import { getAdminContext } from "@/lib/adminContext";
import { readDiscountsPage } from "base/services/discountsPage.service";
import { resolveArticleEntities } from "base/services/publicArticle.service";
import MiniArticlePreview from "@/components/admin/articles/MiniArticlePreview";

export const metadata = { title: "پیش‌نمایش مینی‌مقاله صفحه تخفیف‌ها | پنل تنادور" };

export default async function DiscountsMiniArticlePreviewPage() {
  const ctx = await getAdminContext();
  if (!ctx?.can("discountsPage.view")) notFound();
  const settings = await readDiscountsPage();
  const canEdit = ctx.can("discountsPage.edit");

  const sections = await Promise.all(
    [["blocks", "مینی‌مقاله بالای صفحه"], ["blocksBottom", "مینی‌مقاله پایین صفحه"]].map(async ([key, label]) => ({
      key,
      label,
      blocks: settings[key],
      entities: settings[key].length ? JSON.parse(JSON.stringify(await resolveArticleEntities({ blocks: settings[key] }))) : null,
      endpoint: { url: "/api/admin/discounts-page", method: "PUT", key },
    })),
  );

  return (
    <MiniArticlePreview
      title="پیش‌نمایش مینی‌مقاله صفحه تخفیف‌ها"
      note="بالا و پایینِ فهرستِ محصولات، به همان ترتیبی که روی سایت دیده می‌شود."
      editHref={canEdit ? "/p-admin/admin-pages/discounts/mini-article" : null}
      liveHref="/discounts"
      canEdit={canEdit}
      sections={sections}
    />
  );
}
