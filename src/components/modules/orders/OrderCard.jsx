'use client'

import { FaReceipt, FaStar, FaTrash, FaChevronDown } from 'react-icons/fa'
import { FiSettings, FiTag } from 'react-icons/fi'
import { Badge, Euro, PAYMENT_METHOD, PAYMENT_ROW_STATUS, StatusCounts, formatShortDate, formatToman } from '@/components/order/OrderTables'
import { Thumbnail } from '@/components/admin/users/UserItems'
import { orderPayment, orderTotals, paymentTotals, receiptAmounts } from '@/components/admin/users/userOrderReport'
import { CUSTOMER_STATUS } from './OrdersTableView'
import { customerItems, reviewableProduct } from './orderTableData'

const PAY_STATUS = {
  UNPAID: { label: 'پرداخت نشده', cls: 'text-red-600 bg-red-50' },
  PARTIALLY_PAID: { label: 'پرداخت جزئی', cls: 'text-amber-700 bg-amber-50' },
  PAID: { label: 'پرداخت شده', cls: 'text-emerald-700 bg-emerald-50' },
}

const DELIVERY = {
  delivered: { label: 'تحویل داده شده', cls: 'text-emerald-700 bg-emerald-50' },
  inTransit: { label: 'در مسیر', cls: 'text-blue-700 bg-blue-50' },
  pending: { label: 'تحویل داده نشده', cls: 'text-amber-700 bg-amber-50' },
  unavailable: { label: 'وضعیت ارسال در دسترس نیست', cls: 'text-gray-600 bg-gray-100' },
}

const ORDER_METHOD = { ...PAYMENT_METHOD, INSTALLMENT: 'اقساطی' }

const BUTTON = 'inline-flex h-8 items-center gap-1.5 rounded-[6px] px-3 text-xs font-bold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#aa4725]/40'

export function PayLink({ order }) {
  const canPay = order.paymentStatus === 'UNPAID' ||
    (order.paymentStatus === 'PARTIALLY_PAID' && order.paymentMethod === 'BANK_RECEIPT')
  if (!canPay) return null
  return (
    <a href={`/p-user/payments/${order.trackingCode}`} className={`${BUTTON} bg-[#aa4725] text-white hover:bg-[#933d1f]`}>
      {order.paymentStatus === 'PARTIALLY_PAID' ? 'ادامه پرداخت' : 'پرداخت'}
    </a>
  )
}

/** یک قالب برای همه‌ی داده‌ها: برچسب بالا، مقدار پایین */
function Fact({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="mb-1 whitespace-nowrap text-[10px] font-medium text-gray-400">{label}</dt>
      <dd className="text-xs font-bold text-gray-800">{children}</dd>
    </div>
  )
}

function DeliveryBadges({ parts, quantity }) {
  return parts.map(([status, count]) => (
    <Badge key={status} status={DELIVERY[status]}>
      {count < quantity && `${count.toLocaleString('fa-IR')} عدد `}{DELIVERY[status].label}
    </Badge>
  ))
}

/** ستون‌های فهرستِ کالا: از sm به بالا جدول با سرستون، در موبایل هر عدد با عنوانِ خودش زیرِ نام. */
const COLUMNS = {
  toman: 'sm:grid sm:grid-cols-[minmax(0,1fr)_9rem_3rem_7rem] sm:items-center sm:gap-x-3',
  euro: 'sm:grid sm:grid-cols-[minmax(0,1fr)_9rem_3rem_7rem_5rem] sm:items-center sm:gap-x-3',
}
const LABELS = { quantity: 'تعداد', toman: 'مبلغ (تومان)', euro: 'مبلغ (€)' }

function ItemsHeader({ columns }) {
  return (
    <div aria-hidden="true" className={`hidden px-4 pb-1 pt-3 text-[10px] font-medium text-gray-400 ${COLUMNS[columns]}`}>
      <span>محصول</span>
      <span>وضعیت</span>
      <span>{LABELS.quantity}</span>
      <span>{LABELS.toman}</span>
      {columns === 'euro' && <span>{LABELS.euro}</span>}
    </div>
  )
}

function Cell({ label, children }) {
  return (
    <div className="text-xs font-bold text-gray-800">
      <span className="mb-0.5 block text-[10px] font-medium text-gray-400 sm:sr-only">{label}</span>
      {children}
    </div>
  )
}

function Line({ image, name, detail, badges, cells, columns, sub = false, icon: Icon = FiTag }) {
  const size = sub ? 28 : 36
  return (
    <div className={`space-y-2 py-2 sm:space-y-0 ${COLUMNS[columns]}`}>
      <div className={`flex min-w-0 items-center gap-2.5 ${sub ? 'pr-6' : ''}`}>
        {image
          ? <Thumbnail line={{ image, name }} size={size} />
          : <span style={{ width: size, height: size }}
              className="flex shrink-0 items-center justify-center rounded bg-gray-100 text-gray-400"><Icon size={13} /></span>}
        <div className="min-w-0 flex-1">
          <p className={`text-xs leading-5 [overflow-wrap:anywhere] ${sub ? 'font-medium text-gray-600' : 'font-bold text-gray-800'}`}>{name}</p>
          {detail && <p className="text-[11px] leading-4 text-gray-400 [overflow-wrap:anywhere]">{detail}</p>}
        </div>
      </div>
      <div className={`flex flex-wrap gap-1 text-[10px] empty:hidden sm:pr-0 sm:empty:flex ${sub ? 'pr-[62px]' : 'pr-[46px]'}`}>{badges}</div>
      {cells && <div className={`flex gap-6 sm:contents ${sub ? 'pr-[62px]' : 'pr-[46px]'}`}>{cells}</div>}
    </div>
  )
}

function OrderItem({ entry, order, columns, onReview }) {
  const { item, line, quantity, parts, selections, review } = entry
  const showDelivery = order.fulfillmentStatus !== 'CANCELED'
  const count = <Cell label={LABELS.quantity}>{quantity.toLocaleString('fa-IR')}</Cell>
  return (
    <li>
      <Line
        columns={columns}
        image={line.image}
        name={line.name}
        detail={line.variant}
        badges={<>
          {showDelivery && <DeliveryBadges parts={parts} quantity={quantity} />}
          {review && (
            <button type="button" onClick={() => onReview(order, review)}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 font-bold text-[#aa4725] ring-1 ring-inset ring-[#aa4725]/30 transition-colors hover:bg-[#aa4725] hover:text-white">
              <FaStar size={9} /> ثبت نظر
            </button>
          )}
        </>}
        cells={<>
          {count}
          <Cell label={LABELS.toman}>{formatToman((item.unitPrice ?? 0) * quantity)}</Cell>
          {columns === 'euro' && (
            <Cell label={LABELS.euro}><Euro>{item.priceEUR == null ? null : item.priceEUR * quantity}</Euro></Cell>
          )}
        </>}
      />
      {selections.map((selection, i) => (
        <Line
          key={i}
          sub
          columns={columns}
          icon={selection.isService ? FiSettings : FiTag}
          image={selection.image}
          name={selection.name}
          // unitPrice این افزوده را در خود دارد؛ در ستونِ مبلغ بیاید دوباره جمع زده می‌شود
          detail={[selection.detail, selection.addon > 0 && `${formatToman(selection.addon)} تومان برای هر عدد، در مبلغ محصول حساب شده`].filter(Boolean).join(' · ')}
          badges={showDelivery && <DeliveryBadges parts={selection.parts} quantity={quantity} />}
          cells={!selection.isService && count}
        />
      ))}
    </li>
  )
}

function Payments({ order, payments }) {
  const eur = receiptAmounts([order]).get(order._id)
  return (
    <details className="group border-t border-gray-100">
      <summary className="flex cursor-pointer list-none items-center gap-1.5 px-4 py-2.5 text-[11px] font-bold text-gray-500 hover:text-gray-800 [&::-webkit-details-marker]:hidden">
        <FaChevronDown size={9} className="transition-transform group-open:rotate-180" />
        پرداخت‌ها ({payments.length.toLocaleString('fa-IR')})
      </summary>
      <ul className="divide-y divide-gray-100 px-4 pb-2 text-[11px] text-gray-500">
        {payments.map((p) => (
          <li key={p._id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
            <span className="w-16">{PAYMENT_METHOD[p.method] || p.method}</span>
            <span className="font-bold text-gray-800">{formatToman(p.amount)} <span className="font-normal text-gray-400">ت</span></span>
            {eur[p._id] != null && <span className="font-bold text-gray-800"><Euro>{eur[p._id]}</Euro> €</span>}
            <span className="mr-auto">{formatShortDate(p.createdAt)}</span>
            <Badge status={PAYMENT_ROW_STATUS[p.status]}>{PAYMENT_ROW_STATUS[p.status]?.label || p.status}</Badge>
          </li>
        ))}
      </ul>
    </details>
  )
}

const FACTS = 'grid grid-cols-3 gap-x-3 gap-y-3 bg-gray-50 px-4 py-3'
const CARD = 'overflow-hidden rounded-[6px] border border-gray-200 bg-white'

/** showEUR: مشتری‌ای که هیچ سفارشِ یورویی ندارد، سه خانه‌ی خالی روی هر کارت نمی‌بیند. */
export function OrderCard({ order, payments, showEUR, isStore, reviewedIds, onDelete, onViewDetail, onReview }) {
  const eur = orderPayment(order)
  const status = CUSTOMER_STATUS[order.fulfillmentStatus]
  const pay = PAY_STATUS[order.paymentStatus] ?? PAY_STATUS.UNPAID

  const offered = new Set()
  const items = customerItems(order).map((entry) => {
    // فروشگاه‌ها نظر ثبت نمی‌کنند؛ برای بقیه هر محصول فقط یک بار پیشنهاد می‌شود
    const product = isStore ? null : reviewableProduct(order, entry.item)
    if (!product || reviewedIds?.has(product.reviewKey) || offered.has(product.reviewKey)) return entry
    offered.add(product.reviewKey)
    return { ...entry, review: product }
  })

  // مبلغ یوروییِ هر قلم فقط برای فروشگاه و فقط اگر ادمین ثبتش کرده باشد
  const columns = isStore && order.items?.some((item) => item.priceEUR != null) ? 'euro' : 'toman'

  return (
    <article className={CARD}>
      <header className="flex items-center justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <h2 className="truncate font-mono text-sm font-bold text-gray-900">{order.trackingCode || '—'}</h2>
          <p className="mt-0.5 text-[11px] text-gray-400">
            {formatShortDate(order.createdAt || order.orderDate)} · {ORDER_METHOD[order.paymentMethod] ?? order.paymentMethod}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <PayLink order={order} />
          <button type="button" onClick={() => onViewDetail(order)}
            className={`${BUTTON} border border-gray-200 text-gray-600 hover:border-[#aa4725]/40 hover:text-[#aa4725]`}>
            <FaReceipt size={10} /> جزئیات
          </button>
          {order.paymentStatus === 'UNPAID' && (
            <button type="button" aria-label="حذف سفارش" title="حذف سفارش"
              onClick={() => onDelete(order._id, order.trackingCode)}
              className={`${BUTTON} w-8 justify-center !px-0 text-gray-400 hover:bg-red-50 hover:text-red-600`}>
              <FaTrash size={11} />
            </button>
          )}
        </div>
      </header>

      <dl className={`${FACTS} ${showEUR ? 'md:grid-cols-6' : ''}`}>
        <Fact label="وضعیت سفارش"><Badge status={status}>{status?.label ?? order.fulfillmentStatus}</Badge></Fact>
        <Fact label="وضعیت پرداخت"><Badge status={pay}>{pay.label}</Badge></Fact>
        <Fact label="مبلغ (تومان)">{formatToman(order.totalPrice)}</Fact>
        {showEUR && <>
          <Fact label="مبلغ یورویی (€)"><Euro>{eur.priceEUR}</Euro></Fact>
          <Fact label="پرداخت (€)"><Euro>{eur.paidEUR}</Euro></Fact>
          <Fact label="باقی‌مانده (€)"><Euro>{eur.remainingEUR}</Euro></Fact>
        </>}
      </dl>

      <ItemsHeader columns={columns} />
      <ul className="divide-y divide-gray-100 px-4 pb-1">
        {items.map((entry, i) => (
          <OrderItem key={entry.item._id ?? i} entry={entry} order={order} columns={columns} onReview={onReview} />
        ))}
      </ul>

      {payments?.length > 0 && <Payments order={order} payments={payments} />}
    </article>
  )
}

/** معادلِ ردیف «جمع کل» نمای جدولی */
export function OrdersSummary({ orders, payments, showEUR }) {
  const total = orderTotals(orders.map((order) => ({ order, payment: orderPayment(order) })))
  const paid = payments && paymentTotals(payments, receiptAmounts(orders))
  return (
    <section className={CARD}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <h2 className="text-sm font-bold text-gray-900">
          جمع کل
          {total.partial && <span className="mr-2 text-[11px] font-normal text-gray-400">مبالغ سفارش بدون لغوشده‌ها</span>}
        </h2>
        <div className="text-[11px]"><StatusCounts counts={total.statuses} map={CUSTOMER_STATUS} /></div>
      </div>
      <dl className={`${FACTS} ${showEUR ? 'md:grid-cols-5' : ''}`}>
        <Fact label="سفارش‌ها (تومان)">{formatToman(total.totalPrice)}</Fact>
        <Fact label="پرداخت موفق (تومان)">{paid ? formatToman(paid.amount) : '—'}</Fact>
        {showEUR && <>
          <Fact label="مبلغ یورویی (€)"><Euro>{total.priceEUR}</Euro></Fact>
          <Fact label="پرداخت (€)"><Euro>{total.paidEUR}</Euro></Fact>
          <Fact label="باقی‌مانده (€)"><Euro>{total.remainingEUR}</Euro></Fact>
        </>}
      </dl>
    </section>
  )
}
