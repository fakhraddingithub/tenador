import { NextResponse } from "next/server";
import requireAdminPermission from "@/lib/requireAdminPermission";
import { listSeoPages } from "base/services/seo.service";
import { currentSeoPath } from "base/services/seoPanel.service";

// فهرستِ صفحه‌هایی که در پنل تنظیم شده‌اند (SeoPage). سئوی مقاله‌ها روی خودِ مقاله است.
export async function GET(req) {
  const { denied } = await requireAdminPermission("seo.view");
  if (denied) return denied;
  try {
    const params = new URL(req.url).searchParams;
    const list = await listSeoPages({ q: params.get("q") || "", kind: params.get("kind") || "", page: params.get("page") || 1 });
    // ponytail: یک resolve برای هر ردیف (حداکثر ۵۰)؛ اگر فهرست کند شد، path را هنگامِ تغییرِ اسلاگ به‌روز کنید.
    const items = await Promise.all(list.items.map(async (item) => ({ ...item, path: await currentSeoPath(item.key, item.path) })));
    return NextResponse.json({ ...list, items });
  } catch (err) {
    console.error("seo pages GET error:", err);
    return NextResponse.json({ error: "خطای سرور" }, { status: 500 });
  }
}
