/**
 * src/lib/iranStock.js
 *
 * موجودیِ قابل‌فروشِ انبارهای ایران، به تفکیکِ واریانت — منطقِ خالص، بدونِ دیتابیس.
 * services/iranStock.service.js داده را می‌خواند و این تابع حساب می‌کند.
 *
 * یک واحد = یک بارکد (ItemTracking) در دیتابیسِ انبار. موجودی =
 *   واحدهای IR_WAREHOUSE در انبارِ IRAN که به هیچ سفارشی وصل نیستند
 *   − واحدهایی که سفارش‌های باز هنوز می‌خواهند ولی بارکدی برایشان اسکن نشده.
 * کسرِ دوم لازم است چون سفارشِ ثبت‌شده‌ای که هنوز بارکد نگرفته، همان واحدهای
 * آزاد را مصرف خواهد کرد؛ بدونِ آن کالایی «ارسال فوری» نشان داده می‌شد که فروخته شده.
 */
import { lineTracking, manualTrackingCount } from "@/lib/manualTracking";

// SENT/DELIVERED واحدش را برده (انبار وضعیتِ بارکد را عوض می‌کند)، CANCELED چیزی نمی‌خواهد
export const OPEN_ORDER_STATUSES = ["WAITING", "NEEDS_PURCHASE", "PROCESSING"];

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
 * واریانتِ فعلیِ یک واحد/خطِ سفارش. ترتیب: شناسه‌ی مستقیم ← کلیدِ ویژگی‌ها
 * (واریانتِ حذف‌وبازسازی‌شده) ← فقط مقادیر (نامِ ویژگی عوض شده). فقط تطبیقِ یکتا
 * پذیرفته می‌شود؛ ابهام → null، هرگز حدس.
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

const snapshotKey = (snapshot) =>
  Array.isArray(snapshot) && snapshot.length
    ? variantKeyOf(Object.fromEntries(snapshot.map((s) => [s.name, s.value])))
    : "";

/** متنِ واحدی که واریانتش معلوم نیست، از اسنپ‌شاتِ خودِ انبار («Gauge: 1.25») */
const unitText = (u) =>
  u.variantText ||
  (u.variantKey || "").split("|").filter(Boolean).map((p) => p.replace("=", ": ")).join(" / ");

/**
 * @param units          بارکدهای آزادِ انبارِ ایران { productRef, variantRef, variantKey, variantText }
 * @param variants       واریانت‌های فعلیِ همان محصولات { _id, productId, attributes }
 * @param orders         سفارش‌های باز (OPEN_ORDER_STATUSES)
 * @param orderTrackings همه‌ی بارکدهای وصل به همان سفارش‌ها (با هر وضعیتی)
 * @returns Map<productId, { total, variants: [{ variantId, attributes, count }], unresolved: [{ text, count }] }>
 */
export function computeIranStock({ units = [], variants = [], orders = [], orderTrackings = [] }) {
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

  // ─── کسرِ تقاضای سفارش‌های باز ───
  // هر خط (محصولِ اصلی و هر انتخابِ فرایندِ دسته) quantity واحد می‌خواهد؛ واحدهایی
  // که بارکد گرفته‌اند از قبل از موجودیِ آزاد بیرون‌اند، و وضعیتِ دستی‌ای که جایی جز
  // انبارِ ایران را نشان می‌دهد (فرانسه، در مسیر، تحویل‌شده…) از این انبار برداشته نمی‌شود.
  // وضعیتِ دستیِ IR_WAREHOUSE کم نمی‌شود: بی‌بارکد است و ممکن است همان واحدِ آزاد باشد.
  const unresolvedDemand = new Map();
  const demand = (productId, variantId, key, qty) => {
    const b = stock.get(productId);
    if (!b || qty <= 0) return;
    const list = variantsByProduct.get(productId) || [];
    const target = !list.length ? "none" : id(resolveVariant(list, variantId, key)) || null;
    if (target) {
      const hit = b.get(target);
      if (hit) hit.count -= qty;
    } else unresolvedDemand.set(productId, (unresolvedDemand.get(productId) || 0) + qty);
  };

  const trackingsByOrder = new Map();
  for (const t of orderTrackings) {
    const o = String(t.tenadorOrderId);
    if (!trackingsByOrder.has(o)) trackingsByOrder.set(o, []);
    trackingsByOrder.get(o).push(t);
  }

  for (const order of orders) {
    const tracked = trackingsByOrder.get(id(order)) || [];
    (order.items || []).forEach((item, index) => {
      if (item.itemType === "used_product") return;
      const open = (line, nodeId) => {
        const notHere = (line.manualTracking || [])
          .filter((r) => r.status !== "IR_WAREHOUSE")
          .reduce((s, r) => s + r.quantity, 0);
        return item.quantity - lineTracking(item, index, nodeId, tracked).length - notHere;
      };
      demand(id(item.product), item.variant, snapshotKey(item.variantSnapshot), open(item, null));
      for (const s of item.flowSelections || []) {
        if (s.nodeType !== "category" || !s.selectedProduct) continue;
        demand(id(s.selectedProduct), s.selectedVariant, "", open(s, s.nodeId));
      }
    });
  }

  const result = new Map();
  for (const [productId, b] of stock) {
    const all = [...b.values()];
    // سفارشی که واریانتش دیگر وجود ندارد هر کدام از واریانت‌ها می‌تواند باشد؛ پس
    // از هر واریانت کم می‌شود — موجودیِ نمایش‌داده‌شده هرگز بیشتر از واقعیت نیست.
    const extra = unresolvedDemand.get(productId) || 0;
    for (const x of all) x.count = Math.max(0, x.count - extra);
    const variantsOut = all.filter((x) => x.variantId && x.count > 0).map(({ variantId, attributes, count }) => ({ variantId, attributes, count }));
    const none = b.get("none")?.count || 0;
    const unresolved = all.filter((x) => x.text && x.count > 0).map(({ text, count }) => ({ text, count }));
    const total = none + variantsOut.reduce((s, x) => s + x.count, 0) + unresolved.reduce((s, x) => s + x.count, 0);
    if (total > 0) result.set(productId, { total, variants: variantsOut, unresolved });
  }
  return result;
}
