"use client";

import { useAdminPermissions } from "@/components/admin/AdminPermissionProvider";
import { DISCOUNT_LEVELS, DISCOUNT_ROLES, DISCOUNT_TYPE_LABELS } from "@/lib/discountRuleInput";
import DiscountRow, { RowActions, Tag, dateRange, statusOf } from "./DiscountRow";

const fa = (value) => Number(value || 0).toLocaleString("fa-IR");

function scopeOf(rule) {
  const count = fa(rule.targets?.length);
  switch (rule.type) {
    case "global": return "کل فروشگاه";
    case "product": return `${count} محصول`;
    case "userRole": return rule.targetRoles.map((role) => DISCOUNT_ROLES[role] || role).join("، ");
    case "userLevel": return rule.targetLevels.map((level) => DISCOUNT_LEVELS[level] || level).join("، ");
    case "cartValue": return `سبد از ${fa(rule.conditions?.minCartValue)} تومان`;
    default: return `${count} ${DISCOUNT_TYPE_LABELS[rule.type]}${rule.targetBrands?.length ? ` · فقط ${fa(rule.targetBrands.length)} برند` : ""}`;
  }
}

export default function DiscountRuleCard({ rule, onDelete, onToggle }) {
  // فعال/غیرفعال کردن یک PATCH است، پس زیرِ discounts.edit می‌رود.
  const { can } = useAdminPermissions();
  const canEdit = can("discounts.edit");
  const canDelete = can("discounts.delete");
  const percent = rule.discount?.kind === "percent";
  const { minCartValue, onlyFirstOrders } = rule.conditions || {};
  const status = statusOf(rule);
  const full = rule.usageLimit != null && (rule.usedCount || 0) >= rule.usageLimit;

  return (
    <DiscountRow
      value={percent ? `${fa(rule.discount.value)}٪` : fa(rule.discount?.value)}
      unit={percent ? "تخفیف" : "یورو تخفیف"}
      title={rule.title}
      status={full && status === "live" ? "full" : status}
      tags={<Tag>{DISCOUNT_TYPE_LABELS[rule.type] || rule.type}</Tag>}
      meta={[
        scopeOf(rule),
        dateRange(rule),
        `اولویت ${fa(rule.priority)}`,
        rule.discount?.maxAmount > 0 && `سقف ${fa(rule.discount.maxAmount)} تومان`,
        rule.combinable && "قابل ترکیب",
        rule.type !== "cartValue" && minCartValue > 0 && `حداقل سبد ${fa(minCartValue)} تومان`,
        onlyFirstOrders && "فقط اولین سفارش",
        rule.usageLimit > 0 && `استفاده ${fa(rule.usedCount)} از ${fa(rule.usageLimit)}`,
      ]}
      note={rule.note}
    >
      {(canEdit || canDelete) && (
        <RowActions
          name={rule.title}
          active={rule.active}
          onToggle={canEdit && (() => onToggle(rule._id, rule.active))}
          editHref={canEdit && `/p-admin/discounts/rules/${rule._id}`}
          onDelete={canDelete && (() => onDelete(rule._id))}
        />
      )}
    </DiscountRow>
  );
}
