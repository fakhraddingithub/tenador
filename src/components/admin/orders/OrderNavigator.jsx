"use client";

/**
 * «قبلی / بعدی» بالای صفحه‌ی سفارش.
 *
 * زمینه در URL است (`?from=user` یا فیلترهای لیست)، پس با رفرش هم می‌ماند و عیناً به
 * سفارشِ بعدی منتقل می‌شود. بدون زمینه (مثلاً ورود از اعلان) کلِ لیستِ سفارشات.
 *
 * دکمه است نه <Link>: NavigationLoader کلیکِ لینک‌ها را به router.push تبدیل می‌کند.
 * replace لازم است تا «بازگشت» مرورگر به لیست یا صفحه‌ی کاربر برگردد، نه سفارشِ قبلی.
 */
import { useEffect, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";

const buttonClass = `flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-bold text-gray-600 transition
  enabled:cursor-pointer enabled:hover:bg-white enabled:hover:text-[var(--color-primary)] disabled:opacity-30`;

export default function OrderNavigator({ orderId }) {
  const router = useRouter();
  const query = useSearchParams().toString();
  const [neighbors, setNeighbors] = useState({});
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/admin/orders/${orderId}/neighbors?${query}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : {}))
      .then(setNeighbors)
      .catch(() => {}); // دکمه‌ها غیرفعال می‌مانند؛ خودِ صفحه‌ی سفارش به این وابسته نیست
    return () => controller.abort();
  }, [orderId, query]);

  const button = (order, label, children) => (
    <button type="button" disabled={!order || pending} className={buttonClass}
      title={order ? `${label}: ${order.trackingCode}` : undefined}
      onClick={() => startTransition(() =>
        router.replace(`/p-admin/admin-orders/${order._id}${query ? `?${query}` : ""}`))}>
      {children}
    </button>
  );

  const scope = new URLSearchParams(query);
  const label = scope.get("from") === "user" ? "سفارش‌های این کاربر"
    : ["search", "paymentStatus", "fulfillmentStatus", "paymentMethod"].some((key) => scope.get(key))
      ? "لیست فیلترشده" : "همه‌ی سفارشات";

  return (
    <nav aria-label="جابه‌جایی بین سفارش‌ها" dir="rtl"
      className="mx-auto flex max-w-4xl items-center justify-between px-5 pt-3">
      {button(neighbors.previous, "سفارش قبلی", <><ChevronRight size={14} /> قبلی</>)}
      <span className="text-[11px] text-gray-400">{label}</span>
      {button(neighbors.next, "سفارش بعدی", <>بعدی <ChevronLeft size={14} /></>)}
    </nav>
  );
}
