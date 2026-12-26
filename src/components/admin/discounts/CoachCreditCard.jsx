"use client";

import { getUserFullName } from "base/utils/userName";
import { useAdminPermissions } from "@/components/admin/AdminPermissionProvider";
import DiscountRow, { RowActions, Tag, dateRange, statusOf } from "./DiscountRow";

const TARGET_LABELS = { all: "همه محصولات", product: "محصول خاص", category: "دسته‌بندی", serie: "سری" };
const fa = (value) => Number(value || 0).toLocaleString("fa-IR");

export default function CoachCreditCard({ rule, onEdit, onDelete, onToggle }) {
  // این تب زیرِ ماژول «مربیان» است، نه «تخفیف‌ها» — همان تفکیکی که
  // /api/admin/coach-credits دارد.
  const { can } = useAdminPermissions();
  const canManage = can("coaches.manageCredits");
  const percent = rule.credit?.kind === "percent";
  const { minPurchaseAmount, onlyNewStudents } = rule.conditions || {};

  return (
    <DiscountRow
      value={percent ? `${fa(rule.credit.value)}٪` : fa(rule.credit?.value)}
      unit={percent ? "از مبلغ خرید" : "تومان ثابت"}
      title={rule.title}
      status={statusOf(rule)}
      tags={<><Tag>{rule.scope === "all_coaches" ? "همه مربیان" : "مربی خاص"}</Tag><Tag>{TARGET_LABELS[rule.targetType] || rule.targetType}</Tag></>}
      meta={[
        rule.scope === "specific_coach" && rule.coach &&
          `مربی: ${getUserFullName(rule.coach, rule.coach.phone)}${rule.coach.coachCode ? ` (${rule.coach.coachCode})` : ""}`,
        dateRange(rule),
        `اولویت ${fa(rule.priority)}`,
        `کردیت پرداختی ${fa(rule.totalCreditPaid)} تومان`,
        `تعداد اعمال ${fa(rule.triggerCount)}`,
        minPurchaseAmount > 0 && `حداقل خرید ${fa(minPurchaseAmount)} تومان`,
        onlyNewStudents && "فقط شاگرد جدید",
      ]}
    >
      {canManage && (
        <RowActions
          name={rule.title}
          active={rule.active}
          onToggle={() => onToggle(rule._id, rule.active)}
          onEdit={() => onEdit(rule)}
          onDelete={() => onDelete(rule._id)}
        />
      )}
    </DiscountRow>
  );
}
