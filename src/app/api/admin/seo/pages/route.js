import { NextResponse } from "next/server";
import requireAdminPermission from "@/lib/requireAdminPermission";
import { listSeoPages } from "base/services/seo.service";

// فهرستِ صفحه‌هایی که در پنل تنظیم شده‌اند (SeoPage). سئوی مقاله‌ها روی خودِ مقاله است.
export async function GET(req) {
  const { denied } = await requireAdminPermission("seo.view");
  if (denied) return denied;
  try {
    const params = new URL(req.url).searchParams;
    return NextResponse.json(await listSeoPages({ q: params.get("q") || "", kind: params.get("kind") || "", page: params.get("page") || 1 }));
  } catch (err) {
    console.error("seo pages GET error:", err);
    return NextResponse.json({ error: "خطای سرور" }, { status: 500 });
  }
}
