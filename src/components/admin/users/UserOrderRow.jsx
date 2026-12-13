import { useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import Image from "next/image";
import { ChevronLeft } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";

export function Thumbnail({ line }) {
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
      <Image src={line.image} width={24} height={24} alt="" className="size-6 rounded object-contain" />
      {preview && createPortal(
        <Image src={line.image} alt={line.name} width={152} height={152} style={preview}
          className="pointer-events-none fixed z-[9999] size-[152px] rounded-xl border border-gray-100 bg-white object-contain p-2 shadow-xl" />,
        document.body
      )}
    </button>
  );
}

export default function UserOrderRow({ row, toman }) {
  const [open, setOpen] = useState(false);
  const { order, payment, fulfillment, date } = row;
  const toggle = () => setOpen(value => !value);
  return (
    <>
      <tr onClick={order.lines ? toggle : undefined}
        className={`whitespace-nowrap transition-colors hover:bg-gray-50/60 ${order.lines ? "cursor-pointer" : ""}`}>
        <td className="p-2.5 font-mono font-bold text-gray-700">
          <div className="flex items-center gap-1">
            {order.lines && <button type="button" aria-expanded={open} aria-label="اقلام سفارش"
              className="cursor-pointer p-1" onClick={e => { e.stopPropagation(); toggle(); }}>
              <ChevronLeft size={13} className={`transition-transform ${open ? "-rotate-90" : ""}`} />
            </button>}
            <Link href={`/p-admin/admin-orders/${order._id}`} prefetch={false}
              className="hover:underline hover:text-[var(--color-primary)]" onClick={e => e.stopPropagation()}>
              {order.trackingCode || "—"}
            </Link>
          </div>
        </td>
        <td className="p-2.5 font-bold text-gray-700">{toman}</td>
        <td className="p-2.5 font-bold text-gray-700"><bdi dir="ltr">{payment.priceEUR == null ? "—" : `${payment.priceEUR}€`}</bdi></td>
        <td className="p-2.5">
          <span className={`rounded-full px-2 py-0.5 font-bold ${payment.cls}`}>
            {payment.label}{payment.partial && <> <bdi dir="ltr">{payment.paidEUR}€</bdi></>}
          </span>
        </td>
        <td className="p-2.5"><span className={`rounded-full px-2 py-0.5 font-bold ${fulfillment.cls || ""}`}>{fulfillment.label}</span></td>
        <td className="p-2.5 font-mono text-gray-400">{date}</td>
      </tr>
      <AnimatePresence initial={false}>
        {open && <motion.tr key="lines" exit={{ opacity: 0 }}>
          <td colSpan={6} className="p-0">
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.18 }}
              className="overflow-hidden bg-gray-50/60 px-3 text-[11px] text-gray-600">
              {!order.lines.length && <p className="py-3">قلمی ثبت نشده است.</p>}
              {order.lines.map((line, index) => (
                <div key={index} className={`flex items-center gap-2 border-b border-gray-100 py-2 last:border-0 ${line.isSelection ? "pr-6" : ""}`}>
                  <Thumbnail line={line} />
                  <span className="max-w-64 font-bold">{line.name}</span>
                  <span className="whitespace-nowrap text-gray-500">{line.quantity} عدد</span>
                  <div className="mr-auto text-left leading-5">
                    {line.statuses.map((status, i) => <p key={i}><bdi>{status}</bdi></p>)}
                  </div>
                </div>
              ))}
            </motion.div>
          </td>
        </motion.tr>}
      </AnimatePresence>
    </>
  );
}
