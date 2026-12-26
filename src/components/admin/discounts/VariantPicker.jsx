"use client";

import { useState } from "react";
import useSWR from "swr";
import EventEntityPicker from "@/components/admin/events/EventEntityPicker";

/** انتخابِ واریانت: اول محصول جستجو می‌شود، بعد واریانت‌های همان محصول تیک می‌خورند. */
export default function VariantPicker({ value, onChange }) {
  const [productId, setProductId] = useState("");
  const { data: chosen } = useSWR(value.length ? `/api/admin/discounts/search?type=variant&ids=${value.join(",")}` : null);
  const { data: options, isLoading } = useSWR(productId ? `/api/admin/discounts/search?type=variant&productId=${productId}` : null);
  const labels = new Map((chosen?.items || []).map((item) => [String(item._id), item.label]));
  const toggle = (id) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);

  return (
    <div className="space-y-3">
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {value.map((id) => (
            <span key={id} className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-primary)]/30 bg-[var(--color-primary)]/10 px-2.5 py-1 text-xs font-bold text-[var(--color-primary)]">
              {labels.get(id) || "…"}
              <button type="button" onClick={() => toggle(id)} aria-label={`حذف ${labels.get(id) || "واریانت"}`} className="font-black leading-none opacity-60 hover:opacity-100">×</button>
            </span>
          ))}
        </div>
      )}
      <EventEntityPicker
        searchType="product"
        value={productId ? [productId] : []}
        onChange={(ids) => setProductId(ids.at(-1) || "")}
        placeholder="اول محصول را جستجو کنید، بعد واریانت‌هایش را تیک بزنید"
      />
      {productId && (
        <div className="be-well max-h-56 space-y-1 overflow-y-auto">
          {isLoading && <p className="p-2 text-xs text-gray-400">در حال بارگذاری…</p>}
          {!isLoading && !options?.items?.length && <p className="p-2 text-xs text-gray-400">این محصول واریانتی ندارد</p>}
          {!isLoading && options?.items?.map((item) => (
            <label key={item._id} className="flex cursor-pointer items-center gap-2 rounded-md bg-white px-3 py-2 text-xs font-bold text-gray-700">
              <input type="checkbox" className="be-select" checked={value.includes(String(item._id))} onChange={() => toggle(String(item._id))} />
              {item.label}
              <span className="ms-auto font-medium text-gray-400">{item.sub}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
