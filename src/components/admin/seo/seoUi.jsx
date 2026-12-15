"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import Swal from "sweetalert2";
import { useAdminPermissions } from "@/components/admin/AdminPermissionProvider";

export const inputClass =
  "w-full rounded-xl border-2 border-gray-100 bg-gray-50 px-3 py-2 text-sm font-bold text-gray-800 outline-none transition-all focus:border-[var(--color-primary)] focus:bg-white focus:ring-4 focus:ring-[var(--color-primary)]/10 disabled:opacity-70";
export const ltrInputClass = `${inputClass} [direction:ltr] [unicode-bidi:plaintext] text-left`;

export function Card({ title, hint, actions = null, children }) {
  return (
    <section className="overflow-hidden rounded-2xl border bg-white shadow-sm" style={{ borderColor: "#e8e4df" }}>
      <div className="h-1 w-full bg-[var(--color-primary)]" />
      <div className="space-y-4 p-5">
        {(title || actions) && (
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              {title && <h2 className="text-sm font-black text-gray-800">{title}</h2>}
              {hint && <p className="mt-0.5 text-[11px] font-bold leading-5 text-gray-400">{hint}</p>}
            </div>
            {actions}
          </div>
        )}
        {children}
      </div>
    </section>
  );
}

export function FieldError({ message }) {
  return message ? <p className="mt-1 text-xs font-bold text-red-600">{message}</p> : null;
}

const NAV = [
  { href: "/p-admin/seo", title: "صفحه‌ها" },
  { href: "/p-admin/seo/redirects", title: "ریدایرکت‌ها" },
  { href: "/p-admin/seo/sitemap", title: "نقشه‌ی سایت" },
  { href: "/p-admin/seo/robots", title: "robots.txt" },
];

/** تب‌های بالای بخش سئو؛ فقط آن‌هایی که ادمین اجازه‌ی بازکردنشان را دارد. */
export function SeoNav() {
  const pathname = usePathname();
  const { canRoute } = useAdminPermissions();
  const items = NAV.filter((item) => canRoute(item.href));
  if (items.length < 2) return null;
  return (
    <nav className="mb-5 flex flex-wrap gap-2">
      {items.map((item) => {
        const active = item.href === "/p-admin/seo" ? pathname === "/p-admin/seo" || pathname === "/p-admin/seo/page" : pathname.startsWith(item.href);
        return (
          <Link key={item.href} href={item.href} className={`rounded-xl px-4 py-2 text-sm font-black transition-colors ${active ? "bg-[var(--color-primary)] text-white" : "bg-white text-gray-600 hover:text-[var(--color-primary)]"}`}>
            {item.title}
          </Link>
        );
      })}
    </nav>
  );
}

/** هشدارِ مرورگر هنگامِ ترکِ صفحه با تغییرِ ذخیره‌نشده. */
export function useLeaveGuard(dirty) {
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
}

/** درخواستِ JSON؛ پاسخِ ناموفق → Error با status و بدنه. */
export async function requestJson(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: options.body ? { "Content-Type": "application/json" } : undefined,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(data.error || "خطای سرور");
    error.status = res.status;
    error.data = data;
    throw error;
  }
  return data;
}

/** تأییدِ یک کارِ غیرحذفی (confirmDelete دکمه‌ی «حذف کن» دارد). */
export async function confirmAction(title, text, confirmButtonText) {
  const result = await Swal.fire({
    title, text, icon: "warning", showCancelButton: true, reverseButtons: true,
    confirmButtonText, cancelButtonText: "انصراف", confirmButtonColor: "#aa4725", cancelButtonColor: "#6b7280",
  });
  return result.isConfirmed;
}
