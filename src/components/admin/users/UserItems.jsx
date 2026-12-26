import { useState } from "react";
import { filterDelivery } from "./userOrderReport";
import { createPortal } from "react-dom";
import Image from "next/image";

export function Thumbnail({ line, size = 24 }) {
  const [preview, setPreview] = useState(null);
  if (!line.image) return null;
  function show(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    setPreview({
      left: Math.max(4, Math.min(window.innerWidth - 156, rect.left - 158)),
      top: Math.max(4, Math.min(window.innerHeight - 156, rect.top - 64)),
    });
  }
  return (
    <button type="button" aria-label={`تصویر ${line.name}`} className="shrink-0 cursor-zoom-in"
      onMouseEnter={show} onMouseLeave={() => setPreview(null)}
      onFocus={show} onBlur={() => setPreview(null)}
      onKeyDown={e => { if (e.key === "Escape") setPreview(null); }}>
      <Image src={line.image} width={size} height={size} alt="" style={{ width: size, height: size }} className="rounded object-contain" />
      {preview && createPortal(
        <Image src={line.image} alt={line.name} width={152} height={152} style={preview}
          className="pointer-events-none fixed z-[9999] size-[152px] rounded-xl border border-gray-100 bg-white object-contain p-2 shadow-xl" />,
        document.body
      )}
    </button>
  );
}

const filters = [["delivered", "تحویل داده شده"], ["pending", "تحویل داده نشده"]];

export function DeliveryTable({ rows, renderCode, renderUser }) {
  return (
    <div className={renderCode ? "max-h-[480px] overflow-auto" : ""}>
      <table className="w-full text-right text-xs">
        <thead className="sticky top-0 bg-white text-gray-500">
          <tr>
            <th className="p-2">کالا</th>
            <th className="w-16 p-2 text-center">تعداد</th>
            <th className="w-32 p-2">وضعیت</th>
            {renderUser && <th className="w-40 p-2">کاربر</th>}
            {renderCode && <th className="w-36 p-2">کد سفارش</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ order, line, status, quantity }, i) => (
            <tr key={order._id + "-" + i} className="border-t border-gray-100">
              <td className={line.isSelection ? "p-2 pr-6" : "p-2"}>
                <div className="flex items-center gap-2">
                  <Thumbnail line={line} />
                  <div className="min-w-24 font-bold text-gray-700">
                    {line.name}
                    {line.variant && <p className="text-[11px] font-normal text-gray-500">{line.variant}</p>}
                  </div>
                </div>
              </td>
              <td className="p-2 text-center tabular-nums">{quantity.toLocaleString("fa-IR")}</td>
              <td className="whitespace-nowrap p-2 text-[11px]">
                {status === "delivered" ? <span className="text-emerald-700">تحویل داده شده</span>
                  : status === "inTransit" ? <span className="text-blue-700">در مسیر</span>
                  : status === "pending" ? <span className="text-amber-800">تحویل داده نشده</span>
                  : "اطلاعات در دسترس نیست"}
              </td>
              {renderUser && <td className="p-2 text-gray-700">{renderUser(order)}</td>}
              {renderCode && <td className="p-2 font-mono font-bold text-[var(--color-primary)]">{renderCode(order)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p className="py-5 text-center text-xs text-gray-500">قلمی برای نمایش وجود ندارد.</p>}
    </div>
  );
}

/** rows: ردیف‌های DeliveryTable از همه‌ی سفارش‌ها؛ renderCode: لینک یا دکمه‌ی کد سفارش */
export default function UserItems({ rows: allRows, renderCode }) {
  const [filter, setFilter] = useState("all");
  const rows = filterDelivery(allRows, filter);
  return <>
    <div className="mb-3 flex flex-wrap items-center gap-2">
      {filters.map(([key, label]) => (
        <button key={key} type="button" aria-pressed={filter === key}
          onClick={() => setFilter(filter === key ? "all" : key)}
          className="cursor-pointer rounded-lg border border-gray-200 px-3 py-2 text-xs font-bold text-gray-600 aria-pressed:border-[var(--color-primary)] aria-pressed:bg-[var(--color-primary)] aria-pressed:text-white">
          {label}
        </button>
      ))}
      <span aria-live="polite" className="mr-auto text-xs text-gray-500">
        {rows.reduce((n, row) => n + row.quantity, 0).toLocaleString("fa-IR")} عدد
      </span>
    </div>
    <DeliveryTable rows={rows} renderCode={renderCode} />
  </>;
}
