"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AdminLoader from "@/components/admin/AdminLoader";
import { SEO_KIND_LABELS } from "@/lib/seo/seoKeys";
import { UrlSearch } from "./SeoPageEditor";
import { Card, inputClass, requestJson } from "./seoUi";

const panelHref = (path) => `/p-admin/seo/page?url=${encodeURIComponent(path)}`;

export default function SeoHome() {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      requestJson(`/api/admin/seo/pages?q=${encodeURIComponent(q)}&kind=${encodeURIComponent(kind)}`)
        .then((result) => !cancelled && (setData(result), setError("")))
        .catch((err) => !cancelled && setError(err.message));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q, kind]);

  return (
    <div className="space-y-5">
      <Card title="تنظیم سئوی یک صفحه" hint="آدرسِ هر صفحه‌ی عمومیِ سایت را وارد کنید: ورزش، دسته، برند، سری، محصول، دست دوم، کالکشن، ورزشکار، مقاله، صفحه‌های ثابت و محتوایی.">
        <UrlSearch />
      </Card>

      <Card title="صفحه‌های تنظیم‌شده" hint="صفحه‌هایی که در این پنل تنظیمی دارند. سئوی مقاله‌ها و دسته‌های مقاله روی خودشان ذخیره می‌شود؛ آن‌ها را با آدرس جست‌وجو کنید.">
        <div className="flex flex-wrap gap-2">
          <input className={`${inputClass} min-w-56 flex-1`} value={q} onChange={(event) => setQ(event.target.value)} placeholder="جست‌وجو در آدرس‌ها" />
          <select className={`${inputClass} w-auto`} value={kind} onChange={(event) => setKind(event.target.value)}>
            <option value="">همه‌ی نوع‌ها</option>
            {Object.entries(SEO_KIND_LABELS).filter(([key]) => key !== "article" && key !== "articleCategory").map(([key, label]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </select>
        </div>
        {error && <p className="text-sm font-bold text-red-600">{error}</p>}
        {!data && !error && <AdminLoader />}
        {data && (data.items.length === 0 ? (
          <p className="py-6 text-center text-sm font-bold text-gray-400">صفحه‌ای پیدا نشد.</p>
        ) : (
          <div className="divide-y divide-gray-100">
            {data.items.map((item) => (
              <Link key={item.key} href={panelHref(item.path)} className="flex flex-wrap items-center justify-between gap-2 py-3 hover:bg-gray-50">
                <span className="min-w-0">
                  <span className="block truncate text-sm font-black text-gray-800 [direction:ltr] text-right">{item.path || item.key}</span>
                  <span className="block truncate text-xs font-bold text-gray-400">{item.title || item.h1 || item.description || "—"}</span>
                </span>
                <span className="rounded-lg bg-gray-100 px-2 py-1 text-[11px] font-black text-gray-500">{SEO_KIND_LABELS[item.kind] || item.kind}</span>
              </Link>
            ))}
          </div>
        ))}
        {data && data.total > data.items.length && <p className="text-xs font-bold text-gray-400">{data.items.length.toLocaleString("fa-IR")} از {data.total.toLocaleString("fa-IR")} — برای دیدنِ بقیه جست‌وجو کنید.</p>}
      </Card>
    </div>
  );
}
