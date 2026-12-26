"use client";

import { toast } from "react-toastify";
import { Copy } from "lucide-react";
import { useAdminPermissions } from "@/components/admin/AdminPermissionProvider";
import DiscountRow, { RowActions, Tag, dateRange, statusOf } from "./DiscountRow";

const APPLICABLE_LABELS = { all: "همه محصولات", product: "محصولات خاص", brand: "برندهای خاص", category: "دسته‌بندی‌های خاص" };
const fa = (value) => Number(value || 0).toLocaleString("fa-IR");

export default function CouponCard({ coupon, onEdit, onDelete, onToggle }) {
  const { can } = useAdminPermissions();
  // کدِ ساخته‌ی مربی از این‌جا تغییر نمی‌کند.
  const canEdit = can("discounts.edit") && !coupon.createdByCoach;
  const canDelete = can("discounts.delete") && !coupon.createdByCoach;
  const status = statusOf(coupon);
  const full = coupon.usageLimit != null && (coupon.usedCount || 0) >= coupon.usageLimit;
  const percent = coupon.discount?.kind === "percent";

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(coupon.code);
      toast.success(`کد «${coupon.code}» کپی شد`);
    } catch {
      toast.error("کپی کد ناموفق بود");
    }
  };

  return (
    <DiscountRow
      value={percent ? `${fa(coupon.discount.value)}٪` : fa(coupon.discount?.value)}
      unit={percent ? "تخفیف" : "تومان تخفیف"}
      title={
        <button type="button" onClick={copyCode} title="کپی کد" dir="ltr" className="inline-flex items-center gap-1.5 break-all font-mono tracking-widest hover:text-[var(--color-primary)]">
          {coupon.code}<Copy size={13} aria-hidden="true" />
        </button>
      }
      status={full && status === "live" ? "full" : status}
      tags={<><Tag>{APPLICABLE_LABELS[coupon.applicableTo] || coupon.applicableTo}</Tag>{coupon.coachName && <Tag>{coupon.coachName}</Tag>}</>}
      meta={[
        dateRange(coupon),
        `استفاده‌شده ${fa(coupon.usedCount)}${coupon.usageLimit != null ? ` از ${fa(coupon.usageLimit)}` : " (بدون سقف کل)"}`,
        coupon.perUserLimit != null && `هر کاربر ${fa(coupon.perUserLimit)} بار`,
        coupon.minCartValue > 0 && `حداقل سبد ${fa(coupon.minCartValue)} تومان`,
        coupon.applicableTo !== "all" && coupon.targets?.length > 0 && `${fa(coupon.targets.length)} هدف انتخاب‌شده`,
      ]}
    >
      {(canEdit || canDelete) && (
        <RowActions
          name={coupon.code}
          active={coupon.active}
          onToggle={canEdit && (() => onToggle(coupon._id, coupon.active))}
          onEdit={canEdit && (() => onEdit(coupon))}
          onDelete={canDelete && (() => onDelete(coupon._id))}
        />
      )}
    </DiscountRow>
  );
}
