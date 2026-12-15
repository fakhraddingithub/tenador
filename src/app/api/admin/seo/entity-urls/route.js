import { NextResponse } from "next/server";
import requireAdminPermission from "@/lib/requireAdminPermission";
import { SEO_ENTITY_TYPES, entitySeoPages } from "base/services/seoPanel.service";

// GET ?type=&id= → صفحه‌های عمومیِ یک مورد، برای دکمه‌ی «سئو» در فرم‌های ویرایش.
export async function GET(req) {
  const { denied } = await requireAdminPermission("seo.view");
  if (denied) return denied;
  try {
    const params = new URL(req.url).searchParams;
    const type = params.get("type") || "";
    const id = params.get("id") || "";
    if (!SEO_ENTITY_TYPES.includes(type) || !id) return NextResponse.json({ error: "نوع یا شناسه نامعتبر است" }, { status: 400 });
    return NextResponse.json({ pages: await entitySeoPages(type, id) });
  } catch (err) {
    console.error("seo entity-urls error:", err);
    return NextResponse.json({ error: "خطای سرور" }, { status: 500 });
  }
}
