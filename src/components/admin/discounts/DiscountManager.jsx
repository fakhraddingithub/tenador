"use client";
// components/admin/discounts/DiscountManager.jsx
import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { toast } from "react-toastify";
import CoachCreditForm from "./CoachCreditForm";
import DiscountRuleCard from "./DiscountRuleCard";
import CoachCreditCard from "./CoachCreditCard";
import CouponForm from "./CouponForm";
import CouponCard from "./CouponCard";
import QuantityDiscountForm from "./QuantityDiscountForm";
import QuantityDiscountCard from "./QuantityDiscountCard";
import { Percent, Plus, X } from "lucide-react";
import AdminLoader from "@/components/admin/AdminLoader";
import Button from "@/components/admin/Button";
import PageHeader from "@/components/admin/PageHeader";
import { DISCOUNT_TYPE_LABELS } from "@/lib/discountRuleInput";
import { matchesSearch } from "@/lib/search";
import { confirmDelete } from "@/lib/swal";
import { useAdminPermissions } from "@/components/admin/AdminPermissionProvider";
import useSWR from "swr";

// 🟡 تخفیف‌ها، تخفیفِ تعدادی و کدهای تخفیف: کشِ کوتاه. عمداً پایین نگه داشته
// شده چون ورودیِ worker قیمت‌اند و ادمین باید اثرِ تغییرِ یک قانون را تقریباً
// بلافاصله ببیند. بعد از هر ویرایش/حذف هم mutate() صدا زده می‌شود که این
// پنجره را دور می‌زند.
const DISCOUNT_TTL = { dedupingInterval: 10_000 };

// 🔴 «کردیت مربیان» (کیف‌پول/پول) عمداً با SWR کش نمی‌شود و همان fetch مستقیم
// را نگه می‌دارد.

/**
 * تب‌ها به دو ماژولِ متفاوت تعلق دارند و همان تفکیکی را دارند که روت‌های
 * API دارند: سه تبِ اول زیرِ «تخفیف‌ها» و «کردیت مربیان» زیرِ ماژولِ «مربیان»
 * (/api/admin/coach-credits با coaches.* گیت شده است، نه discounts.*).
 */
const TABS = [
  { id: "discounts", label: "قوانین تخفیف", view: "discounts.view", create: "discounts.create", newLabel: "تخفیف جدید" },
  { id: "quantity", label: "تخفیف تعدادی", view: "discounts.view", create: "discounts.create", newLabel: "تخفیف تعدادی جدید", formLabel: "تخفیف تعدادی" },
  { id: "coupons", label: "کدهای تخفیف", view: "discounts.view", create: "discounts.create", newLabel: "کد تخفیف جدید", formLabel: "کد تخفیف" },
  { id: "coachCredits", label: "کردیت مربیان", view: "coaches.view", create: "coaches.manageCredits", newLabel: "کردیت جدید", formLabel: "قانون کردیت مربی" },
];

export default function DiscountManager() {
  const { can } = useAdminPermissions();
  const router = useRouter();

  // آرایه قبل از رندر کوتاه می‌شود و تبِ پیش‌فرض از همان فهرست می‌آید، وگرنه
  // ادمینی که فقط «کردیت مربیان» را دارد داخل تبِ قوانین تخفیف می‌افتاد.
  const visibleTabs = TABS.filter((tab) => can(tab.view));
  const [activeTab, setActiveTab] = useState(() => visibleTabs[0]?.id || null);
  const activeTabMeta = TABS.find((tab) => tab.id === activeTab);

  const [coachCredits, setCoachCredits] = useState([]);
  const [manualLoading, setManualLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [filterType, setFilterType] = useState("");
  const [filterActive, setFilterActive] = useState("");
  const [search, setSearch] = useState("");

  // ─── 🟡 تخفیف‌ها و تخفیفِ تعدادی (SWR، فقط تبِ فعال واکشی می‌شود) ───
  const discountsParams = new URLSearchParams({ limit: "500" });
  if (filterType) discountsParams.set("type", filterType);
  if (filterActive !== "") discountsParams.set("active", filterActive);

  const {
    data: discountsData,
    isLoading: discountsLoading,
    mutate: mutateDiscounts,
  } = useSWR(
    activeTab === "discounts" ? `/api/admin/discounts?${discountsParams}` : null,
    DISCOUNT_TTL,
  );

  const {
    data: quantityData,
    isLoading: quantityLoading,
    mutate: mutateQuantity,
  } = useSWR(
    activeTab === "quantity" ? "/api/admin/quantity-discounts" : null,
    DISCOUNT_TTL,
  );

  const discounts = (discountsData?.rules || []).filter((rule) => matchesSearch(search, rule.title, rule.note));
  const quantityDiscounts = quantityData?.items || [];

  // ─── 🟡 کدهای تخفیف: قانون‌اند نه موجودی، و بعد از هر تغییر mutate می‌شوند ───
  const {
    data: couponsData,
    isLoading: couponsLoading,
    mutate: mutateCoupons,
  } = useSWR(activeTab === "coupons" ? "/api/admin/coupons" : null, DISCOUNT_TTL);

  const coupons = couponsData?.coupons || [];

  // ─── 🔴 کردیت مربیان (کیف‌پول/پول): بدون کش، دقیقاً مثل قبل ───
  const fetchCoachCredits = useCallback(async () => {
    setManualLoading(true);
    try {
      const res = await fetch("/api/admin/coach-credits");
      const data = await res.json();
      setCoachCredits(data.rules || []);
    } catch {
      toast.error("خطا در دریافت کردیت‌ها");
    } finally {
      setManualLoading(false);
    }
  }, []);

  // یک microtask تأخیر تا setManualLoading(true) مستقیماً در بدنه‌ی effect اجرا
  // نشود (همان الگویی که EventList قبلاً برای این هشدار داشت).
  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      if (activeTab === "coachCredits") fetchCoachCredits();
    });
    return () => {
      cancelled = true;
    };
  }, [activeTab, fetchCoachCredits]);

  const loading =
    manualLoading ||
    (activeTab === "discounts" && discountsLoading) ||
    (activeTab === "quantity" && quantityLoading) ||
    (activeTab === "coupons" && couponsLoading);

  const API_BASE = {
    discount: "/api/admin/discounts",
    quantity: "/api/admin/quantity-discounts",
    coupon: "/api/admin/coupons",
    credit: "/api/admin/coach-credits",
  };

  // بعد از هر ساخت/ویرایش/حذف: mutate() بدونِ توجه به dedupingInterval
  // بلافاصله دوباره واکشی می‌کند، پس ادمین همیشه نتیجه‌ی کارش را می‌بیند.
  const refreshByType = (type) => {
    if (type === "discount") mutateDiscounts();
    else if (type === "quantity") mutateQuantity();
    else if (type === "coupon") mutateCoupons();
    else fetchCoachCredits();
  };

  const handleDelete = async (id, type) => {
    if (!(await confirmDelete())) return;
    const res = await fetch(`${API_BASE[type]}/${id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("حذف شد");
      refreshByType(type);
    } else {
      toast.error("خطا در حذف");
    }
  };

  const handleToggleActive = async (id, current, type) => {
    const res = await fetch(`${API_BASE[type]}/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !current }),
    });
    if (res.ok) {
      toast.success(current ? "غیرفعال شد" : "فعال شد");
      refreshByType(type);
    } else {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error || data.message || "خطا در تغییر وضعیت");
    }
  };

  const closeForm = () => { setShowForm(false); setEditItem(null); };
  const openEdit = (item) => { setEditItem(item); setShowForm(true); };

  const handleFormSuccess = () => {
    closeForm();
    if (activeTab === "quantity") mutateQuantity();
    else if (activeTab === "coupons") mutateCoupons();
    else fetchCoachCredits();
  };

  // قانونِ تخفیف صفحه‌ی خودش را دارد؛ بقیه‌ی تب‌ها فرمِ کوتاه دارند و در پنجره می‌مانند.
  const handleCreate = () => {
    if (activeTab === "discounts") router.push("/p-admin/discounts/rules/new");
    else openEdit(null);
  };

  const formProps = { initial: editItem, onSuccess: handleFormSuccess, onCancel: closeForm };
  const filtered = !!(filterType || filterActive || search);

  return (
    <div dir="rtl">
      <PageHeader
        icon={<Percent size={18} />}
        title="تخفیف‌ها و کردیت"
        subtitle="قوانین تخفیف، تخفیف تعدادی، کدهای تخفیف و کردیت مربیان"
        actions={
          <>
            {activeTabMeta && can(activeTabMeta.create) && (
              <Button icon={<Plus size={16} />} onClick={handleCreate}>{activeTabMeta.newLabel}</Button>
            )}
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="a-segmented" role="tablist" aria-label="بخش‌های تخفیف">
          {visibleTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              data-active={activeTab === tab.id}
              onClick={() => { setActiveTab(tab.id); closeForm(); }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === "discounts" && (
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="جستجوی عنوان" aria-label="جستجوی قانون تخفیف" className="be-input min-h-9 w-full sm:w-44" />
            <select value={filterType} onChange={(e) => setFilterType(e.target.value)} aria-label="نوع تخفیف" className="be-input min-h-9 flex-1 sm:flex-none">
              <option value="">همه نوع‌ها</option>
              {Object.entries(DISCOUNT_TYPE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <select value={filterActive} onChange={(e) => setFilterActive(e.target.value)} aria-label="وضعیت" className="be-input min-h-9 flex-1 sm:flex-none">
              <option value="">همه وضعیت‌ها</option>
              <option value="true">فعال</option>
              <option value="false">غیرفعال</option>
            </select>
          </div>
        )}
      </div>

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
          <div role="dialog" aria-modal="true" aria-label={activeTabMeta.formLabel} className="a-card max-h-[90vh] w-full max-w-2xl overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[var(--admin-border)] px-5 py-4">
              <h2 className="text-sm font-black text-[var(--admin-text)]">{editItem ? "ویرایش" : "ایجاد"} {activeTabMeta.formLabel}</h2>
              <button type="button" onClick={closeForm} aria-label="بستن" className="grid h-8 w-8 place-items-center rounded-md text-[var(--admin-text-muted)] hover:bg-[var(--admin-bg)]"><X size={18} /></button>
            </div>
            <div className="p-5">
              {activeTab === "quantity" ? <QuantityDiscountForm {...formProps} />
                : activeTab === "coupons" ? <CouponForm {...formProps} />
                : <CoachCreditForm {...formProps} />}
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <AdminLoader />
      ) : (
        <div className="grid gap-3">
          {activeTab === "discounts" && (discounts.length === 0 ? (
            <EmptyState text={filtered ? "قانونی با این جستجو و فیلتر پیدا نشد" : "هنوز قانون تخفیفی ساخته نشده است"} />
          ) : discounts.map((rule) => (
            <DiscountRuleCard
              key={rule._id}
              rule={rule}
              onDelete={(id) => handleDelete(id, "discount")}
              onToggle={(id, current) => handleToggleActive(id, current, "discount")}
            />
          )))}
          {activeTab === "quantity" && (quantityDiscounts.length === 0 ? (
            <EmptyState text="هیچ تخفیف تعدادی‌ای تعریف نشده است — مثلاً «۲ عدد به بالا ۱۰٪ تخفیف»" />
          ) : quantityDiscounts.map((item) => (
            <QuantityDiscountCard
              key={item._id}
              item={item}
              onEdit={openEdit}
              onDelete={(id) => handleDelete(id, "quantity")}
              onToggle={(id, current) => handleToggleActive(id, current, "quantity")}
            />
          )))}
          {activeTab === "coupons" && (coupons.length === 0 ? (
            <EmptyState text="هیچ کد تخفیفی تعریف نشده است — کاربر این کد را هنگام ثبت سفارش وارد می‌کند" />
          ) : coupons.map((coupon) => (
            <CouponCard
              key={coupon._id}
              coupon={coupon}
              onEdit={openEdit}
              onDelete={(id) => handleDelete(id, "coupon")}
              onToggle={(id, current) => handleToggleActive(id, current, "coupon")}
            />
          )))}
          {activeTab === "coachCredits" && (coachCredits.length === 0 ? (
            <EmptyState text="هیچ قانون کردیتی تعریف نشده است" />
          ) : coachCredits.map((rule) => (
            <CoachCreditCard
              key={rule._id}
              rule={rule}
              onEdit={openEdit}
              onDelete={(id) => handleDelete(id, "credit")}
              onToggle={(id, current) => handleToggleActive(id, current, "credit")}
            />
          )))}
        </div>
      )}
    </div>
  );
}

function EmptyState({ text }) {
  return (
    <div className="a-card py-16 text-center text-sm font-bold text-[var(--admin-text-muted)]">
      <Percent size={28} className="mx-auto mb-3 opacity-40" aria-hidden="true" />
      {text}
    </div>
  );
}
