"use client";
// src/components/admin/discounts/CouponForm.jsx
//
// فرم ساخت/ویرایش کد تخفیف.
// اعتبارسنجی و اعمال کد هنگام خرید از قبل در priceEngine انجام می‌شود.

import { getCategoryLabel } from "base/utils/categoryLabel";
import AdminInput from "@/components/admin/AdminInput";
import EventEntityPicker from "@/components/admin/events/EventEntityPicker";
import { inputCls } from "./DiscountRow";
import { useState, useEffect } from "react";
import { toast } from "react-toastify";
import { formatIranDateTimeLocal } from "@/lib/iranDateTime";
import { useCategories } from "@/hooks/useAdminRefData";

const APPLICABLE_OPTIONS = [
  { value: "all",      label: "همه محصولات",  hasTargets: false },
  { value: "product",  label: "محصولات خاص",  hasTargets: true, searchType: "product" },
  { value: "brand",    label: "برندهای خاص",  hasTargets: true, searchType: "brand" },
  { value: "category", label: "دسته‌بندی‌های خاص", hasTargets: true },
];

const defaultForm = {
  code: "",
  discount: { kind: "percent", value: "" },
  startAt: "",
  endAt: "",
  usageLimit: "",
  perUserLimit: 1,
  minCartValue: 0,
  active: true,
  applicableTo: "all",
};


// ─── انتخاب دسته‌بندی‌ها (لیست کامل با چک‌باکس) ────────────────────────────────
function CategoryTargetField({ selectedIds, onChange }) {
  // 🟢 داده‌ی مرجع — مشترک با بقیه‌ی فرم‌های ادمین
  const { categories, isLoading: loading, error } = useCategories();

  useEffect(() => {
    if (error) toast.error("خطا در دریافت دسته‌بندی‌ها");
  }, [error]);

  if (loading) return <p className="text-xs text-gray-400 py-2">در حال بارگذاری دسته‌بندی‌ها...</p>;

  return (
    <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto border border-gray-100 rounded-lg p-3 bg-gray-50/50">
      {categories.map((cat) => {
        const id = String(cat._id);
        const checked = selectedIds.includes(id);
        return (
          <label key={id} className="flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={checked}
              onChange={(e) =>
                onChange(e.target.checked ? [...selectedIds, id] : selectedIds.filter((x) => x !== id))
              }
              className="accent-[var(--color-primary)]"
            />
            <span className="truncate">{getCategoryLabel(cat)}</span>
          </label>
        );
      })}
      {categories.length === 0 && (
        <p className="text-xs text-gray-400 col-span-2">دسته‌بندی‌ای یافت نشد</p>
      )}
    </div>
  );
}

const toLocalInput = (date) => (date ? formatIranDateTimeLocal(date) : "");

// ─── Main Form ────────────────────────────────────────────────────────────────
export default function CouponForm({ initial, onSuccess, onCancel }) {
  const [form, setForm] = useState(defaultForm);
  const [targets, setTargets] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!initial) {
      setForm(defaultForm);
      setTargets([]);
      return;
    }

    setForm({
      code: initial.code || "",
      discount: initial.discount || defaultForm.discount,
      startAt: toLocalInput(initial.startAt),
      endAt: toLocalInput(initial.endAt),
      usageLimit: initial.usageLimit ?? "",
      perUserLimit: initial.perUserLimit ?? "",
      minCartValue: initial.minCartValue ?? 0,
      active: initial.active ?? true,
      applicableTo: initial.applicableTo || "all",
    });

    setTargets((initial.targets || []).map(String));
  }, [initial]);

  const set = (path, value) =>
    setForm((prev) => {
      const parts = path.split(".");
      if (parts.length === 1) return { ...prev, [path]: value };
      return { ...prev, [parts[0]]: { ...prev[parts[0]], [parts[1]]: value } };
    });

  const handleApplicableChange = (value) => {
    set("applicableTo", value);
    setTargets([]);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (form.applicableTo !== "all" && targets.length === 0) {
      return toast.error("برای محدوده انتخاب‌شده حداقل یک هدف انتخاب کنید");
    }

    setSaving(true);

    const payload = {
      code: form.code.trim().toUpperCase(),
      discount: { kind: form.discount.kind, value: Number(form.discount.value) },
      startAt: form.startAt,
      endAt: form.endAt,
      usageLimit: form.usageLimit ? Number(form.usageLimit) : null,
      perUserLimit: form.perUserLimit === "" ? null : Number(form.perUserLimit),
      minCartValue: Number(form.minCartValue) || 0,
      active: form.active,
      applicableTo: form.applicableTo,
      targets,
    };

    const url = initial ? `/api/admin/coupons/${initial._id}` : "/api/admin/coupons";
    const method = initial ? "PATCH" : "POST";

    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "خطا");
      toast.success(initial ? "کد تخفیف ویرایش شد" : "کد تخفیف ایجاد شد");
      onSuccess();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const selectedOption = APPLICABLE_OPTIONS.find((o) => o.value === form.applicableTo);

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {/* کد */}
      <Field label="کد تخفیف * (انگلیسی — کاربر همین کد را هنگام خرید وارد می‌کند)">
        <input
          value={form.code}
          onChange={(e) => set("code", e.target.value.toUpperCase())}
          required
          dir="ltr"
          className={`${inputCls} font-mono tracking-widest text-left`}
          placeholder="SUMMER1404"
        />
      </Field>

      {/* مقدار تخفیف */}
      <div className="grid grid-cols-2 gap-3">
        <Field label="نوع محاسبه *">
          <select value={form.discount.kind} onChange={(e) => set("discount.kind", e.target.value)} className={inputCls}>
            <option value="percent">درصد (%)</option>
            <option value="amount">مبلغ ثابت (تومان)</option>
          </select>
        </Field>
        <Field label="مقدار تخفیف *">
          <AdminInput
            type="number"
            formatNumber={form.discount.kind === "amount"}
            min={1}
            max={form.discount.kind === "percent" ? 100 : undefined}
            value={form.discount.value}
            onChange={(e) => set("discount.value", e.target.value)}
            required
            className={inputCls}
            placeholder={form.discount.kind === "percent" ? "مثلاً: ۲۰" : "مثلاً: ۵۰۰۰۰۰"}
          />
        </Field>
      </div>

      {/* بازه زمانی */}
      <p className="text-xs text-gray-500">شروع خالی یعنی بدون محدودیت شروع؛ پایان خالی یعنی بدون انقضا. برای تخفیف بدون محدودیت زمانی، هر دو را خالی بگذارید.</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="تاریخ شروع (اختیاری)">
          <input type="datetime-local" value={form.startAt} onChange={(e) => set("startAt", e.target.value)} className={inputCls} />
        </Field>
        <Field label="تاریخ پایان (اختیاری)">
          <input type="datetime-local" value={form.endAt} onChange={(e) => set("endAt", e.target.value)} className={inputCls} />
        </Field>
      </div>

      {/* محدوده اعمال */}
      <Field label="محدوده اعمال کد *">
        <select value={form.applicableTo} onChange={(e) => handleApplicableChange(e.target.value)} className={inputCls}>
          {APPLICABLE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </Field>

      {selectedOption?.hasTargets && (
        <Field label="انتخاب هدف">
          {form.applicableTo === "category" ? (
            <CategoryTargetField selectedIds={targets} onChange={setTargets} />
          ) : (
            <EventEntityPicker key={form.applicableTo} searchType={selectedOption.searchType} value={targets} onChange={setTargets} />
          )}
        </Field>
      )}

      {/* محدودیت‌ها */}
      <div className="border border-gray-100 rounded-xl p-4 space-y-3 bg-gray-50">
        <p className="text-sm font-medium text-gray-700">شرایط و محدودیت‌ها</p>
        <div className="grid grid-cols-3 gap-3">
          <Field label="حداکثر استفاده کل">
            <input
              type="number"
              min={1}
              value={form.usageLimit}
              onChange={(e) => set("usageLimit", e.target.value)}
              className={inputCls}
              placeholder="بدون محدودیت"
            />
          </Field>
          <Field label="سقف استفاده هر کاربر">
            <input
              type="number"
              min={1}
              value={form.perUserLimit}
              onChange={(e) => set("perUserLimit", e.target.value)}
              className={inputCls}
              placeholder="بدون محدودیت"
            />
          </Field>
          <Field label="حداقل سبد خرید (تومان)">
            <AdminInput
              type="number"
              min={0}
              value={form.minCartValue}
              onChange={(e) => set("minCartValue", e.target.value)}
              className={inputCls}
            />
          </Field>
        </div>
      </div>

      {/* وضعیت */}
      <Field label="وضعیت">
        <select value={form.active ? "true" : "false"} onChange={(e) => set("active", e.target.value === "true")} className={inputCls}>
          <option value="true">فعال</option>
          <option value="false">غیرفعال</option>
        </select>
      </Field>

      {/* دکمه‌ها */}
      <div className="flex gap-3 pt-2">
        <button
          type="submit"
          disabled={saving}
          className="flex-1 bg-[var(--color-primary)] text-white py-2.5 rounded-xl font-medium hover:bg-[var(--color-primary-hover)] transition-colors disabled:opacity-60"
        >
          {saving ? "در حال ذخیره..." : initial ? "ذخیره تغییرات" : "ایجاد کد تخفیف"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="flex-1 bg-gray-100 text-gray-700 py-2.5 rounded-xl font-medium hover:bg-gray-200 transition-colors"
        >
          انصراف
        </button>
      </div>
    </form>
  );
}

function Field({ label, children }) {
  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
      {children}
    </div>
  );
}
