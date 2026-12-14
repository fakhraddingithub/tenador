import { NextResponse } from "next/server";
import requireAdminPermission from "@/lib/requireAdminPermission";
import { revalidateContent } from "@/lib/revalidate";
import { readSeoSettingFresh, saveSeoSetting } from "base/services/seo.service";
import { DEFAULT_ROBOTS_TXT, ROBOTS_SETTING_KEY, validateRobotsTxt } from "@/lib/seo/robotsTxt";

const state = ({ value, updatedAt }) => ({
  text: typeof value === "string" && value ? value : DEFAULT_ROBOTS_TXT,
  isDefault: !(typeof value === "string" && value),
  defaultText: DEFAULT_ROBOTS_TXT,
  version: updatedAt || "",
});

export async function GET() {
  const { denied } = await requireAdminPermission("seo.technical", { audit: false });
  if (denied) return denied;
  try {
    return NextResponse.json(state(await readSeoSettingFresh(ROBOTS_SETTING_KEY)));
  } catch (err) {
    console.error("seo robots GET error:", err);
    return NextResponse.json({ error: "خطای سرور" }, { status: 500 });
  }
}

export async function PUT(req) {
  const { denied } = await requireAdminPermission("seo.technical");
  if (denied) return denied;
  try {
    const body = await req.json().catch(() => null);
    const current = await readSeoSettingFresh(ROBOTS_SETTING_KEY);
    if (String(body?.version ?? "") !== (current.updatedAt || "")) {
      return NextResponse.json({ error: "robots.txt از وقتی باز کردید تغییر کرده است. دوباره بارگذاری کنید.", ...state(current) }, { status: 409 });
    }
    const { text, errors, warnings } = validateRobotsTxt(body?.text);
    if (errors.length) return NextResponse.json({ error: errors[0], errors, warnings }, { status: 400 });
    const saved = await saveSeoSetting(ROBOTS_SETTING_KEY, text);
    revalidateContent(["seo"]);
    return NextResponse.json({ ...state(saved), warnings });
  } catch (err) {
    console.error("seo robots PUT error:", err);
    return NextResponse.json({ error: "خطای سرور" }, { status: 500 });
  }
}

// بازگشت به robots.txt ِ پیش‌فرض.
export async function DELETE() {
  const { denied } = await requireAdminPermission("seo.technical");
  if (denied) return denied;
  try {
    const saved = await saveSeoSetting(ROBOTS_SETTING_KEY, null);
    revalidateContent(["seo"]);
    return NextResponse.json(state(saved));
  } catch (err) {
    console.error("seo robots DELETE error:", err);
    return NextResponse.json({ error: "خطای سرور" }, { status: 500 });
  }
}
