import { NextResponse } from "next/server";
import { getAdminContext } from "@/lib/adminContext";
import { canAccessAdminRoute } from "@/lib/permissions";
import { getRedirectMap } from "@/lib/seo/redirectMap";
import { normalizeSeoPath } from "@/lib/seo/seoFields";

/**
 * نگهبانِ سمت‌سرورِ پنل مدیریت (فاز ۴).
 *
 * چرا middleware و نه layout: layout فقط در بارگذاریِ کاملِ صفحه دوباره اجرا
 * می‌شود. در ناوبریِ نرم (soft navigation) فقط segmentِ صفحه روی سرور رندر
 * می‌شود و layout دست‌نخورده می‌ماند — یعنی گیتِ داخلِ layout از کنارِ
 * صفحه‌های server-component رد می‌شد و داده‌شان رندر می‌گشت. middleware روی
 * *هر* درخواست (کامل، RSC و prefetch) اجرا می‌شود، پس تنها نقطه‌ی خفه‌کننده‌ی
 * واقعی است.
 *
 * ⚠️ runtime = nodejs (پایین) — چون اینجا mongoose کوئری می‌زند. نقشِ داخل JWT
 * دیگر ملاک نیست: عضویتِ زنده‌ی Admin + دسترسی مؤثر از دیتابیس خوانده می‌شود.
 * چکِ قدیمیِ `payload.role !== "admin"` حذف شد چون ادمینِ عضویتی (که
 * `User.role` اش «admin» نیست) را کاملاً قفلِ بیرون می‌کرد.
 *
 * گیتِ API ها مستقل است (requireAdminPermission) — این لایه جایگزینِ آن نیست.
 */

/** صفحه‌ی «دسترسی ندارید» — عمداً در ADMIN_ROUTE_PERMISSIONS نیست. */
const DENIED_PATH = "/p-admin/403";

function denied(request, reason) {
  const url = new URL(DENIED_PATH, request.url);
  url.searchParams.set("reason", reason);
  return NextResponse.rewrite(url);
}

/**
 * ریدایرکت‌های پنل سئو روی صفحه‌های عمومی. هر خطایی → صفحه سرو می‌شود (fail-open).
 * query ِ درخواست به مقصد اضافه می‌شود (کنارِ query ِ خودِ مقصد، اگر داشته باشد).
 */
async function seoRedirect(request) {
  try {
    const { pathname, search } = request.nextUrl;
    const hit = (await getRedirectMap()).get(normalizeSeoPath(pathname));
    if (!hit) return NextResponse.next();
    const target = new URL(hit.destination, request.url);
    for (const [key, value] of new URLSearchParams(search)) target.searchParams.append(key, value);
    return NextResponse.redirect(target, hit.type);
  } catch (err) {
    console.error("[seo-redirects] middleware:", err?.message || err);
    return NextResponse.next();
  }
}

const isGated = (pathname) => /^\/p-(?:user|admin)(?:\/|$)/.test(pathname);

export async function middleware(request) {
  const { pathname, search } = request.nextUrl;
  if (!isGated(pathname)) return seoRedirect(request);
  const token = request.cookies.get("accessToken")?.value;

  if (!token) {
    const loginUrl = new URL("/login-register", request.url);
    loginUrl.searchParams.set("callbackUrl", pathname + search);
    return NextResponse.redirect(loginUrl);
  }

  if (pathname.startsWith("/p-admin")) {
    // خودِ صفحه‌ی ۴۰۳ نباید دوباره ارزیابی شود (روتِ ناشناخته → حلقه‌ی rewrite).
    if (pathname === DENIED_PATH) return NextResponse.next();

    const ctx = await getAdminContext({ token });
    if (!ctx) return denied(request, "not-admin");

    if (!canAccessAdminRoute(ctx.permissions, pathname + search)) {
      return denied(request, "forbidden");
    }
  }

  return NextResponse.next();
}

export const config = {
  runtime: "nodejs",
  // دو الگوی اول همان گیتِ قبلیِ /p-user و /p-admin است (همه‌ی زیرمسیرها، حتی
  // فایل‌دار)؛ سومی صفحه‌های عمومی برای ریدایرکت‌های پنل سئو، جز فایل‌ها، _next و API.
  matcher: ["/p-user/:path*", "/p-admin/:path*", "/((?!_next/|api/|.*\\.[a-zA-Z0-9]+$).*)"],
};
