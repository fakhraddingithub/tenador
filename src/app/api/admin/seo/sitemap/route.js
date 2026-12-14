import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import requireAdminPermission from "@/lib/requireAdminPermission";
import { revalidateContent } from "@/lib/revalidate";
import { readSeoSettingFresh, saveSeoSetting } from "base/services/seo.service";
import { SITEMAP_SETTING_KEY, SITEMAP_TYPES, SITEMAP_TYPE_LABELS, normalizeSitemapSettings } from "@/lib/seo/sitemapSettings";

const state = ({ value, updatedAt }) => ({
  settings: normalizeSitemapSettings(value),
  types: SITEMAP_TYPES.map((key) => ({ key, label: SITEMAP_TYPE_LABELS[key] || key })),
  version: updatedAt || "",
});

export async function GET() {
  const { denied } = await requireAdminPermission("seo.technical", { audit: false });
  if (denied) return denied;
  try {
    return NextResponse.json(state(await readSeoSettingFresh(SITEMAP_SETTING_KEY)));
  } catch (err) {
    console.error("seo sitemap GET error:", err);
    return NextResponse.json({ error: "خطای سرور" }, { status: 500 });
  }
}

export async function PUT(req) {
  const { denied } = await requireAdminPermission("seo.technical");
  if (denied) return denied;
  try {
    const body = await req.json().catch(() => null);
    const current = await readSeoSettingFresh(SITEMAP_SETTING_KEY);
    if (String(body?.version ?? "") !== (current.updatedAt || "")) {
      return NextResponse.json({ error: "تنظیمات نقشه‌ی سایت از وقتی باز کردید تغییر کرده است. دوباره بارگذاری کنید.", ...state(current) }, { status: 409 });
    }
    const saved = await saveSeoSetting(SITEMAP_SETTING_KEY, normalizeSitemapSettings(body?.settings));
    revalidateContent(["seo"]);
    revalidatePath("/sitemap.xml");
    return NextResponse.json(state(saved));
  } catch (err) {
    console.error("seo sitemap PUT error:", err);
    return NextResponse.json({ error: "خطای سرور" }, { status: 500 });
  }
}
