'use client'

/**
 * جدول «سفارش‌ها» و «پرداخت‌ها» با ردیف جمع کل.
 * صفحه‌ی کاربر در پنل ادمین و صفحه‌ی سفارش‌های خودِ مشتری هر دو همین را رندر می‌کنند.
 */
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronLeft } from "lucide-react";
import { DeliveryTable } from "@/components/admin/users/UserItems";
import { formatEuroAmount, orderTotals, paymentTotals } from "@/components/admin/users/userOrderReport";

export const ORDER_STATUS = {
  NEEDS_PURCHASE: { label: "باید خریداری شود", cls: "text-amber-700 bg-amber-50" },
  WAITING: { label: "در انتظار", cls: "text-gray-600 bg-gray-100" },
  PROCESSING: { label: "در حال پردازش", cls: "text-blue-700 bg-blue-50" },
  SENT: { label: "ارسال شده", cls: "text-indigo-700 bg-indigo-50" },
  DELIVERED: { label: "تحویل شده", cls: "text-emerald-700 bg-emerald-50" },
  CANCELED: { label: "لغو شده", cls: "text-red-600 bg-red-50" },
};

export const PAYMENT_ROW_STATUS = {
  PENDING: { label: "در انتظار", cls: "text-amber-700 bg-amber-50" },
  PAID: { label: "موفق", cls: "text-emerald-700 bg-emerald-50" },
  FAILED: { label: "ناموفق", cls: "text-red-600 bg-red-50" },
  REJECTED: { label: "رد شده", cls: "text-red-600 bg-red-50" },
};

export const PAYMENT_METHOD = { ONLINE: "آنلاین", BANK_RECEIPT: "فیش بانکی", WALLET: "کیف پول" };

export const formatToman = (n) => (Number(n) || 0).toLocaleString("fa-IR");
export const formatShortDate = (d) => (d ? new Date(d).toLocaleDateString("fa-IR") : "—");

// globals.css sets `* { direction: rtl }`, which beats dir="ltr" and moves a minus sign to the wrong side.
export const Euro = ({ children }) => <bdi dir="ltr" className="[direction:ltr]">{formatEuroAmount(children)}</bdi>;

export function Badge({ status, children }) {
  return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 font-bold ${status?.cls || ""}`}>{children}</span>;
}

function TotalLabel({ note }) {
  return (
    <th scope="row" className="whitespace-nowrap p-2.5 text-right font-black">
      جمع کل
      {note && <span className="block text-[10px] font-bold text-gray-400">{note}</span>}
    </th>
  );
}

export function StatusCounts({ counts, map }) {
  return (
    <div className="flex flex-wrap gap-1">
      {counts.map(([status, count]) => (
        <Badge key={status} status={map[status]}>{map[status]?.label || status}: {count.toLocaleString("fa-IR")}</Badge>
      ))}
    </div>
  );
}

function OrderRow({ row, code, actions }) {
  const [open, setOpen] = useState(false);
  const { order, payment, fulfillment, date, delivery } = row;
  const toggle = () => setOpen(value => !value);
  return (
    <>
      <tr onClick={delivery ? toggle : undefined}
        className={`whitespace-nowrap transition-colors hover:bg-gray-50/60 ${delivery ? "cursor-pointer" : ""}`}>
        <td className="p-2.5 font-mono font-bold text-gray-700">
          <div className="flex items-center gap-1">
            {delivery && <button type="button" aria-expanded={open} aria-label="اقلام سفارش"
              className="cursor-pointer p-1" onClick={e => { e.stopPropagation(); toggle(); }}>
              <ChevronLeft size={13} className={`transition-transform ${open ? "-rotate-90" : ""}`} />
            </button>}
            <span onClick={e => e.stopPropagation()}>{code}</span>
          </div>
        </td>
        <td className="p-2.5 font-bold text-gray-700">{formatToman(order.totalPrice)}</td>
        <td className="p-2.5 font-bold text-gray-700"><Euro>{payment.priceEUR}</Euro></td>
        <td className="p-2.5">
          <span title={payment.label} className={`rounded-full px-2 py-0.5 font-bold ${payment.cls}`}>
            <Euro>{payment.paidEUR}</Euro>
          </span>
        </td>
        <td className="p-2.5 font-bold text-gray-700"><Euro>{payment.remainingEUR}</Euro></td>
        <td className="p-2.5"><Badge status={fulfillment}>{fulfillment.label}</Badge></td>
        <td className="p-2.5 font-mono text-gray-400">{date}</td>
      </tr>
      <AnimatePresence initial={false}>
        {open && <motion.tr key="lines" exit={{ opacity: 0 }}>
          <td colSpan={7} className="p-0">
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.18 }}
              className="overflow-hidden bg-gray-50/60 px-3 text-[11px] text-gray-600">
              <DeliveryTable rows={delivery} />
              {actions && <div className="flex flex-wrap gap-2 pb-3 pt-1">{actions}</div>}
            </motion.div>
          </td>
        </motion.tr>}
      </AnimatePresence>
    </>
  );
}

function Table({ columns, children, footer }) {
  return (
    <div className="overflow-x-auto -mx-1">
      <table className="w-full text-right text-xs">
        <thead>
          <tr className="text-[11px] font-bold text-gray-400 border-b" style={{ borderColor: "#f0ede9" }}>
            {columns.map(label => <th key={label} className="whitespace-nowrap p-2.5">{label}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#f5f3f0]">{children}</tbody>
        <tfoot>
          <tr className="border-t-2 bg-gray-50 font-black text-gray-800" style={{ borderColor: "#e8e4df" }}>{footer}</tr>
        </tfoot>
      </table>
    </div>
  );
}

const None = () => <td className="p-2.5 text-gray-400">—</td>;

/**
 * rows: [{ order, date, payment: orderPayment(order), fulfillment, delivery }]
 * delivery = ردیف‌های DeliveryTable، یا null وقتی اقلام در دسترس نیست (ردیف باز نمی‌شود).
 */
export function OrdersTable({ rows, statusMap = ORDER_STATUS, renderCode, renderActions }) {
  const total = orderTotals(rows);
  return (
    <Table
      columns={["کد رهگیری", "مبلغ (تومان)", "مبلغ یورویی (€)", "پرداخت (€)", "باقی‌مانده (€)", "وضعیت سفارش", "تاریخ"]}
      footer={<>
        <TotalLabel note={total.partial && "مبالغ بدون لغوشده‌ها"} />
        <td className="p-2.5">{formatToman(total.totalPrice)}</td>
        <td className="p-2.5"><Euro>{total.priceEUR}</Euro></td>
        <td className="p-2.5"><Euro>{total.paidEUR}</Euro></td>
        <td className="p-2.5"><Euro>{total.remainingEUR}</Euro></td>
        <td className="p-2.5"><StatusCounts counts={total.statuses} map={statusMap} /></td>
        <None />
      </>}
    >
      {rows.map(row => (
        <OrderRow key={row.order._id} row={row} code={renderCode(row.order)} actions={renderActions?.(row.order)} />
      ))}
    </Table>
  );
}

/** payments: `order` = شناسه‌ی سفارش و `orderInfo` = { _id, trackingCode } یا null */
export function PaymentsTable({ payments, receiptEUR, onOpenOrder }) {
  const total = paymentTotals(payments, receiptEUR);
  return (
    <Table
      columns={["سفارش", "روش", "مبلغ (تومان)", "مبلغ یورویی (€)", "وضعیت", "تاریخ"]}
      footer={<>
        <TotalLabel note={total.partial && "مبالغ فقط موفق‌ها"} />
        <None />
        <td className="p-2.5">{formatToman(total.amount)}</td>
        <td className="p-2.5"><Euro>{total.amountEUR}</Euro></td>
        <td className="p-2.5"><StatusCounts counts={total.statuses} map={PAYMENT_ROW_STATUS} /></td>
        <None />
      </>}
    >
      {payments.map(p => {
        const status = PAYMENT_ROW_STATUS[p.status];
        return (
          <tr key={p._id} onClick={() => p.orderInfo && onOpenOrder(p.orderInfo)}
            className={`transition-colors ${p.orderInfo ? "hover:bg-gray-50/60 cursor-pointer" : ""}`}>
            <td className="p-2.5 font-mono font-bold text-gray-700">{p.orderInfo?.trackingCode || "—"}</td>
            <td className="p-2.5 font-bold text-gray-600">{PAYMENT_METHOD[p.method] || p.method}</td>
            <td className="p-2.5 font-bold text-gray-700">{formatToman(p.amount)}</td>
            <td className="p-2.5 font-bold text-gray-700"><Euro>{receiptEUR.get(p.order)?.[p._id]}</Euro></td>
            <td className="p-2.5"><Badge status={status}>{status?.label || p.status}</Badge></td>
            <td className="p-2.5 font-mono text-gray-400">{formatShortDate(p.createdAt)}</td>
          </tr>
        );
      })}
    </Table>
  );
}
