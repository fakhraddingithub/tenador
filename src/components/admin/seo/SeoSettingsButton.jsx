"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { FiChevronDown, FiSearch } from "react-icons/fi";
import { useAdminPermissions } from "@/components/admin/AdminPermissionProvider";

const panelHref = (path) => `/p-admin/seo/page?url=${encodeURIComponent(path)}`;
const buttonClass =
  "inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-black text-gray-700 transition-colors hover:border-[var(--color-primary)] hover:text-[var(--color-primary)] disabled:cursor-not-allowed disabled:opacity-50";

/**
 * دکمه‌ی «تنظیمات سئو» در فرم‌های ویرایش: لینک به صفحه‌ی همین مورد در پنل سئو.
 * type/id → صفحه‌های عمومیِ واقعیِ مورد (سری یا دسته در هر ورزشی که صفحه دارد یک
 * صفحه دارد). بدونِ دسترسیِ پنل، یا برای موردِ ذخیره‌نشده، چیزی رندر نمی‌شود.
 * path: وقتی آدرس از قبل معلوم است (صفحه‌ی محتوایی، دسته‌ی مقاله) بدونِ پرس‌وجو لینک می‌دهد.
 */
export default function SeoSettingsButton({ type, id, path = "", className = "" }) {
  const { canRoute } = useAdminPermissions();
  const allowed = canRoute("/p-admin/seo/page");
  const [pages, setPages] = useState(null);
  const [open, setOpen] = useState(false);
  const box = useRef(null);

  useEffect(() => {
    if (!allowed || path || !type || !id) return undefined;
    let cancelled = false;
    fetch(`/api/admin/seo/entity-urls?type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}`)
      .then((res) => (res.ok ? res.json() : { pages: [] }))
      .then((data) => !cancelled && setPages(data.pages || []))
      .catch(() => !cancelled && setPages([]));
    return () => {
      cancelled = true;
    };
  }, [allowed, path, type, id]);

  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => !box.current?.contains(event.target) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  if (!allowed) return null;
  if (path) {
    return (
      <Link href={panelHref(path)} className={`${buttonClass} ${className}`}>
        <FiSearch /> تنظیمات سئو
      </Link>
    );
  }
  if (!type || !id) return null;
  if (!pages || pages.length === 0) {
    return (
      <button type="button" disabled className={`${buttonClass} ${className}`} title={pages ? "این مورد هنوز صفحه‌ی عمومی در سایت ندارد" : "در حال بارگذاری"}>
        <FiSearch /> تنظیمات سئو
      </button>
    );
  }
  if (pages.length === 1) {
    return (
      <Link href={panelHref(pages[0].path)} className={`${buttonClass} ${className}`}>
        <FiSearch /> تنظیمات سئو
      </Link>
    );
  }
  return (
    <div ref={box} className={`relative inline-block ${className}`}>
      <button type="button" className={buttonClass} onClick={() => setOpen((value) => !value)} aria-expanded={open}>
        <FiSearch /> تنظیمات سئو ({pages.length.toLocaleString("fa-IR")} صفحه) <FiChevronDown />
      </button>
      {open && (
        <div className="absolute end-0 z-50 mt-1 min-w-64 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-lg">
          {pages.map((page) => (
            <Link key={page.path} href={panelHref(page.path)} className="block px-4 py-2.5 text-sm font-bold text-gray-700 hover:bg-gray-50 hover:text-[var(--color-primary)]">
              {page.label}
              <span className="block text-[11px] text-gray-400 [direction:ltr] text-right">{page.path}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
