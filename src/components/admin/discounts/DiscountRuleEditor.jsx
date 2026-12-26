"use client";

/**
 * صفحه‌ی ساخت و ویرایشِ یک قانونِ تخفیف (/p-admin/discounts/rules/…).
 * اعتبارسنجی همان normalizeDiscountRule سرور است، پس فرم و API نمی‌توانند از هم فاصله بگیرند.
 */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSWRConfig } from "swr";
import { toast } from "react-toastify";
import {
  Box, Boxes, CalendarClock, Crown, Globe2, Layers, Package, Percent, ShoppingBasket, Tag, UserRound,
} from "lucide-react";
import AdminInput from "@/components/admin/AdminInput";
import AdminLoader from "@/components/admin/AdminLoader";
import Button from "@/components/admin/Button";
import PageHeader from "@/components/admin/PageHeader";
import SectionTabs from "@/components/admin/SectionTabs";
import EventEntityPicker from "@/components/admin/events/EventEntityPicker";
import { requestJson, useLeaveGuard } from "@/components/admin/seo/seoUi";
import { formatIranDateTimeLocal, parseIranDateTimeLocal } from "@/lib/iranDateTime";
import {
  DISCOUNT_LEVELS, DISCOUNT_ROLES, DISCOUNT_TYPE_LABELS, ENTITY_TYPES, normalizeDiscountRule,
} from "@/lib/discountRuleInput";
import DiscountProductsTab, { useMatchedProducts } from "./DiscountProductsTab";
import VariantPicker from "./VariantPicker";

const TYPE_GROUPS = [
  {
    title: "روی چه محصولاتی؟",
    types: [
      { type: "product", icon: Package, hint: "با چند قانون انتخاب" },
      { type: "category", icon: Layers, hint: "همه‌ی محصولات چند دسته" },
      { type: "brand", icon: Tag, hint: "همه‌ی محصولات چند برند" },
      { type: "serie", icon: Boxes, hint: "همه‌ی محصولات چند سری" },
      { type: "variant", icon: Box, hint: "فقط چند واریانت" },
      { type: "global", icon: Globe2, hint: "کل فروشگاه" },
    ],
  },
  {
    title: "یا برای چه خریدی؟",
    types: [
      { type: "userRole", icon: UserRound, hint: "مربی، فروشگاه و…" },
      { type: "userLevel", icon: Crown, hint: "نقره‌ای، طلایی و…" },
      { type: "cartValue", icon: ShoppingBasket, hint: "سبدهای بالای یک مبلغ" },
    ],
  },
];

const EMPTY = {
  title: "", type: "product", targets: [], targetBrands: [], targetRoles: [], targetLevels: [],
  productSelection: { rules: [{ type: "manual", value: [] }], excludedIds: [] },
  discount: { kind: "percent", value: "", maxAmount: "" },
  conditions: { minCartValue: "", onlyFirstOrders: false, maxUsagePerUser: null },
  startAt: "", endAt: "", priority: 1000, combinable: false, active: true, usageLimit: "", note: "",
};

function toForm(rule) {
  const targets = (rule.targets || []).map(String);
  const isProduct = rule.type === "product";
  return {
    ...EMPTY,
    title: rule.title,
    type: rule.type,
    targets: isProduct ? [] : targets,
    targetBrands: (rule.targetBrands || []).map(String),
    targetRoles: rule.targetRoles || [],
    targetLevels: rule.targetLevels || [],
    // قانونِ قدیمی فقط فهرستِ محصول دارد؛ همان یک قانونِ «محصولات مشخص» است.
    productSelection: isProduct
      ? { rules: rule.productSelection?.rules || [{ type: "manual", value: targets }], excludedIds: rule.productSelection?.excludedIds || [] }
      : EMPTY.productSelection,
    discount: { kind: rule.discount.kind, value: rule.discount.value, maxAmount: rule.discount.maxAmount ?? "" },
    conditions: { ...EMPTY.conditions, ...rule.conditions, minCartValue: rule.conditions?.minCartValue || "" },
    startAt: formatIranDateTimeLocal(rule.startAt),
    endAt: formatIranDateTimeLocal(rule.endAt),
    priority: rule.priority ?? 1000,
    combinable: !!rule.combinable,
    active: rule.active !== false,
    usageLimit: rule.usageLimit ?? "",
    note: rule.note || "",
  };
}

// خطای هر فیلد در کدام تب دیده می‌شود
const ERROR_TAB = { productSelection: "products", dates: "limits", usageLimit: "limits", priority: "limits" };

const fa = (value) => Number(value || 0).toLocaleString("fa-IR", { maximumFractionDigits: 2 });
const faDate = (local) =>
  parseIranDateTimeLocal(local)?.toLocaleString("fa-IR", { timeZone: "Asia/Tehran", dateStyle: "medium", timeStyle: "short" });

const inputClass = "be-input min-h-10 w-full";

function Field({ label, hint, error, children, className = "" }) {
  return (
    <label className={`block ${className}`}>
      <span className="be-label">{label}</span>
      {children}
      {error ? <span role="alert" className="mt-1 block text-xs font-bold text-red-600">{error}</span>
        : hint && <span className="mt-1 block text-[11px] leading-5 text-[var(--admin-text-muted)]">{hint}</span>}
    </label>
  );
}

function Section({ title, hint, children }) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-sm font-black text-[var(--admin-text)]">{title}</h2>
        {hint && <p className="mt-0.5 text-[11px] leading-5 text-[var(--admin-text-muted)]">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function Segmented({ label, value, options, onChange }) {
  return (
    <div role="radiogroup" aria-label={label} className="be-seg h-10 w-full">
      {options.map(([key, text]) => (
        <button key={key} type="button" role="radio" aria-checked={value === key} onClick={() => onChange(key)} className="flex-1">{text}</button>
      ))}
    </div>
  );
}

function Chips({ options, value, onChange }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map(([key, label]) => {
        const on = value.includes(key);
        return (
          <button
            key={key}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== key) : [...value, key])}
            className={`rounded-md border px-4 py-2 text-xs font-bold transition-colors ${on
              ? "border-[var(--color-primary)] bg-[var(--color-primary)] text-white"
              : "border-[var(--admin-border)] bg-white text-[var(--admin-text)] hover:border-[var(--color-primary)]"}`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

function Toggle({ checked, onChange, label, hint }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex w-full items-center gap-3 text-start">
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${checked ? "bg-[var(--color-primary)]" : "bg-gray-300"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? "left-0.5" : "left-[22px]"}`} />
      </span>
      <span>
        <span className="block text-xs font-bold text-[var(--admin-text)]">{label}</span>
        {hint && <span className="block text-[11px] text-[var(--admin-text-muted)]">{hint}</span>}
      </span>
    </button>
  );
}

export default function DiscountRuleEditor({ ruleId = null }) {
  const router = useRouter();
  const { mutate } = useSWRConfig();
  const [form, setForm] = useState(EMPTY);
  const [saved, setSaved] = useState(EMPTY);
  const [status, setStatus] = useState(ruleId ? "loading" : "ready");
  const [tab, setTab] = useState("main");
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!ruleId) return undefined;
    let cancelled = false;
    requestJson(`/api/admin/discounts/${ruleId}`)
      .then((rule) => {
        if (cancelled) return;
        const next = toForm(rule);
        setForm(next);
        setSaved(next);
        setStatus("ready");
      })
      .catch((error) => { if (!cancelled) setStatus(error.status === 404 ? "missing" : "failed"); });
    return () => { cancelled = true; };
  }, [ruleId]);

  const dirty = status === "ready" && !saving && JSON.stringify(form) !== JSON.stringify(saved);
  useLeaveGuard(dirty);

  const isProduct = form.type === "product";
  const matched = useMatchedProducts(form.productSelection.rules, isProduct);
  const selectedCount = matched.items.filter((p) => !form.productSelection.excludedIds.includes(String(p._id))).length;

  const set = (patch, errorKey) => {
    setForm((prev) => ({ ...prev, ...patch }));
    if (errorKey) setErrors((prev) => ({ ...prev, [errorKey]: undefined }));
  };
  const setDiscount = (patch) => set({ discount: { ...form.discount, ...patch } }, "discount");
  const setConditions = (patch) => set({ conditions: { ...form.conditions, ...patch } }, "conditions");

  // هدف‌های یک نوع (مثلاً شناسه‌ی دسته) برای نوعِ دیگر معنا ندارند؛ انتخابِ محصول می‌ماند.
  const changeType = (type) => {
    if (type === form.type) return;
    set({ type, targets: [], targetBrands: [] });
    setErrors({});
  };

  const showErrors = (fieldErrors, message) => {
    setErrors(fieldErrors);
    const first = Object.keys(fieldErrors)[0];
    if (first) setTab(ERROR_TAB[first] || "main");
    toast.error(message);
  };

  const save = async (event) => {
    event.preventDefault();
    if (saving) return;
    const { productSelection, ...rest } = form;
    const payload = isProduct ? { ...rest, productSelection } : rest;
    const { fieldErrors } = normalizeDiscountRule(payload);
    if (Object.keys(fieldErrors).length) {
      showErrors(fieldErrors, Object.values(fieldErrors)[0]);
      return;
    }
    setSaving(true);
    try {
      await requestJson(ruleId ? `/api/admin/discounts/${ruleId}` : "/api/admin/discounts", { method: ruleId ? "PATCH" : "POST", body: payload });
      toast.success(ruleId ? "قانون تخفیف ذخیره شد" : "قانون تخفیف ساخته شد");
      mutate((key) => typeof key === "string" && key.startsWith("/api/admin/discounts?"), undefined);
      router.push("/p-admin/discounts");
    } catch (error) {
      showErrors(error.data?.fieldErrors || {}, error.message);
      setSaving(false);
    }
  };

  if (status === "loading") return <AdminLoader />;
  if (status !== "ready") {
    return (
      <div className="a-card p-10 text-center">
        <p className="mb-4 text-sm font-bold">{status === "missing" ? "این قانون تخفیف پیدا نشد" : "دریافت قانون تخفیف ناموفق بود"}</p>
        <Button variant="secondary" onClick={() => router.push("/p-admin/discounts")}>بازگشت به تخفیف‌ها</Button>
      </div>
    );
  }

  const { discount, conditions } = form;
  const percent = discount.kind === "percent";
  const tabs = [
    { value: "main", label: "تخفیف", icon: Percent },
    ...(isProduct ? [{ value: "products", label: "انتخاب محصول", icon: Package, badge: selectedCount }] : []),
    { value: "limits", label: "زمان‌بندی و شرایط", icon: CalendarClock },
  ];
  const activeTab = tabs.some((t) => t.value === tab) ? tab : "main";

  const scope = {
    product: matched.loading ? "در حال بررسی…" : `${fa(selectedCount)} محصول`,
    global: "کل فروشگاه",
    userRole: form.targetRoles.map((role) => DISCOUNT_ROLES[role]).join("، ") || "—",
    userLevel: form.targetLevels.map((level) => DISCOUNT_LEVELS[level]).join("، ") || "—",
    cartValue: `از ${fa(conditions.minCartValue)} تومان`,
  }[form.type] ?? `${fa(form.targets.length)} ${DISCOUNT_TYPE_LABELS[form.type]}${form.targetBrands.length ? ` · ${fa(form.targetBrands.length)} برند` : ""}`;

  return (
    <form
      onSubmit={save}
      // Enter در کادرهای جستجو و عدد نباید قانونِ نیمه‌کاره را ذخیره کند.
      onKeyDown={(e) => { if (e.key === "Enter" && e.target.tagName === "INPUT") e.preventDefault(); }}
      dir="rtl"
      noValidate
    >
      <PageHeader
        icon={<Percent size={18} />}
        title={ruleId ? saved.title || "ویرایش قانون تخفیف" : "قانون تخفیف جدید"}
        subtitle={dirty ? "تغییرات ذخیره نشده‌اند" : ruleId ? "ویرایش قانون تخفیف" : "نوع، مقدار و محصولات تخفیف را مشخص کنید"}
        actions={
          <>
            <Button variant="secondary" onClick={() => router.push("/p-admin/discounts")}>انصراف</Button>
            <Button type="submit" loading={saving}>{ruleId ? "ذخیره تغییرات" : "ساخت تخفیف"}</Button>
          </>
        }
      />

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0 space-y-4">
          <SectionTabs tabs={tabs} value={activeTab} onChange={setTab} />

          <div className="a-card p-4 sm:p-6">
            {activeTab === "main" && (
              <div className="space-y-7">
                <Field label="عنوان قانون" error={errors.title}>
                  <input value={form.title} onChange={(e) => set({ title: e.target.value }, "title")} className={inputClass} placeholder="مثلاً: تخفیف پاییزه‌ی راکت‌ها" />
                </Field>

                <Section title="مقدار تخفیف">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <span className="be-label">نوع محاسبه</span>
                      <Segmented label="نوع محاسبه" value={discount.kind} options={[["percent", "درصد"], ["amount", "مبلغ ثابت"]]} onChange={(kind) => setDiscount({ kind, value: "", maxAmount: "" })} />
                    </div>
                    <Field label={percent ? "درصد تخفیف" : "مبلغ تخفیف هر عدد (یورو)"} error={errors.discount} hint={percent ? null : "مثل قیمت محصولات به یورو است و با نرخ روز به تومان تبدیل می‌شود"}>
                      <AdminInput type="number" step="any" min={0} value={discount.value} onChange={(e) => setDiscount({ value: e.target.value })} className={inputClass} placeholder={percent ? "مثلاً ۲۰" : "مثلاً ۱۵"} />
                    </Field>
                    {percent && (
                      <Field label="سقف تخفیف (تومان)">
                        <AdminInput type="number" min={0} value={discount.maxAmount} onChange={(e) => setDiscount({ maxAmount: e.target.value })} className={inputClass} placeholder="بدون سقف" />
                      </Field>
                    )}
                  </div>
                </Section>

                <Section title="نوع تخفیف">
                  {TYPE_GROUPS.map((group) => (
                    <div key={group.title}>
                      <span className="be-label">{group.title}</span>
                      <div role="radiogroup" aria-label={group.title} className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {group.types.map(({ type, icon: Icon, hint }) => {
                          const on = form.type === type;
                          return (
                            <button
                              key={type}
                              type="button"
                              role="radio"
                              aria-checked={on}
                              onClick={() => changeType(type)}
                              className={`flex items-center gap-3 rounded-lg border p-3 text-start transition-colors ${on
                                ? "border-[var(--color-primary)] bg-[var(--color-primary-soft)] ring-1 ring-[var(--color-primary)]"
                                : "border-[var(--admin-border)] bg-white hover:border-[var(--admin-border-strong)]"}`}
                            >
                              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-md ${on ? "bg-[var(--color-primary)] text-white" : "bg-[var(--admin-bg)] text-[var(--admin-text-muted)]"}`}>
                                <Icon size={17} aria-hidden="true" />
                              </span>
                              <span className="min-w-0">
                                <span className="block text-xs font-black text-[var(--admin-text)]">{DISCOUNT_TYPE_LABELS[type]}</span>
                                <span className="block text-[11px] leading-5 text-[var(--admin-text-muted)]">{hint}</span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                  {errors.type && <p role="alert" className="text-xs font-bold text-red-600">{errors.type}</p>}
                </Section>

                {isProduct && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[var(--color-primary-soft)] p-4">
                    <p className="text-xs font-bold text-[var(--color-primary)]">
                      {selectedCount ? `${fa(selectedCount)} محصول انتخاب شده است` : "هنوز محصولی انتخاب نشده است"}
                    </p>
                    <Button size="sm" onClick={() => setTab("products")}>انتخاب محصول‌ها</Button>
                  </div>
                )}

                {ENTITY_TYPES.includes(form.type) && (
                  <Section title={`انتخاب ${DISCOUNT_TYPE_LABELS[form.type]}`}>
                    {form.type === "variant"
                      ? <VariantPicker value={form.targets} onChange={(targets) => set({ targets }, "targets")} />
                      : <EventEntityPicker key={form.type} searchType={form.type} value={form.targets} onChange={(targets) => set({ targets }, "targets")} />}
                    {errors.targets && <p role="alert" className="text-xs font-bold text-red-600">{errors.targets}</p>}
                  </Section>
                )}
                {form.type === "category" && (
                  <Section title="فقط این برندها (اختیاری)" hint="اگر خالی بماند، تخفیف روی همه‌ی برندهای این دسته‌هاست.">
                    <EventEntityPicker searchType="brand" value={form.targetBrands} onChange={(targetBrands) => set({ targetBrands })} />
                  </Section>
                )}
                {form.type === "userRole" && (
                  <Section title="نقش‌ها">
                    <Chips options={Object.entries(DISCOUNT_ROLES)} value={form.targetRoles} onChange={(targetRoles) => set({ targetRoles }, "targetRoles")} />
                    {errors.targetRoles && <p role="alert" className="text-xs font-bold text-red-600">{errors.targetRoles}</p>}
                  </Section>
                )}
                {form.type === "userLevel" && (
                  <Section title="سطح‌ها">
                    <Chips options={Object.entries(DISCOUNT_LEVELS).map(([level, label]) => [Number(level), label])} value={form.targetLevels} onChange={(targetLevels) => set({ targetLevels }, "targetLevels")} />
                    {errors.targetLevels && <p role="alert" className="text-xs font-bold text-red-600">{errors.targetLevels}</p>}
                  </Section>
                )}
                {form.type === "cartValue" && (
                  <Field label="حداقل سبد خرید (تومان)" error={errors.conditions} className="sm:max-w-xs">
                    <AdminInput type="number" min={0} value={conditions.minCartValue} onChange={(e) => setConditions({ minCartValue: e.target.value })} className={inputClass} placeholder="مثلاً ۵٬۰۰۰٬۰۰۰" />
                  </Field>
                )}
              </div>
            )}

            {activeTab === "products" && (
              <DiscountProductsTab
                selection={form.productSelection}
                onChange={(productSelection) => set({ productSelection }, "productSelection")}
                discount={discount}
                matched={matched}
                error={errors.productSelection}
              />
            )}

            {activeTab === "limits" && (
              <div className="space-y-7">
                <Section title="بازه‌ی زمانی" hint="به وقت ایران. شروعِ خالی یعنی از همین حالا و پایانِ خالی یعنی بدون انقضا.">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="شروع" hint={faDate(form.startAt)}>
                      <input type="datetime-local" value={form.startAt} onChange={(e) => set({ startAt: e.target.value }, "dates")} className={inputClass} />
                    </Field>
                    <Field label="پایان" hint={faDate(form.endAt)}>
                      <input type="datetime-local" value={form.endAt} onChange={(e) => set({ endAt: e.target.value }, "dates")} className={inputClass} />
                    </Field>
                  </div>
                  {errors.dates && <p role="alert" className="text-xs font-bold text-red-600">{errors.dates}</p>}
                </Section>

                <Section title="شرایط">
                  <div className="grid gap-3 sm:grid-cols-3">
                    {form.type !== "cartValue" && (
                      <Field label="حداقل سبد خرید (تومان)" error={errors.conditions} hint="تخفیف در سبد خرید دیده می‌شود، نه در صفحه‌ی محصول">
                        <AdminInput type="number" min={0} value={conditions.minCartValue} onChange={(e) => setConditions({ minCartValue: e.target.value })} className={inputClass} placeholder="بدون حداقل" />
                      </Field>
                    )}
                    <Field label="حداکثر استفاده کل" error={errors.usageLimit} hint="هر سفارش یک استفاده است">
                      <AdminInput type="number" min={1} value={form.usageLimit} onChange={(e) => set({ usageLimit: e.target.value }, "usageLimit")} className={inputClass} placeholder="بدون محدودیت" />
                    </Field>
                    <Field label="اولویت" error={errors.priority} hint="عدد کمتر، زودتر اعمال می‌شود">
                      <AdminInput type="number" min={1} value={form.priority} onChange={(e) => set({ priority: e.target.value }, "priority")} className={inputClass} />
                    </Field>
                  </div>
                  <div className="be-well space-y-4 p-4">
                    <Toggle checked={form.combinable} onChange={(combinable) => set({ combinable })} label="قابل ترکیب با تخفیف‌های دیگر" hint="خاموش: اگر تخفیف دیگری با اولویت بالاتر باشد، این یکی اعمال نمی‌شود" />
                    <Toggle checked={conditions.onlyFirstOrders} onChange={(onlyFirstOrders) => setConditions({ onlyFirstOrders })} label="فقط اولین سفارش" hint="برای کاربر واردشده‌ای که سفارش دیگری (جز لغوشده) ندارد" />
                  </div>
                </Section>

                <Field label="یادداشت داخلی">
                  <textarea value={form.note} onChange={(e) => set({ note: e.target.value })} rows={3} className="be-input w-full" placeholder="فقط در پنل دیده می‌شود" />
                </Field>
              </div>
            )}
          </div>
        </div>

        <aside className="a-card overflow-hidden lg:sticky lg:top-[156px]" aria-label="خلاصه‌ی تخفیف">
          <div className="bg-[var(--color-primary)] p-5 text-center text-white">
            <p className="text-3xl font-black" dir="rtl">{Number(discount.value) > 0 ? (percent ? `${fa(discount.value)}٪` : `${fa(discount.value)} یورو`) : "—"}</p>
            <p className="mt-1 truncate text-xs font-bold opacity-80">{form.title || "بدون عنوان"}</p>
          </div>
          <dl className="divide-y divide-[var(--admin-border)] px-4 text-xs">
            {[
              ["نوع", DISCOUNT_TYPE_LABELS[form.type]],
              ["شامل", scope],
              ...(percent && Number(discount.maxAmount) > 0 ? [["سقف", `${fa(discount.maxAmount)} تومان`]] : []),
              ["شروع", faDate(form.startAt) || "بدون محدودیت"],
              ["پایان", faDate(form.endAt) || "بدون انقضا"],
              ["ترکیب", form.combinable ? "با تخفیف‌های دیگر" : "ندارد"],
            ].map(([name, value]) => (
              <div key={name} className="flex justify-between gap-3 py-2.5">
                <dt className="shrink-0 text-[var(--admin-text-muted)]">{name}</dt>
                <dd className="text-end font-bold text-[var(--admin-text)]">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="border-t border-[var(--admin-border)] p-4">
            <Toggle checked={form.active} onChange={(active) => set({ active })} label={form.active ? "فعال" : "غیرفعال"} hint={form.active ? "در بازه‌ی زمانی‌اش اعمال می‌شود" : "روی قیمت‌ها اثری ندارد"} />
            {/* با اسکرولِ فهرستِ محصولات هم ذخیره در دسترس می‌ماند. */}
            <Button type="submit" loading={saving} className="mt-4 w-full">{ruleId ? "ذخیره تغییرات" : "ساخت تخفیف"}</Button>
          </div>
        </aside>
      </div>
    </form>
  );
}
