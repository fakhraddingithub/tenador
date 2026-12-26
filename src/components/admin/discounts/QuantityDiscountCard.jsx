"use client";

import { useAdminPermissions } from "@/components/admin/AdminPermissionProvider";
import DiscountRow, { RowActions, Tag, dateRange, statusOf } from "./DiscountRow";

const TYPE_LABELS = { global: "همه محصولات", product: "محصول خاص", brand: "برند", serie: "سری", category: "دسته‌بندی" };
const fa = (value) => Number(value || 0).toLocaleString("fa-IR");
const amount = ({ kind, value }) => (kind === "percent" ? `${fa(value)}٪` : `${fa(value)} تومان`);

export default function QuantityDiscountCard({ item, onEdit, onDelete, onToggle }) {
  const { can } = useAdminPermissions();
  const canEdit = can("discounts.edit");
  const canDelete = can("discounts.delete");
  const tiers = item.tiers || [];
  const name = item.title || `تخفیف تعدادی ${TYPE_LABELS[item.type] || ""}`;

  return (
    <DiscountRow
      value={`${fa(Math.min(...tiers.map((tier) => tier.minQty)))}+`}
      unit="عدد"
      title={name}
      status={statusOf(item)}
      tags={<Tag>{TYPE_LABELS[item.type] || item.type}</Tag>}
      meta={[
        ...tiers.map((tier) => `${fa(tier.minQty)} عدد به بالا: ${amount(tier.discount)}`),
        item.type !== "global" && `${fa(item.targets?.length)} مورد`,
        dateRange(item),
      ]}
    >
      {(canEdit || canDelete) && (
        <RowActions
          name={name}
          active={item.active}
          onToggle={canEdit && (() => onToggle(item._id, item.active))}
          onEdit={canEdit && (() => onEdit(item))}
          onDelete={canDelete && (() => onDelete(item._id))}
        />
      )}
    </DiscountRow>
  );
}
