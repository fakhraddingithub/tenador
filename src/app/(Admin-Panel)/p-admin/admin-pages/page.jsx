"use client";

/**
 * صفحات سایت (فاز ۲) — «صفحه‌ی اصلی» به‌عنوان تب داخلی همین صفحه ادغام شد.
 * چهار تب: «صفحه اصلی سایت» (ویترین)، «صفحات محتوایی»، «صفحه تخفیف‌ها» و «فوتر سایت».
 * منطق موجودِ PagesList و بخش‌های admin-home کاملاً حفظ می‌شود.
 * URL-sync سبک: ?tab=home|content|discounts|footer
 */
import { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import { FaFileAlt, FaHome } from "react-icons/fa";
import { FiBookOpen, FiChevronLeft, FiGrid, FiImage, FiLayers, FiLayout, FiPercent, FiTrendingUp, FiAward } from "react-icons/fi";

import SectionTabs from "@/components/admin/SectionTabs";
import PagesList from "@/components/admin/pages/PagesList";
import DiscountsPageManager from "@/components/admin/pages/DiscountsPageManager";
import FooterManager from "@/components/admin/pages/FooterManager";
import { useAdminPermissions } from "@/components/admin/AdminPermissionProvider";
import { ADMIN_TAB_PERMISSIONS } from "@/lib/permissions";

const ORDER = ["home", "content", "discounts", "footer"];
const VALID = new Set(ORDER);

const HOME_SECTIONS = [
  {
    href: "/p-admin/admin-home/slider",
    icon: FiImage,
    title: "اسلایدر اصلی",
    desc: "مدیریت تصاویر، متون و ترتیب اسلایدهای صفحه اول.",
  },
  {
    href: "/p-admin/admin-home/banners",
    icon: FiGrid,
    title: "بنرهای گرید",
    desc: "بنر افقی بزرگ، بنرهای عمودی کناری و نوار پایین صفحه.",
  },
  {
    href: "/p-admin/admin-home/product-sliders",
    icon: FiTrendingUp,
    title: "اسلایدرهای محصول",
    desc: "چیدمان محصولات «پرفروش‌ها» و «شگفت‌انگیزها».",
  },
  {
    href: "/p-admin/admin-home/roland-garros",
    icon: FiAward,
    title: "بنر رولند گاروس",
    desc: "ویرایش متون، تصویر و لینک دکمه‌ی بنر رولند گاروس.",
  },
  {
    href: "/p-admin/admin-home/featured-articles",
    icon: FiBookOpen,
    title: "مقالات منتخب",
    desc: "انتخاب مقاله منتشرشده برای هر یک از ۸ جایگاه پازل صفحه اصلی.",
  },
  {
    href: "/p-admin/admin-home/custom-sections",
    icon: FiLayers,
    title: "سکشن‌های کاستوم",
    desc: "ساخت سکشن با بلوک‌های مقاله و انتخاب جایگاهش در صفحه اصلی.",
  },
];

function HomeSectionsPanel() {
  const { canRoute } = useAdminPermissions();
  // کارتِ «سایر بخش‌ها» عمداً placeholder است (href="#")، پس از فیلترِ روت
  // مستثناست؛ بقیه اگر مجاز نباشند اصلاً رندر نمی‌شوند.
  const sections = HOME_SECTIONS.filter((sec) => sec.disabled || canRoute(sec.href));

  return (
    <div className="grid sm:grid-cols-2 gap-4 max-w-4xl">
      {sections.map((sec, i) => (
        <motion.div
          key={sec.href + i}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.05, duration: 0.25 }}
        >
          <Link
            href={sec.disabled ? "#" : sec.href}
            onClick={sec.disabled ? (e) => e.preventDefault() : undefined}
            className={`group block border overflow-hidden transition-all duration-200 ${
              sec.disabled ? "opacity-60 cursor-not-allowed" : "hover:-translate-y-0.5 hover:shadow-lg"
            }`}
            style={{
              background: "var(--admin-card)",
              borderColor: "var(--admin-border)",
              borderRadius: "var(--admin-radius)",
            }}
          >
            <div
              className="h-1 w-full"
              style={{
                background: sec.disabled
                  ? "var(--admin-border)"
                  : "linear-gradient(90deg, var(--color-primary), var(--color-secondary))",
              }}
            />
            <div className="p-5">
              <div className="flex items-start justify-between mb-3">
                <div
                  className="w-10 h-10 flex items-center justify-center transition-transform group-hover:scale-105"
                  style={{
                    background: sec.disabled ? "var(--admin-bg)" : "var(--color-primary-soft)",
                    color: sec.disabled ? "var(--admin-text-muted)" : "var(--color-primary)",
                    borderRadius: "var(--admin-radius)",
                  }}
                >
                  <sec.icon size={17} />
                </div>
                {sec.disabled && (
                  <span
                    className="text-[10px] font-bold px-2 py-0.5"
                    style={{
                      background: "var(--color-secondary-soft)",
                      color: "var(--admin-warning)",
                      borderRadius: "999px",
                    }}
                  >
                    به‌زودی
                  </span>
                )}
              </div>
              <h3 className="text-sm font-bold mb-1" style={{ color: "var(--admin-text)" }}>
                {sec.title}
              </h3>
              <p className="text-xs font-bold leading-relaxed mb-3" style={{ color: "var(--admin-text-muted)" }}>
                {sec.desc}
              </p>
              {!sec.disabled && (
                <div
                  className="flex items-center gap-1.5 text-xs font-bold group-hover:gap-2 transition-all"
                  style={{ color: "var(--color-primary)" }}
                >
                  ورود به بخش <FiChevronLeft size={13} />
                </div>
              )}
            </div>
          </Link>
        </motion.div>
      ))}
    </div>
  );
}

function AdminPagesContent() {
  const router = useRouter();
  const search = useSearchParams();
  const initial = search.get("tab");

  // همان نگاشتی که middleware با آن `?tab=` را می‌سنجد — نه یک کپیِ موازی.
  const { can } = useAdminPermissions();
  const allows = (value) => {
    const keys = ADMIN_TAB_PERMISSIONS[`/p-admin/admin-pages?tab=${value}`];
    return Array.isArray(keys) && keys.length > 0 && can(keys);
  };

  const [tab, setTab] = useState(
    () => (VALID.has(initial) && allows(initial) ? initial : ORDER.find(allows) || null)
  );

  const tabs = useMemo(
    () =>
      [
        { value: "home", label: "صفحه اصلی سایت", icon: FaHome },
        { value: "content", label: "صفحات محتوایی", icon: FaFileAlt },
        { value: "discounts", label: "صفحه تخفیف‌ها", icon: FiPercent },
        { value: "footer", label: "فوتر سایت", icon: FiLayout },
      ].filter((t) => allows(t.value)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [can]
  );

  const handleChange = (v) => {
    setTab(v);
    const params = new URLSearchParams(Array.from(search.entries()));
    params.set("tab", v);
    router.replace(`/p-admin/admin-pages?${params.toString()}`, { scroll: false });
  };

  return (
    <div dir="rtl">
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 mb-6">
        <div className="flex items-center gap-3">
          <div
            className="w-10 h-10 flex items-center justify-center"
            style={{
              background: "var(--color-primary-soft)",
              color: "var(--color-primary)",
              borderRadius: "var(--admin-radius)",
            }}
          >
            <FaFileAlt size={16} />
          </div>
          <div>
            <h1 className="text-lg font-bold" style={{ color: "var(--admin-text)" }}>
              صفحات سایت
            </h1>
            <p className="text-xs font-bold mt-0.5" style={{ color: "var(--admin-text-muted)" }}>
              مدیریت ویترین صفحه اصلی، محتوای صفحات اطلاع‌رسانی، صفحه تخفیف‌ها و فوتر
            </p>
          </div>
        </div>
        <SectionTabs tabs={tabs} value={tab} onChange={handleChange} />
      </div>

      <div className="min-w-0">
        {/* برابریِ صریح: با `else` ی قبلی، تبِ null هم فهرستِ صفحات را نشان می‌داد */}
        {tab === "home" && <HomeSectionsPanel />}
        {tab === "content" && <PagesList />}
        {tab === "discounts" && <DiscountsPageManager />}
        {tab === "footer" && <FooterManager />}
      </div>
    </div>
  );
}

export default function AdminPagesRoot() {
  return (
    <Suspense fallback={null}>
      <AdminPagesContent />
    </Suspense>
  );
}
