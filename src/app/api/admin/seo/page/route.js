import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import requireAdminPermission from "@/lib/requireAdminPermission";
import { purgeSportPagesCdn, revalidateContent } from "@/lib/revalidate";
import { savePanelPage } from "base/services/seoPanel.service";

const STORE_TAGS = { article: ["articles"], articleCategory: ["articles"], event: ["events"] };

// PUT { url, version, seo } — فقط کلیدهای آمده در seo نوشته می‌شوند.
export async function PUT(req) {
  const { actor, denied } = await requireAdminPermission("seo.edit");
  if (denied) return denied;
  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body.url !== "string") return NextResponse.json({ error: "بدنه‌ی درخواست نامعتبر است" }, { status: 400 });
    const result = await savePanelPage({ url: body.url, version: body.version, seo: body.seo, actor: actor?._id });
    if (result.status === 200) {
      revalidateContent(["seo", ...(STORE_TAGS[result.body.page.store.type] || [])]);
      if (result.changed.canonical !== undefined) revalidatePath("/sitemap.xml");
      await purgeSportPagesCdn();
    }
    return NextResponse.json(result.body, { status: result.status });
  } catch (err) {
    console.error("seo page PUT error:", err);
    return NextResponse.json({ error: "خطای سرور" }, { status: 500 });
  }
}
