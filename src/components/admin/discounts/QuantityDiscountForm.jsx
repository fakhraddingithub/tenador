"use client";
// src/components/admin/discounts/QuantityDiscountForm.jsx
//
// فرم ساخت/ویرایش قانون تخفیف تعدادی.
// مانند قوانین تخفیف معمولی، قابل اعمال روی همه محصولات، محصول خاص،
// برند، سری یا دسته‌بندی است.

import AdminInput from "@/components/admin/AdminInput";
import EventEntityPicker from "@/components/admin/events/EventEntityPicker";
import { inputCls } from "./DiscountRow";
import { useState } from "react";
import { toast } from "react-toastify";

const QTY_TYPES = [
  { value: "global",   label: "همه محصولات",   hasTargets: false },
  { value: "product",  label: "محصول خاص",     hasTargets: true, searchType: "product" },
  { value: "brand",    label: "برند",           hasTargets: true, searchType: "brand" },
  { value: "serie",    label: "سری محصولات",    hasTargets: true, searchType: "serie" },
  { value: "category", label: "دسته‌بندی",      hasTargets: true, searchType: "category" },
];

const emptyTier = () => ({ minQty: 2, discount: { kind: "percent", value: "" } });

// تبدیل Date → مقدار input[type=datetime-local]
function toLocalInput(value) {
  if (!value) return "";
  const d = new Date(value);
  if (isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function QuantityDiscountForm({ initial, onSuccess, onCancel }) {
  const [type, setType] = useState(initial?.type || "global");
  const [targets, setTargets] = useState((initial?.targets || []).map(String));
  const [title, setTitle] = useState(initial?.title || "");
  const [tiers, setTiers] = useState(
    initial?.tiers?.length
      ? initial.tiers.map((t) => ({
          minQty: t.minQty,
          discount: { kind: t.discount.kind, value: t.discount.value },
        }))
      : [
          { minQty: 2, discount: { kind: "percent", value: 10 } },
          { minQty: 3, discount: { kind: "percent", value: 15 } },
        ]
  );
  const [active, setActive] = useState(initial ? initial.active : true);
  const [startAt, setStartAt] = useState(toLocalInput(initial?.startAt));
  const [endAt, setEndAt] = useState(toLocalInput(initial?.endAt));
  const [submitting, setSubmitting] = useState(false);

  const handleTypeChange = (newType) => {
    setType(newType);
    setTargets([]);
  };

  const updateTier = (index, patch) => {
    setTiers((prev) =>
      prev.map((t, i) =>
        i === index
          ? { ...t, ...patch, discount: { ...t.discount, ...(patch.discount || {}) } }
          : t
      )
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const selectedTypeDef = QTY_TYPES.find((t) => t.value === type);
    if (selectedTypeDef?.hasTargets && targets.length === 0) {
      toast.error("حداقل یک هدف انتخاب کنید");
      return;
    }
    if (!tiers.length) {
      toast.error("حداقل یک پله تخفیف تعریف کنید");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        type,
        targets: type !== "global" ? targets : [],
        title: title.trim(),
        tiers: tiers.map((t) => ({
          minQty: Number(t.minQty),
          discount: { kind: t.discount.kind, value: Number(t.discount.value) },
        })),
        active,
        startAt: startAt ? new Date(startAt).toISOString() : null,
        endAt: endAt ? new Date(endAt).toISOString() : null,
      };

      const res = await fetch(
        initial?._id
          ? `/api/admin/quantity-discounts/${initial._id}`
          : "/api/admin/quantity-discounts",
        {
          method: initial?._id ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();

      if (!res.ok) {
        toast.error(data.message || "خطا در ذخیره تخفیف تعدادی");
        return;
      }

      toast.success(initial?._id ? "تخفیف تعدادی ویرایش شد" : "تخفیف تعدادی ایجاد شد");
      onSuccess?.();
    } catch {
      toast.error("خطا در ارتباط با سرور");
    } finally {
      setSubmitting(false);
    }
  };

  const selectedTypeDef = QTY_TYPES.find((t) => t.value === type);

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* عنوان */}
      <div className="space-y-1.5">
        <label className="text-sm font-medium text-gray-700">عنوان (اختیاری)</label>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className={inputCls}
          placeholder="مثلاً: تخفیف عمده برند ویلسون"
        />
      </div>

      {/* نوع */}
      <div className="space-y-1.5">
        <label className="text-sm font-medium text-gray-700">نوع هدف *</label>
        <select
          value={type}
          onChange={(e) => handleTypeChange(e.target.value)}
          className={inputCls}
          required
        >
          {QTY_TYPES.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
      </div>

      {/* انتخاب هدف */}
      {selectedTypeDef?.hasTargets && (
        <div className="space-y-1.5">
          <label className="text-sm font-medium text-gray-700">انتخاب هدف *</label>
          <EventEntityPicker key={type} searchType={selectedTypeDef.searchType} value={targets} onChange={setTargets} />
        </div>
      )}

      {/* پله‌ها */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label className="text-sm font-medium text-gray-700">پله‌های تخفیف *</label>
          <button
            type="button"
            onClick={() => setTiers((prev) => [...prev, emptyTier()])}
            className="text-xs font-bold text-[var(--color-primary)] hover:underline"
          >
            + افزودن پله
          </button>
        </div>

        <div className="space-y-2">
          {tiers.map((tier, index) => (
            <div
              key={index}
              className="grid grid-cols-[1fr_1fr_1fr_auto] items-end gap-2 border border-gray-100 bg-gray-50/60 rounded-lg p-3"
            >
              <div className="space-y-1">
                <span className="text-[11px] text-gray-500">حداقل تعداد</span>
                <input
                  type="number"
                  min={2}
                  value={tier.minQty}
                  onChange={(e) => updateTier(index, { minQty: e.target.value })}
                  className={inputCls}
                  required
                />
              </div>
              <div className="space-y-1">
                <span className="text-[11px] text-gray-500">نوع تخفیف</span>
                <select
                  value={tier.discount.kind}
                  onChange={(e) => updateTier(index, { discount: { kind: e.target.value } })}
                  className={inputCls}
                >
                  <option value="percent">درصد</option>
                  <option value="amount">مبلغ ثابت (تومان)</option>
                </select>
              </div>
              <div className="space-y-1">
                <span className="text-[11px] text-gray-500">
                  {tier.discount.kind === "percent" ? "درصد تخفیف" : "مبلغ تخفیف هر واحد"}
                </span>
                <AdminInput
                  type="number"
                  formatNumber={tier.discount.kind === "amount"}
                  min={1}
                  max={tier.discount.kind === "percent" ? 100 : undefined}
                  value={tier.discount.value}
                  onChange={(e) => updateTier(index, { discount: { value: e.target.value } })}
                  className={inputCls}
                  required
                />
              </div>
              <button
                type="button"
                onClick={() => setTiers((prev) => prev.filter((_, i) => i !== index))}
                disabled={tiers.length === 1}
                className="h-9 px-3 rounded-lg text-xs font-bold text-red-500 bg-red-50 hover:bg-red-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                حذف
              </button>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-gray-400 leading-5">
          بهترین پله‌ای که تعداد سبد خرید به آن برسد اعمال می‌شود؛ مثلاً «۲+ → ۱۰٪» و «۳+ → ۱۵٪».
        </p>
      </div>

      {/* بازه زمانی */}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <label className="text-sm font-medium text-gray-700">شروع (اختیاری)</label>
          <input
            type="datetime-local"
            value={startAt}
            onChange={(e) => setStartAt(e.target.value)}
            className={inputCls}
          />
        </div>
        <div className="space-y-1.5">
          <label className="text-sm font-medium text-gray-700">پایان (اختیاری)</label>
          <input
            type="datetime-local"
            value={endAt}
            onChange={(e) => setEndAt(e.target.value)}
            className={inputCls}
          />
        </div>
      </div>

      {/* وضعیت */}
      <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer w-fit">
        <input
          type="checkbox"
          checked={active}
          onChange={(e) => setActive(e.target.checked)}
          className="w-4 h-4 accent-[var(--color-primary)]"
        />
        فعال باشد
      </label>

      {/* اکشن‌ها */}
      <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 rounded-lg text-sm font-medium text-gray-600 hover:bg-gray-100 transition-colors"
        >
          انصراف
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="px-5 py-2 rounded-lg text-sm font-bold text-white bg-[var(--color-primary)] hover:bg-[var(--color-primary-hover)] disabled:opacity-60 transition-colors"
        >
          {submitting ? "در حال ذخیره..." : initial?._id ? "ذخیره تغییرات" : "ایجاد تخفیف"}
        </button>
      </div>
    </form>
  );
}
