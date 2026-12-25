'use client'

import { OrdersTable, PaymentsTable, ORDER_STATUS, formatShortDate } from '@/components/order/OrderTables'
import UserItems from '@/components/admin/users/UserItems'
import { orderPayment, receiptAmounts } from '@/components/admin/users/userOrderReport'
import { FULFILLMENT_STATUS } from '@/components/modules/payments/constants'
import { customerDeliveryRows } from './orderTableData'

// همان رنگ‌های جدولِ ادمین، با برچسب‌هایی که مشتری در نمای کارتی می‌بیند
export const CUSTOMER_STATUS = Object.fromEntries(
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

/** نمای جدولیِ سفارش‌های مشتری. payments: پرداخت‌های همین سفارش‌ها، یا null تا وقتی نرسیده‌اند. */
export default function OrdersTableView({ orders, payments, failed, onRetry, onViewDetail, renderActions }) {
  const byId = new Map(orders.map((order) => [order._id, order]))
  const rows = orders.map((order) => ({
    order,
    date: formatShortDate(order.createdAt || order.orderDate),
    payment: orderPayment(order),
    fulfillment: CUSTOMER_STATUS[order.fulfillmentStatus] ?? { label: order.fulfillmentStatus },
    delivery: customerDeliveryRows(order),
  }))

  const renderCode = (order) => (
    <button type="button" onClick={() => onViewDetail(order)}
      className="hover:text-[var(--color-primary)] hover:underline">
      {order.trackingCode || '—'}
    </button>
  )

  return (
    <div className="space-y-4">
      <Section title="سفارش‌ها" count={orders.length}>
        <OrdersTable
          rows={rows}
          statusMap={CUSTOMER_STATUS}
          renderActions={renderActions}
          renderCode={renderCode}
        />
      </Section>

      <Section title="اقلام سفارش‌داده‌شده">
        <UserItems rows={rows.flatMap((row) => row.delivery)} renderCode={renderCode} />
      </Section>

      <Section title="پرداخت‌ها" count={payments?.length}>
        {failed ? (
          <Note>
            پرداخت‌ها دریافت نشد.{' '}
            <button type="button" onClick={onRetry} className="text-[var(--color-primary)] hover:underline">تلاش دوباره</button>
          </Note>
        ) : !payments ? (
          <Note>در حال دریافت پرداخت‌ها…</Note>
        ) : payments.length ? (
          <PaymentsTable payments={payments} receiptEUR={receiptAmounts(orders)}
            onOpenOrder={(order) => onViewDetail(byId.get(order._id))} />
        ) : (
          <Note>پرداختی ثبت نشده است.</Note>
        )}
      </Section>
    </div>
  )
}
