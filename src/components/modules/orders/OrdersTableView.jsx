'use client'

import { useCallback, useEffect, useState } from 'react'
import { OrdersTable, PaymentsTable, ORDER_STATUS, formatShortDate } from '@/components/order/OrderTables'
import { orderPayment, receiptAmounts } from '@/components/admin/users/userOrderReport'
import { FULFILLMENT_STATUS } from '@/components/modules/payments/constants'
import { customerDeliveryRows } from './orderTableData'

// همان رنگ‌های جدولِ ادمین، با برچسب‌هایی که مشتری در نمای کارتی می‌بیند
const STATUS_MAP = Object.fromEntries(
  Object.entries(ORDER_STATUS).map(([key, value]) => [
    key,
    { ...value, label: FULFILLMENT_STATUS[key]?.label ?? value.label },
  ])
)

function Section({ title, count, children }) {
  return (
    <section className="rounded-[6px] border border-gray-100 bg-white p-4 shadow-sm">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-[#1a1a1a]">
        {title}
        {count != null && (
          <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-400">
            {count.toLocaleString('fa-IR')}
          </span>
        )}
      </h2>
      {children}
    </section>
  )
}

const Note = ({ children }) => (
  <p className="py-6 text-center text-xs font-bold text-gray-400">{children}</p>
)

/** نمای جدولیِ سفارش‌های مشتری؛ پرداخت‌ها فقط وقتی این نما باز شود گرفته می‌شوند. */
export default function OrdersTableView({ orders, onViewDetail, renderActions }) {
  const [payments, setPayments] = useState(null) // null = در حال دریافت
  const [failed, setFailed] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/payments', { credentials: 'include' })
      if (!res.ok) throw new Error()
      const data = await res.json()
      setPayments((data.payments ?? []).map((p) => ({ ...p, order: p.order?._id, orderInfo: p.order })))
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [])

  // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the request
  useEffect(() => { load() }, [load])

  const byId = new Map(orders.map((order) => [order._id, order]))
  const listed = payments?.filter((p) => byId.has(p.order))
  const rows = orders.map((order) => ({
    order,
    date: formatShortDate(order.createdAt || order.orderDate),
    payment: orderPayment(order),
    fulfillment: STATUS_MAP[order.fulfillmentStatus] ?? { label: order.fulfillmentStatus },
    delivery: customerDeliveryRows(order),
  }))

  return (
    <div className="space-y-4">
      <Section title="سفارش‌ها" count={orders.length}>
        <OrdersTable
          rows={rows}
          statusMap={STATUS_MAP}
          renderActions={renderActions}
          renderCode={(order) => (
            <button type="button" onClick={() => onViewDetail(order)}
              className="hover:text-[var(--color-primary)] hover:underline">
              {order.trackingCode || '—'}
            </button>
          )}
        />
      </Section>

      <Section title="پرداخت‌ها" count={listed?.length}>
        {failed ? (
          <Note>
            پرداخت‌ها دریافت نشد.{' '}
            <button type="button" onClick={load} className="text-[var(--color-primary)] hover:underline">تلاش دوباره</button>
          </Note>
        ) : !listed ? (
          <Note>در حال دریافت پرداخت‌ها…</Note>
        ) : listed.length ? (
          <PaymentsTable payments={listed} receiptEUR={receiptAmounts(orders)}
            onOpenOrder={(order) => onViewDetail(byId.get(order._id))} />
        ) : (
          <Note>پرداختی ثبت نشده است.</Note>
        )}
      </Section>
    </div>
  )
}
