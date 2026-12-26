"use client";

/**
 * تبِ «انتخاب محصول» در صفحه‌ی قانونِ تخفیف: همان فهرستِ قانون‌های کالکشن (بدونِ
 * شامل/استثنا) و زیرش کارتِ همه‌ی محصولاتِ منطبق، با قیمتِ پس از همین تخفیف. ✕ روی کارت
 * محصول را از تخفیف بیرون می‌گذارد (excludedIds) و ↺ برمی‌گرداند.
 */
import { useEffect, useState } from "react";
import ProductRulesEditor, { MatchedProductCard, excludedLast, toggleId } from "@/components/admin/productSelection/ProductRulesEditor";
import { completeRules } from "@/lib/productSelectionRules";
import { eurToToman, formatToman } from "@/lib/currency";
import { matchesSearch } from "@/lib/search";

/** محصولاتِ منطبق با قانون‌های کامل؛ با هر تغییر دوباره (با مکث) از سرور خوانده می‌شود. */
export function useMatchedProducts(rules, enabled) {
  const [state, setState] = useState({ key: "", items: [], rate: 0, error: false });
  const key = enabled ? JSON.stringify(completeRules(rules)) : "[]";

  useEffect(() => {
    if (key === "[]") return undefined;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/admin/events/preview-products", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ productSelection: { rules: JSON.parse(key), limit: 0 } }),
          signal: controller.signal,
        });
        if (!res.ok) throw new Error();
        const data = await res.json();
        setState({ key, items: data.products || [], rate: data.rate || 0, error: false });
      } catch {
        if (!controller.signal.aborted) setState((prev) => ({ ...prev, key, error: true }));
      }
    }, 500);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key]);

  if (key === "[]") return { items: [], rate: 0, loading: false, error: false };
  return { ...state, loading: state.key !== key };
}

/** همان محاسبه‌ی priceEngine برای یک قانون؛ null تا وقتی مقدارِ تخفیف وارد نشده. */
function priceAfter(base, discount, rate) {
  const value = Number(discount.value);
  if (!base || !(value > 0)) return null;
  const off = discount.kind === "percent"
    ? Math.min(Math.floor(base * (Math.min(value, 100) / 100)), Number(discount.maxAmount) || Infinity)
    : eurToToman(value, rate);
  return base - Math.min(off, base);
}

export default function DiscountProductsTab({ selection, onChange, discount, matched, error }) {
  const [query, setQuery] = useState("");
  const { rules, excludedIds } = selection;
  const { items, rate, loading } = matched;

  // محصولی که دوباره دستی انتخاب شود، دیگر «حذف‌شده» نیست.
  const changeRules = (next) => {
    const manual = (list) => list.filter((rule) => rule.type === "manual").flatMap((rule) => rule.value || []);
    const before = manual(rules);
    const added = manual(next).filter((id) => !before.includes(id));
    onChange({ rules: next, excludedIds: excludedIds.filter((id) => !added.includes(id)) });
  };

  const removed = items.filter((p) => excludedIds.includes(String(p._id))).length;
  const visible = excludedLast(items.filter((p) => matchesSearch(query, p.name)), excludedIds);

  return (
    <div className="space-y-6">
      {error && <p role="alert" className="text-xs font-bold text-red-600">{error}</p>}
      <ProductRulesEditor
        rules={rules}
        onChange={changeRules}
        newRuleType="manual"
        emptyText="هنوز محصولی انتخاب نشده — با «افزودن قانون» محصول، دسته، برند، رنگ و… اضافه کنید"
      />

      <div className="border-t border-gray-100 pt-5">
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <p className="text-sm font-black text-gray-700">محصولات این تخفیف</p>
          <span className="text-xs font-bold text-gray-400" aria-live="polite">
            {loading
              ? "در حال بررسی…"
              : `${formatToman(items.length - removed)} محصول${removed ? ` — ${formatToman(removed)} حذف‌شده` : ""}`}
          </span>
          {removed > 0 && (
            <button type="button" onClick={() => onChange({ rules, excludedIds: [] })} className="text-xs font-black text-[var(--color-primary)] hover:underline">
              بازگرداندن همه
            </button>
          )}
          {items.length > 12 && (
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="جستجو بین محصولات انتخاب‌شده"
              aria-label="جستجو بین محصولات انتخاب‌شده"
              className="be-input ms-auto w-full sm:w-64"
            />
          )}
        </div>

        {matched.error && <p role="alert" className="text-xs font-bold text-red-600">دریافت محصولات ناموفق بود؛ یکی از قانون‌ها را تغییر دهید یا صفحه را دوباره باز کنید.</p>}
        {!matched.error && !loading && items.length === 0 && (
          <p className="rounded-xl bg-gray-50 py-8 text-center text-xs font-bold text-gray-400">
            {completeRules(rules).length ? "هیچ محصول فعالی با این قوانین یافت نشد" : "با انتخاب مقدار قانون‌ها، کارت محصولات اینجا دیده می‌شود"}
          </p>
        )}
        {visible.length > 0 && (
          <div className={`grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 2xl:grid-cols-6 transition-opacity ${loading ? "opacity-60" : ""}`}>
            {visible.map((product) => {
              const after = priceAfter(product.basePriceToman, discount, rate);
              return (
                <MatchedProductCard
                  key={product._id}
                  product={product}
                  excluded={excludedIds.includes(String(product._id))}
                  onToggle={(id) => onChange({ rules, excludedIds: toggleId(excludedIds, id) })}
                >
                  <p className="mt-1 flex w-full flex-wrap items-baseline justify-center gap-x-1.5 text-[11px] font-black text-[var(--color-primary)]">
                    {after !== null && <del className="text-[10px] font-bold text-gray-400">{formatToman(product.basePriceToman)}</del>}
                    <span>{formatToman(after ?? product.basePriceToman ?? 0)} تومان</span>
                  </p>
                </MatchedProductCard>
              );
            })}
          </div>
        )}
        {items.length > 0 && visible.length === 0 && <p className="py-6 text-center text-xs font-bold text-gray-400">محصولی با این نام در این تخفیف نیست</p>}
      </div>
    </div>
  );
}
