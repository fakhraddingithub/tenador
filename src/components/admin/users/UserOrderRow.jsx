import { useState } from "react";
import { DeliveryTable } from "./UserItems";
import Link from "next/link";
import { deliveryRows, formatEuroAmount } from "./userOrderReport";
import { ChevronLeft } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";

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
        <td className="p-2.5 font-bold text-gray-700"><bdi dir="ltr">{formatEuroAmount(payment.priceEUR)}</bdi></td>
        <td className="p-2.5">
          <span title={payment.label} className={`rounded-full px-2 py-0.5 font-bold ${payment.cls}`}>
            <bdi dir="ltr">{formatEuroAmount(payment.paidEUR)}</bdi>
          </span>
        </td>
        <td className="p-2.5 font-bold text-gray-700"><bdi dir="ltr">{formatEuroAmount(payment.remainingEUR)}</bdi></td>
        <td className="p-2.5"><span className={`rounded-full px-2 py-0.5 font-bold ${fulfillment.cls || ""}`}>{fulfillment.label}</span></td>
        <td className="p-2.5 font-mono text-gray-400">{date}</td>
      </tr>
      <AnimatePresence initial={false}>
        {open && <motion.tr key="lines" exit={{ opacity: 0 }}>
          <td colSpan={7} className="p-0">
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.18 }}
              className="overflow-hidden bg-gray-50/60 px-3 text-[11px] text-gray-600">
              <DeliveryTable rows={deliveryRows([order])} />
            </motion.div>
          </td>
        </motion.tr>}
      </AnimatePresence>
    </>
  );
}
