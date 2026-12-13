import { useState } from "react";
import Link from "next/link";
import { itemRows } from "./userOrderReport";
import { Thumbnail } from "./UserOrderRow";

const filters = [
  ["all", "همه وضعیت‌ها"], ["delivered", "تحویل شده"], ["pending", "تحویل نشده"],
  ["france", "فرانسه"], ["transit", "در مسیر و گمرک"], ["iran", "ایران"], ["unknown", "نامشخص"],
];

export default function UserItems({ orders }) {
  const [code, setCode] = useState("all");
  const [status, setStatus] = useState("all");
  const rows = itemRows(orders, code, status);
  const unavailable = orders.some(o => o.lines?.some(l => l.parts.some(p => p.unavailable)));
  const style = "rounded-lg border border-gray-200 bg-white px-2 py-2 text-xs font-bold text-gray-700";
  return <>
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <select aria-label="کد رهگیری کالا" className={style} value={code} onChange={e => setCode(e.target.value)}>
        <option value="all">همه اقلام</option>
        <option value="yes">دارای کد رهگیری</option>
        <option value="no">بدون کد رهگیری</option>
      </select>
      <select aria-label="وضعیت کالا" className={style} value={status} onChange={e => setStatus(e.target.value)}>
        {filters.map(([key, title]) => <option key={key} value={key}>{title}</option>)}
      </select>
      <span aria-live="polite" className="mr-auto text-xs text-gray-500">
        {rows.reduce((n, r) => n + r.part.quantity, 0).toLocaleString("fa-IR")} عدد
      </span>
    </div>
    {unavailable && <p className="pb-2 text-xs text-amber-700">اقلامی که اطلاعات رهگیری آن‌ها در دسترس نیست فقط در فهرست کامل نمایش داده می‌شوند.</p>}
    <div className="max-h-[480px] overflow-auto">
      <table className="w-full text-right text-xs">
        <thead className="sticky top-0 bg-white text-gray-500">
          <tr>{["کالا و تعداد", "وضعیت و رهگیری", "کد سفارش"].map(h => <th key={h} className="p-2.5">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map(({ order, line, part }, i) => (
            <tr key={order._id + "-" + i} className="border-t border-gray-100 hover:bg-gray-50">
              <td className="p-2.5">
                <div className="flex items-center gap-2">
                  <Thumbnail line={line} />
                  <div className="min-w-28 font-bold text-gray-700">
                    {line.name}
                    <p className="mt-1 text-[11px] font-normal text-gray-500">{part.quantity} عدد {line.variant} {line.isSelection && "· جانبی"}</p>
                  </div>
                </div>
              </td>
              <td className="p-2.5">
                <span className={part.status === "DELIVERED" ? "text-emerald-700" : "text-gray-700"}>{part.label}</span>
                {!part.unavailable && <p className="mt-1 text-[11px] text-gray-500"><bdi>{part.code || (part.status ? "بدون کد · دستی" : "بدون کد")}</bdi></p>}
              </td>
              <td className="p-2.5">
                <Link prefetch={false} className="font-mono font-bold text-[var(--color-primary)] hover:underline"
                  href={`/p-admin/admin-orders/${order._id}`}>{order.trackingCode || order._id}</Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p className="py-6 text-center text-xs text-gray-500">قلمی با این مشخصات پیدا نشد.</p>}
    </div>
  </>;
}
