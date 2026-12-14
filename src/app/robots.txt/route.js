import { getSeoSetting } from "base/services/seo.service";
import { DEFAULT_ROBOTS_TXT, ROBOTS_SETTING_KEY } from "@/lib/seo/robotsTxt";

// متنِ پنل سئو، وگرنه پیش‌فرض (همان خروجیِ قبلیِ robots.js). خواندن با unstable_cache و
// تگِ seo است، پس ذخیره در پنل بلافاصله اعمال می‌شود؛ خطای دیتابیس → پیش‌فرض، هرگز ۵۰۰.
export const dynamic = "force-dynamic";

export async function GET() {
  const stored = await getSeoSetting(ROBOTS_SETTING_KEY);
  const text = typeof stored === "string" && stored.trim() ? stored : DEFAULT_ROBOTS_TXT;
  return new Response(text, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=0, must-revalidate" },
  });
}
