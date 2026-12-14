import { NextResponse } from "next/server";
import requireAdminPermission from "@/lib/requireAdminPermission";
import { readPanelPage } from "base/services/seoPanel.service";

// GET ?url= → صفحه (کلید، نوع، تصویرها…)، مقادیرِ ذخیره‌شده و نسخه.
export async function GET(req) {
  const { denied } = await requireAdminPermission("seo.view");
  if (denied) return denied;
  try {
    const url = new URL(req.url).searchParams.get("url")?.trim() || "";
    if (!url) return NextResponse.json({ error: "آدرس صفحه را وارد کنید." }, { status: 400 });
    const result = await readPanelPage(url);
    if (!result) return NextResponse.json({ error: "این آدرس صفحه‌ی عمومیِ قابلِ تنظیم نیست." }, { status: 404 });
    return NextResponse.json(result);
  } catch (err) {
    console.error("seo resolve error:", err);
    return NextResponse.json({ error: "خطای سرور" }, { status: 500 });
  }
}
