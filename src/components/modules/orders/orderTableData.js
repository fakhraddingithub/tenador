/** متنِ خلاصه‌ی واریانت برای نماهای فشرده — اولویت با اسنپ‌شات (چندواحدی)، فالبک attributes */
export function variantSummaryText(item) {
  const snap = item?.variantSnapshot
  if (Array.isArray(snap) && snap.length) {
    return snap
      .map((e) =>
        e.units && Object.keys(e.units).length
          ? Object.entries(e.units).map(([u, v]) => `${v} ${u}`).join('/')
          : e.value
      )
      .join(' / ')
  }
  const attrs = item?.variant?.attributes
  if (attrs && Object.keys(attrs).length) {
    return Object.entries(attrs).map(([k, v]) => `${k}: ${v}`).join(' / ')
  }
  return ''
}

/** تعدادِ هر وضعیتِ تحویل. قطعیِ انبار «در دسترس نیست» است، نه «تحویل نشده». */
function deliveryParts(order, quantity, delivery) {
  if (order.deliveryUnavailable) return [['unavailable', quantity]]
  const { delivered = 0, inTransit = 0 } = delivery ?? {}
  return [['delivered', delivered], ['inTransit', inTransit], ['pending', quantity - delivered - inTransit]]
    .filter(([, count]) => count > 0)
}

/** اقلامِ یک سفارشِ `GET /api/orders` همراهِ انتخاب‌های فرایندشان (محصول و خدمت) — برای نمای کارتی و جدولی. */
export function customerItems(order) {
  return (order.items ?? []).map((item) => {
    const quantity = item.itemType === 'used_product' ? 1 : item.quantity
    return {
      item,
      quantity,
      line: {
        name: item.product?.name || 'محصول نامشخص',
        image: item.product?.mainImage || null,
        variant: variantSummaryText(item),
      },
      parts: deliveryParts(order, quantity, item.delivery),
      selections: (item.flowSelections ?? []).map((s) => {
        const addon = Number(s.addonToman) || 0
        if (s.nodeType === 'service') {
          const config = (s.serviceConfig ?? []).map((c) => [c.title, c.label].filter(Boolean).join(': ')).join('، ')
          return {
            isService: true, addon, parts: [], image: null,
            name: [s.nodeLabel, s.serviceName].filter(Boolean).join(' · ') || 'خدمت',
            detail: config || s.serviceLabel || '',
          }
        }
        return {
          addon,
          name: s.selectedProduct?.name || s.selectedProductName || 'محصول نامشخص',
          image: s.selectedProduct?.mainImage || null,
          detail: s.selectedVariantLabel || variantSummaryText(s),
          // محصولِ حذف‌شده وضعیتِ انبار ندارد
          parts: s.selectedProduct ? deliveryParts(order, quantity, s.delivery) : [],
        }
      }),
    }
  })
}

/** همان اقلام به شکلِ ردیف‌های DeliveryTable: یک ردیف برای هر وضعیت. */
export function customerDeliveryRows(order) {
  const rows = (line, parts) => parts.map(([status, quantity]) => ({ order, line, status, quantity }))
  return customerItems(order).flatMap(({ line, parts, selections }) => [
    ...rows(line, parts),
    ...selections.flatMap((s) => rows({ name: s.name, image: s.image, variant: s.detail, isSelection: true }, s.parts)),
  ])
}

// وضعیت‌های سفارش که اجازه‌ی ثبت نظر می‌دهند (مطابق enum مدل Order)
const REVIEWABLE_FULFILLMENT = ['SENT', 'DELIVERED']

/** محصولِ قابلِ نظردادنِ یک قلم (نو یا دست دوم) به شکلی که ReviewModal می‌خواهد، یا null */
export function reviewableProduct(order, item) {
  if (!REVIEWABLE_FULFILLMENT.includes(order.fulfillmentStatus) || !item.product?._id) return null
  const isUsed = item.itemType === 'used_product'
  return {
    ...item.product,
    reviewKey: `${isUsed ? 'used' : 'product'}:${item.product._id}`,
    reviewType: isUsed ? 'used_product' : 'product',
  }
}
