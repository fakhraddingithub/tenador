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

/**
 * اقلامِ یک سفارشِ `GET /api/orders` به شکلِ ردیف‌های DeliveryTable: هر قلم به تفکیکِ
 * تحویل‌شده / در مسیر / تحویل‌نشده. قطعیِ انبار «در دسترس نیست» است، نه «تحویل نشده».
 */
export function customerDeliveryRows(order) {
  return (order.items ?? []).flatMap((item) => {
    const quantity = item.itemType === 'used_product' ? 1 : item.quantity
    const rows = (line, delivery) => {
      if (order.deliveryUnavailable) return [{ order, line, status: 'unavailable', quantity }]
      const { delivered = 0, inTransit = 0 } = delivery ?? {}
      return [['delivered', delivered], ['inTransit', inTransit], ['pending', quantity - delivered - inTransit]]
        .filter(([, count]) => count > 0)
        .map(([status, count]) => ({ order, line, status, quantity: count }))
    }
    return [
      ...rows({
        name: item.product?.name || 'محصول نامشخص',
        image: item.product?.mainImage || null,
        variant: variantSummaryText(item),
      }, item.delivery),
      ...(item.flowSelections ?? [])
        .filter((s) => s.nodeType === 'category' && s.selectedProduct)
        .flatMap((s) => rows({
          name: s.selectedProduct.name || s.selectedProductName || 'محصول نامشخص',
          image: s.selectedProduct.mainImage || null,
          variant: s.selectedVariantLabel || variantSummaryText(s),
          isSelection: true,
        }, s.delivery)),
    ]
  })
}
