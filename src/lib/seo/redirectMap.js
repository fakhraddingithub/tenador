/**
 * نقشه‌ی ریدایرکت‌های فعال برای middleware. هر نمونه‌ی سرور آن را ۶۰ ثانیه نگه
 * می‌دارد؛ خطای دیتابیس نقشه‌ی قبلی (یا خالی) را برمی‌گرداند — صفحه هرگز به خاطرِ
 * ریدایرکت‌ها خطا نمی‌دهد.
 * ponytail: کشِ هر نمونه ۶۰ث است، پس ریدایرکتِ تازه تا یک دقیقه روی نمونه‌های گرم دیده نمی‌شود؛
 * اولین درخواست‌های یک نمونه‌ی سرد اگر دیتابیس کند باشد بدونِ ریدایرکت رد می‌شوند.
 */
import connectToDB from "base/configs/db";
import SeoRedirect from "base/models/SeoRedirect";

const TTL_MS = 60_000;
const COLD_WAIT_MS = 300;
let cache = { map: new Map(), loadedAt: 0 };
let loading = null;

export function clearRedirectMapCache() {
  cache = { map: new Map(), loadedAt: 0 };
  loading = null;
}

async function load() {
  try {
    await connectToDB();
    const rows = await SeoRedirect.find({ active: true }).select("source destination type").lean();
    cache = { map: new Map(rows.map((row) => [row.source, { destination: row.destination, type: row.type === 302 ? 302 : 301 }])), loadedAt: Date.now() };
  } catch (err) {
    console.error("[seo-redirects] map load failed:", err?.message || err);
    cache = { ...cache, loadedAt: Date.now() };
  } finally {
    loading = null;
  }
  return cache.map;
}

/**
 * هیچ درخواستی منتظرِ دیتابیس نمی‌ماند: نقشه‌ی منقضی فوراً برگردانده و در پس‌زمینه
 * تازه می‌شود؛ نقشه‌ی سرد حداکثر COLD_WAIT_MS صبر می‌کند و بعد بدونِ ریدایرکت رد می‌شود.
 */
export async function getRedirectMap() {
  if (Date.now() - cache.loadedAt < TTL_MS) return cache.map;
  loading ||= load();
  if (cache.loadedAt) return cache.map;
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(cache.map), COLD_WAIT_MS);
  });
  return Promise.race([loading, timeout]).finally(() => clearTimeout(timer));
}
