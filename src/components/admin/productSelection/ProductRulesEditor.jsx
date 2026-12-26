"use client";

/**
 * فهرستِ «قوانین انتخاب محصول» — همان فرم در کالکشن‌ها (EventForm) و قوانینِ تخفیف.
 *
 * withOperator فقط برای کالکشن است: دراپ‌داونِ «شامل / استثنا». در تخفیف همه‌ی قانون‌ها
 * اضافه‌کننده‌اند و محصولِ ناخواسته از خودِ کارت‌ها حذف می‌شود. نوع‌ها و مقدارِ خالیِ هر
 * نوع در src/lib/productSelectionRules.js است.
 */
import { useEffect, useState } from "react";
import EventEntityPicker from "@/components/admin/events/EventEntityPicker";
import DiscountRulePicker from "@/components/admin/events/DiscountRulePicker";
import AttributeFilters from "@/components/features/filters/AttributeFilters";
import { PRODUCT_RULES, emptyRuleValue } from "@/lib/productSelectionRules";

export function Input({ className = "", ...props }) {
  return (
    <input
      className={`w-full px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-[var(--radius)] text-sm font-bold focus:outline-none focus:border-[var(--color-primary)] transition-all ${className}`}
      {...props}
    />
  );
}

export function Select({ className = "", children, ...props }) {
  return (
    <div className={`relative ${className}`}>
      <select
        className="appearance-none w-full pr-4 pl-9 py-2.5 bg-gray-50 border border-gray-200 rounded-[var(--radius)] text-sm font-bold focus:outline-none focus:border-[var(--color-primary)] transition-all"
        {...props}
      >
        {children}
      </select>
      <svg
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={2.5}
        aria-hidden="true"
      >
        <path strokeLinecap="round" d="M19 9l-7 7-7-7" />
      </svg>
    </div>
  );
}

/** یک محصولِ منطبق در پیش‌نمایش. excluded = حذف‌شده توسطِ ادمین (کم‌رنگ، قابلِ بازگشت). */
export function MatchedProductCard({ product, excluded, onToggle, children = null }) {
  return (
    <div
      className={`relative bg-white rounded-lg border p-1.5 flex flex-col items-center text-center transition-opacity ${
        excluded ? "border-red-100 opacity-40" : "border-gray-100"
      }`}
      title={product.name}
    >
      <button
        type="button"
        onClick={() => onToggle(String(product._id))}
        className={`absolute top-1 right-1 z-10 w-6 h-6 flex items-center justify-center rounded-full text-[10px] font-black shadow-sm transition-all ${
          excluded ? "bg-gray-200 text-gray-600 hover:bg-gray-300" : "bg-red-500 text-white hover:bg-red-600"
        }`}
        aria-label={`${excluded ? "بازگرداندن" : "حذف"} ${product.name}`}
        title={excluded ? "بازگرداندن" : "حذف از نتایج"}
      >
        {excluded ? "↺" : "✕"}
      </button>
      <div className="w-full aspect-square rounded-md overflow-hidden bg-gray-50 flex items-center justify-center">
        {product.mainImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={product.mainImage} alt="" loading="lazy" className="w-full h-full object-contain" />
        ) : (
          <span className="text-gray-200 text-lg">▪</span>
        )}
      </div>
      <p className="text-[9px] font-bold text-gray-500 mt-1 line-clamp-1 w-full">{product.name}</p>
      {children}
    </div>
  );
}

/** حذف‌شده‌ها دیده می‌شوند ولی به انتهای فهرست می‌روند؛ sort پایدار است و ترتیبِ بقیه می‌ماند. */
export const excludedLast = (items, excludedIds) =>
  [...items].sort((a, b) => excludedIds.includes(String(a._id)) - excludedIds.includes(String(b._id)));

export const toggleId = (ids, id) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);

// "By Color" rule input — pick a target color + perceptual match thresholds.
// Matching is HSL hue-based on the backend (groups all shades of a color); the
// product count is shown by the shared live preview below the rules list.
const isValidHex = (hex) => typeof hex === "string" && /^#[0-9A-Fa-f]{6}$/.test(hex);

function ColorRuleInput({ value, onChange }) {
  const v = value && typeof value === "object" ? value : emptyRuleValue("color");
  const set = (patch) => onChange({ ...emptyRuleValue("color"), ...v, ...patch });
  const hex = isValidHex(v.hex) ? v.hex : "#ff0080";
  const excludedIds = Array.isArray(v.excludedIds) ? v.excludedIds : [];

  // Per-rule preview: resolve the products matching ONLY this color so the admin
  // can review them and remove individual products before confirming. We send
  // just the hex (no excludedIds) so removed products stay visible (dimmed) and
  // can be restored. Debounced on the picked color.
  const [matches, setMatches] = useState({ loading: false, items: null });
  // Collapsed by default — a colour can match hundreds of products and the grid
  // would otherwise swallow the whole rules section.
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!isValidHex(hex)) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      setMatches((m) => ({ ...m, loading: true }));
      try {
        const res = await fetch("/api/admin/events/preview-products", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            productSelection: {
              rules: [{ type: "color", operator: "include", value: { hex } }],
              // 0 = بدون سقف — همهٔ محصولاتِ منطبق باید برای بازبینی دیده شوند
              limit: 0,
            },
          }),
        });
        const data = await res.json();
        if (!cancelled) setMatches({ loading: false, items: data.products || [] });
      } catch {
        if (!cancelled) setMatches({ loading: false, items: [] });
      }
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [hex]);

  const items = excludedLast(matches.items || [], excludedIds);
  const remaining = items.filter((p) => !excludedIds.includes(String(p._id))).length;

  return (
    <div className="space-y-4 bg-white rounded-lg border border-gray-100 p-4">
      {/* Target color — the only control the admin sets */}
      <div className="flex items-center gap-3">
        <input
          type="color"
          value={hex}
          onChange={(e) => set({ hex: e.target.value })}
          className="w-12 h-10 p-1 border rounded bg-white cursor-pointer shadow-sm shrink-0"
          aria-label="رنگ هدف"
        />
        <Input
          value={v.hex || ""}
          onChange={(e) => set({ hex: e.target.value })}
          placeholder="#ff0080"
          dir="ltr"
          className="font-mono"
        />
        <div
          className="w-10 h-10 rounded-lg border border-gray-200 shrink-0"
          style={{ background: hex }}
          title="پیش‌نمایش رنگ"
        />
      </div>
      <p className="text-[11px] text-gray-400 font-bold leading-5">
        یک رنگ هدف انتخاب کنید — همهٔ محصولاتی که رنگشان در محدودهٔ این رنگ قرار می‌گیرد
        انتخاب می‌شوند (همهٔ طیف‌های صورتی، آبی و … با هم گروه می‌شوند). محصولات ناخواسته را
        می‌توانید از نتایج زیر حذف کنید.
      </p>

      {/* Matched products — review & remove before confirming (collapsible) */}
      <div className="border-t border-gray-100 pt-3">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="w-full flex items-center justify-between gap-2 mb-2 py-1 hover:opacity-80 transition-opacity"
        >
          <span className="flex items-center gap-1.5 text-xs font-black text-gray-600">
            <svg
              className={`w-3.5 h-3.5 text-gray-400 transition-transform ${open ? "rotate-180" : ""}`}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={3}
              aria-hidden="true"
            >
              <path strokeLinecap="round" d="M19 9l-7 7-7-7" />
            </svg>
            محصولات منطبق با این رنگ
          </span>
          {matches.items !== null && (
            <span className="text-[11px] font-bold text-gray-400">
              {remaining.toLocaleString("fa-IR")} انتخاب‌شده
              {excludedIds.length > 0 &&
                ` — ${excludedIds.length.toLocaleString("fa-IR")} حذف‌شده`}
            </span>
          )}
        </button>

        {open && matches.loading && (
          <p className="text-[11px] text-gray-400 font-bold py-2">در حال بررسی…</p>
        )}

        {open && !matches.loading && matches.items !== null && items.length === 0 && (
          <p className="text-[11px] text-gray-400 font-bold py-2">
            هیچ محصولی با این رنگ یافت نشد.
          </p>
        )}

        {open && items.length > 0 && (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
            {items.map((p) => (
              <MatchedProductCard
                key={p._id}
                product={p}
                excluded={excludedIds.includes(String(p._id))}
                onToggle={(id) => set({ excludedIds: toggleId(excludedIds, id) })}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// "By Attribute" rule input — the SAME button filter UI the storefront uses
// (incl. the 16-color swatch grid). Options come from /attribute-options, which
// builds them from the filterable attributes' existing product values. The value
// shape is { filters: { [name]: [values] } }, resolved server-side by
// resolveAttributeRule via the shared productMatchesAttrFilters.
function AttributeRuleInput({ value, onChange }) {
  const v = value && typeof value === "object" ? value : emptyRuleValue("attribute");
  const filters = v.filters && typeof v.filters === "object" ? v.filters : {};
  const [meta, setMeta] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/admin/events/attribute-options");
        const data = await res.json();
        if (!cancelled) setMeta(data.meta || []);
      } catch {
        if (!cancelled) setMeta([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="bg-white rounded-lg border border-gray-100 overflow-hidden">
      {loading && (
        <p className="text-[11px] text-gray-400 font-bold p-4">در حال بارگذاری مشخصات…</p>
      )}
      {!loading && meta.length === 0 && (
        <p className="text-[11px] text-gray-400 font-bold p-4">
          هیچ ویژگیِ «قابل فیلتر» تعریف نشده — از تنظیماتِ دسته‌بندی فعالش کنید.
        </p>
      )}
      {!loading && meta.length > 0 && (
        <AttributeFilters
          attrMeta={meta}
          attrFilters={filters}
          setAttrFilters={(next) => onChange({ filters: next })}
          defaultOpen
          exactValues
        />
      )}
    </div>
  );
}

// متنِ خام تا وقتی در کادر است نگه داشته می‌شود؛ اگر با هر حرف آرایه می‌شد، ویرگولِ
// تازه‌تایپ‌شده همان لحظه پاک می‌شد و تگِ دوم قابلِ نوشتن نبود.
function TagsInput({ value, onChange, placeholder }) {
  const [text, setText] = useState(null);
  return (
    <Input
      value={text ?? (Array.isArray(value) ? value.join(", ") : value || "")}
      onChange={(e) => {
        setText(e.target.value);
        onChange(e.target.value.split(/[,،]/).map((tag) => tag.trim()).filter(Boolean));
      }}
      onBlur={() => setText(null)}
      placeholder={placeholder}
    />
  );
}

export default function ProductRulesEditor({ rules, onChange, withOperator = false, emptyText, newRuleType = "category" }) {
  const addRule = () =>
    onChange([
      ...rules,
      { type: newRuleType, ...(withOperator && { operator: "include" }), value: emptyRuleValue(newRuleType), ...(withOperator && { label: "" }) },
    ]);
  const updateRule = (i, patch) => onChange(rules.map((rule, index) => (index === i ? { ...rule, ...patch } : rule)));
  const removeRule = (i) => onChange(rules.filter((_, index) => index !== i));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-black text-gray-700">قوانین انتخاب محصول</p>
        <button
          type="button"
          onClick={addRule}
          className="text-xs font-black px-3 py-1.5 rounded-lg text-white transition-all"
          style={{ background: "var(--color-primary)" }}
        >
          + افزودن قانون
        </button>
      </div>

      {rules.length === 0 && (
        <div className="text-center py-8 border-2 border-dashed border-gray-200 rounded-xl text-gray-400 text-xs font-bold">
          {emptyText}
        </div>
      )}

      {rules.map((rule, i) => {
        const meta = PRODUCT_RULES[rule.type] || { input: "none" };
        const setValue = (value) => updateRule(i, { value });
        const ids = Array.isArray(rule.value) ? rule.value : [];
        return (
          <div key={i} className="bg-gray-50 rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-3">
              {withOperator && (
                <Select
                  value={rule.operator}
                  onChange={(e) => updateRule(i, { operator: e.target.value })}
                  className="w-28 shrink-0"
                  aria-label="شامل یا استثنا"
                >
                  <option value="include">شامل</option>
                  <option value="exclude">استثنا</option>
                </Select>
              )}

              <Select
                value={rule.type}
                onChange={(e) => updateRule(i, { type: e.target.value, value: emptyRuleValue(e.target.value) })}
                className="flex-1"
                aria-label={`نوع قانون ${i + 1}`}
              >
                {Object.entries(PRODUCT_RULES).map(([type, { label }]) => (
                  <option key={type} value={type}>{label}</option>
                ))}
              </Select>

              <button
                type="button"
                onClick={() => removeRule(i)}
                className="w-9 h-9 shrink-0 flex items-center justify-center rounded-lg bg-red-50 text-red-400 hover:bg-red-500 hover:text-white transition-all text-xs border border-red-100"
                aria-label="حذف قانون"
              >
                ✕
              </button>
            </div>

            {meta.input === "entity" && (
              <EventEntityPicker searchType={meta.searchType} value={ids} onChange={setValue} placeholder={meta.hint} />
            )}
            {meta.input === "number" && (
              <Input
                type="number"
                min={1}
                value={rule.value ?? ""}
                onChange={(e) => setValue(e.target.value)}
                placeholder={meta.placeholder}
              />
            )}
            {meta.input === "tags" && <TagsInput value={rule.value} onChange={setValue} placeholder={meta.placeholder} />}
            {meta.input === "discountRules" && <DiscountRulePicker value={ids} onChange={setValue} />}
            {meta.input === "color" && <ColorRuleInput value={rule.value} onChange={setValue} />}
            {meta.input === "attribute" && <AttributeRuleInput value={rule.value} onChange={setValue} />}
            {meta.input === "none" && (
              <p className="text-[11px] text-gray-400 font-bold">
                این قانون نیازی به مقدار ندارد — به‌صورت خودکار اعمال می‌شود.
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
