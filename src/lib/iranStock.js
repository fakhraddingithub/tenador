/**
 * src/lib/iranStock.js
 *
 * موجودیِ انبارهای ایران، به تفکیکِ واریانت — منطقِ خالص، بدونِ دیتابیس.
 * services/iranStock.service.js داده را می‌خواند و این تابع حساب می‌کند.
 *
 * یک واحد = یک بارکد (ItemTracking) در دیتابیسِ انبار. موجودی = واحدهای IR_WAREHOUSE
 * در انبارِ IRAN، منهای بارکدهایی که روی یک سفارش اسکن شده‌اند (tenadorOrderId /
 * relatedOrder). سفارشی که هنوز بارکدی برایش اسکن نشده چیزی از موجودی کم نمی‌کند:
 * فقط اسکن، واحد را به سفارش می‌بندد.
 */

const id = (v) => (v?._id ?? v)?.toString() ?? "";
const norm = (v) => String(v ?? "").trim().toLowerCase();
const entriesOf = (a) => (a instanceof Map ? [...a.entries()] : Object.entries(a || {}));

/** همان کلیدی که پروژه‌ی انبار در `variantKey` ذخیره می‌کند (مثل "grip=l2") */
export function variantKeyOf(attributes) {
  return entriesOf(attributes)
    .map(([k, v]) => [norm(k), norm(v)])
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([k, v]) => `${k}=${v}`)
    .join("|");
}

const valuesOf = (key) => key.split("|").map((p) => p.slice(p.indexOf("=") + 1)).sort().join("|");

/**
 * واریانتِ فعلیِ یک واحد. ترتیب: شناسه‌ی مستقیم ← کلیدِ ویژگی‌ها (واریانتِ
 * حذف‌وبازسازی‌شده) ← فقط مقادیر (نامِ ویژگی عوض شده). فقط تطبیقِ یکتا پذیرفته
 * می‌شود؛ ابهام → null، هرگز حدس.
 */
function resolveVariant(productVariants, variantId, key) {
  const direct = variantId && productVariants.find((v) => id(v) === id(variantId));
  if (direct) return direct;
  if (!key) return null;
  for (const same of [(v) => variantKeyOf(v.attributes) === key, (v) => valuesOf(variantKeyOf(v.attributes)) === valuesOf(key)]) {
    const hits = productVariants.filter(same);
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) return null;
  }
  return null;
}

/** متنِ واحدی که واریانتش معلوم نیست، از اسنپ‌شاتِ خودِ انبار («Gauge: 1.25») */
const unitText = (u) =>
  u.variantText ||
  (u.variantKey || "").split("|").filter(Boolean).map((p) => p.replace("=", ": ")).join(" / ");

/**
 * @param units    بارکدهای IR_WAREHOUSE انبارِ ایران { productRef, variantRef, variantKey, variantText, tenadorOrderId, relatedOrder }
 * @param variants واریانت‌های فعلیِ همان محصولات { _id, productId, attributes }
 * @returns Map<productId, { total, variants: [{ variantId, attributes, count }], unresolved: [{ text, count }] }>
 */
export function computeIranStock({ units = [], variants = [] }) {
  const variantsByProduct = new Map();
  for (const v of variants) {
    const p = id(v.productId);
    if (!variantsByProduct.has(p)) variantsByProduct.set(p, []);
    variantsByProduct.get(p).push(v);
  }

  // bucket key: variantId | "none" (محصولِ بی‌واریانت) | "?" + متن (واریانتِ نامعلوم)
  const stock = new Map();
  const bucket = (productId, key, init) => {
    if (!stock.has(productId)) stock.set(productId, new Map());
    const b = stock.get(productId);
    if (!b.has(key)) b.set(key, { ...init, count: 0 });
    return b.get(key);
  };

  for (const u of units) {
    if (u.tenadorOrderId || u.relatedOrder) continue; // روی یک سفارش اسکن شده
    const p = id(u.productRef);
    const list = variantsByProduct.get(p) || [];
    if (!list.length) {
      bucket(p, "none", { variantId: null }).count++;
      continue;
    }
    const v = resolveVariant(list, u.variantRef, u.variantKey);
    if (v) bucket(p, id(v), { variantId: id(v), attributes: Object.fromEntries(entriesOf(v.attributes)) }).count++;
    else {
      const text = unitText(u) || "نامشخص";
      bucket(p, `?${text}`, { text }).count++;
    }
  }

  const result = new Map();
  for (const [productId, b] of stock) {
    const all = [...b.values()];
    const variantsOut = all.filter((x) => x.variantId).map(({ variantId, attributes, count }) => ({ variantId, attributes, count }));
    const unresolved = all.filter((x) => x.text).map(({ text, count }) => ({ text, count }));
    const total = all.reduce((s, x) => s + x.count, 0);
    result.set(productId, { total, variants: variantsOut, unresolved });
  }
  return result;
}

/**
 * دست‌دوم: هر کالا یکتاست و رکوردش در `useditemtrackings` انبار است (کلید: usedProductRef).
 * همان قاعده‌ی کالای نو: رکوردِ اسکن‌شده روی یک سفارش، موجودی نیست.
 * @param trackings رکوردهای IR_WAREHOUSE انبارِ ایران { usedProductRef, tenadorOrderId }
 * @returns شناسه‌ی محصولاتِ دست‌دومِ آزاد (رشته، بدونِ تکرار)
 */
export function freeUsedProductIds(trackings = []) {
  return [...new Set(trackings.filter((t) => t.usedProductRef && !t.tenadorOrderId).map((t) => String(t.usedProductRef)))];
}

/**
 * لیستِ «ارسال فوری»: هر کالای دست‌دوم درست بعد از محصولِ نوِ همان مدل، و آن‌هایی
 * که محصولِ نوشان در لیست نیست در انتها.
 */
export function mergeUsedAfterBase(products = [], used = []) {
  const byBase = new Map();
  for (const u of used) {
    const key = id(u.baseProduct);
    if (!byBase.has(key)) byBase.set(key, []);
    byBase.get(key).push(u);
  }
  const out = products.flatMap((p) => {
    const mine = byBase.get(id(p)) || [];
    byBase.delete(id(p));
    return [p, ...mine];
  });
  return [...out, ...[...byBase.values()].flat()];
}
