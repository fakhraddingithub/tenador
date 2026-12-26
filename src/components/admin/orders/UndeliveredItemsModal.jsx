"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, Loader2, Truck, X } from "lucide-react";
import { getUserFullName } from "base/utils/userName";
import { useAdminPermissions } from "@/components/admin/AdminPermissionProvider";
import { DeliveryTable } from "@/components/admin/users/UserItems";

/** اقلام سفارش‌داده‌شده ولی تحویل‌نشده‌ی همه‌ی سفارش‌ها */
export default function UndeliveredItemsModal({ onClose }) {
  const { can } = useAdminPermissions();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/admin/orders/undelivered-items", { signal: controller.signal })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.message || "خطا در دریافت اقلام");
        setRows(data.rows);
      })
      .catch((e) => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const renderUser = ({ user }) => {
    if (!user) return "کاربر حذف‌شده";
    const name = getUserFullName(user, user.phone || "بدون نام");
    return can("users.view")
      ? <Link prefetch={false} className="hover:underline" href={`/p-admin/users/${user._id}`}>{name}</Link>
      : name;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center" dir="rtl">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby="undelivered-items-title"
        className="relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:max-w-4xl sm:rounded-3xl">
        <div className="flex items-center gap-2.5 border-b border-gray-100 px-5 py-4">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--color-primary)]">
            <Truck size={15} className="text-white" />
          </div>
          <h2 id="undelivered-items-title" className="text-sm font-black text-gray-900">اقلام تحویل داده نشده</h2>
          {rows && (
            <span className="text-xs text-gray-500">
              {rows.reduce((n, row) => n + row.quantity, 0).toLocaleString("fa-IR")} عدد
            </span>
          )}
          <button type="button" aria-label="بستن" autoFocus onClick={onClose}
            className="mr-auto flex h-8 w-8 items-center justify-center rounded-lg text-gray-400 transition hover:bg-gray-100 hover:text-gray-600">
            <X size={18} />
          </button>
        </div>
        <div className="overflow-y-auto p-4 sm:p-5">
          {error ? (
            <p role="alert" className="flex flex-col items-center gap-2 py-16 text-sm font-bold text-gray-500">
              <AlertCircle size={32} className="text-red-400" /> {error}
            </p>
          ) : rows ? (
            <DeliveryTable rows={rows} renderUser={renderUser} renderCode={(order) => (
              <Link prefetch={false} className="hover:underline" href={`/p-admin/admin-orders/${order._id}`}>
                {order.trackingCode}
              </Link>
            )} />
          ) : (
            <p className="flex flex-col items-center gap-3 py-16 text-sm text-gray-400">
              <Loader2 size={26} className="animate-spin text-[var(--color-primary)]" /> در حال بارگذاری...
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
