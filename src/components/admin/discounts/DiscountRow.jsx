"use client";

import Link from "next/link";
import { Pencil, Trash2 } from "lucide-react";

/** کلاسِ مشترکِ کادرهای فرم‌های این بخش. */
export const inputCls = "be-input min-h-10 w-full";

const STATUS = {
  live: { text: "فعال", cls: "bg-[var(--color-primary-soft)] text-[var(--color-primary)]" },
  scheduled: { text: "زمان‌بندی‌شده", cls: "bg-blue-50 text-blue-700" },
  expired: { text: "منقضی", cls: "bg-red-50 text-red-600" },
  full: { text: "ظرفیت تکمیل", cls: "bg-amber-50 text-amber-700" },
  off: { text: "غیرفعال", cls: "bg-gray-100 text-gray-500" },
};

export function statusOf({ active, startAt, endAt }) {
  const now = new Date();
  if (!active) return "off";
  if (endAt && new Date(endAt) < now) return "expired";
  if (startAt && new Date(startAt) > now) return "scheduled";
  return "live";
}

export const faDate = (date) =>
  new Date(date).toLocaleDateString("fa-IR", { timeZone: "Asia/Tehran", year: "numeric", month: "short", day: "numeric" });

/** «از … تا …»؛ null وقتی هیچ محدودیتِ زمانی ندارد. */
export function dateRange({ startAt, endAt }) {
  const parts = [startAt && `از ${faDate(startAt)}`, endAt && `تا ${faDate(endAt)}`].filter(Boolean);
  return parts.length ? parts.join(" ") : "بدون محدودیت زمانی";
}

export const Tag = ({ children }) => (
  <span className="rounded border border-[var(--admin-border)] bg-[var(--admin-bg)] px-2 py-0.5 text-[11px] font-bold text-[var(--admin-text-muted)]">{children}</span>
);

/** ردیفِ مشترکِ هر چهار تبِ تخفیف: مقدار، عنوان و وضعیت، جزئیات، عملیات. */
export default function DiscountRow({ value, unit, title, status, tags, meta = [], note, children }) {
  const { text, cls } = STATUS[status];
  return (
    <article className="a-card flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:gap-4">
      <div className={`flex min-h-16 shrink-0 items-baseline justify-center gap-1 rounded-md px-3 py-4 sm:w-28 sm:flex-col sm:items-center sm:gap-0 sm:py-2.5 ${status === "live"
        ? "bg-[var(--color-primary)] text-white"
        : "bg-[var(--admin-bg)] text-[var(--admin-text-muted)]"}`}
      >
        <strong className="text-xl font-black leading-7">{value}</strong>
        <span className="text-[11px] font-bold opacity-80">{unit}</span>
      </div>
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="min-w-0 text-sm font-black text-[var(--admin-text)]">{title}</h3>
          <span className={`rounded px-2 py-0.5 text-[11px] font-bold ${cls}`}>{text}</span>
          {tags}
        </div>
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--admin-text-muted)]">
          {meta.filter(Boolean).map((item) => <span key={item}>{item}</span>)}
        </p>
        {note && <p className="line-clamp-2 text-xs text-[var(--admin-text-muted)]">یادداشت: {note}</p>}
      </div>
      {children && <div className="flex shrink-0 items-center gap-1 border-t border-[var(--admin-border)] pt-3 sm:border-0 sm:pt-0">{children}</div>}
    </article>
  );
}

const iconButton = "grid h-9 w-9 place-items-center rounded-md text-[var(--admin-text-muted)] transition-colors";

/** کلیدِ فعال/غیرفعال، ویرایش (لینک یا دکمه) و حذف؛ هر کدام فقط وقتی handlerش داده شود. */
export function RowActions({ name, active, onToggle, editHref, onEdit, onDelete }) {
  const editClass = `${iconButton} hover:bg-[var(--color-primary-soft)] hover:text-[var(--color-primary)]`;
  return (
    <>
      {onToggle && (
        <button
          type="button"
          role="switch"
          aria-checked={!!active}
          aria-label={`${name} فعال باشد`}
          title={active ? "غیرفعال کردن" : "فعال کردن"}
          onClick={onToggle}
          className={`relative me-2 h-6 w-11 shrink-0 rounded-full transition-colors ${active ? "bg-[var(--color-primary)]" : "bg-gray-300"}`}
        >
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${active ? "left-0.5" : "left-[22px]"}`} />
        </button>
      )}
      {editHref && <Link href={editHref} aria-label={`ویرایش ${name}`} title="ویرایش" className={editClass}><Pencil size={16} /></Link>}
      {onEdit && <button type="button" onClick={onEdit} aria-label={`ویرایش ${name}`} title="ویرایش" className={editClass}><Pencil size={16} /></button>}
      {onDelete && <button type="button" onClick={onDelete} aria-label={`حذف ${name}`} title="حذف" className={`${iconButton} hover:bg-red-50 hover:text-red-600`}><Trash2 size={16} /></button>}
    </>
  );
}
