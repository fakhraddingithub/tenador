/**
 * اعتبارسنجیِ ریدایرکتِ پنل سئو — خالص. existing فهرستِ ریدایرکت‌های موجود
 * ({_id, source, destination, active}) است؛ رکوردِ در حالِ ویرایش با _id شناخته می‌شود.
 */
import { normalizeSeoPath } from "./seoFields.js";

export const REDIRECT_TYPES = [301, 302];
const PROTECTED = ["/p-admin", "/p-user", "/api", "/_next"];
const isUnder = (path, root) => path === root || path.startsWith(`${root}/`);
// همان شرطِ matcher ِ middleware: مسیرِ فایل‌دار هرگز به middleware نمی‌رسد.
const looksLikeFile = (path) => /\.[a-zA-Z0-9]+$/.test(path);

/** مسیرِ داخلیِ مقصد، یا null برای مقصدِ خارجی. */
function internalPath(destination) {
  return normalizeSeoPath(destination);
}

export function validateRedirect(input, existing = []) {
  const errors = {};
  const id = input?._id ? String(input._id) : "";
  const others = existing.filter((item) => String(item._id) !== id);

  const rawSource = typeof input?.source === "string" ? input.source.trim() : "";
  const source = rawSource ? normalizeSeoPath(rawSource) : null;
  if (!source) errors.source = "آدرسِ مبدأ باید یک مسیرِ همین سایت باشد.";
  else if (source === "/") errors.source = "صفحه‌ی اصلی را نمی‌توان ریدایرکت کرد.";
  else if (PROTECTED.some((root) => isUnder(source, root))) errors.source = "مسیرهای پنل، حساب کاربری و API ریدایرکت نمی‌شوند.";
  else if (looksLikeFile(source)) errors.source = "مسیرِ فایل (با پسوند) ریدایرکت نمی‌شود.";
  else if (others.some((item) => item.source === source)) errors.source = "برای این مبدأ قبلاً ریدایرکت ثبت شده است.";

  const destination = typeof input?.destination === "string" ? input.destination.trim() : "";
  let destPath = null;
  if (!destination) errors.destination = "مقصد را وارد کنید.";
  else if (/^https:\/\//i.test(destination)) {
    try {
      new URL(destination);
      destPath = internalPath(destination);
    } catch {
      errors.destination = "آدرسِ مقصد معتبر نیست.";
    }
  } else if (destination.startsWith("/") && !destination.startsWith("//")) {
    destPath = internalPath(destination);
  } else {
    errors.destination = "مقصد باید با / شروع شود یا یک آدرسِ کاملِ https باشد.";
  }
  if (destination.length > 1000) errors.destination = "آدرسِ مقصد بیش از حد طولانی است.";

  if (!errors.destination && source && destPath) {
    const active = others.filter((item) => item.active !== false);
    if (destPath === source) errors.destination = "مقصد همان مبدأ است.";
    else if (active.some((item) => item.source === destPath && internalPath(item.destination) === source)) {
      errors.destination = "این ریدایرکت با ریدایرکتِ موجود یک حلقه می‌سازد.";
    } else if (active.some((item) => item.source === destPath)) {
      errors.destination = "مقصد خودش ریدایرکت می‌شود (زنجیره). مستقیم به مقصدِ نهایی ریدایرکت کنید.";
    }
  }
  if (!errors.source && source && (input?.active ?? true) !== false) {
    const pointing = others.find((item) => item.active !== false && internalPath(item.destination) === source);
    if (pointing && !errors.destination) errors.source = `ریدایرکتِ «${pointing.source}» به همین مبدأ می‌رسد (زنجیره). اول آن را به مقصدِ نهایی ببرید.`;
  }

  const type = input?.type === undefined || input?.type === null || input?.type === "" ? 301 : Number(input.type);
  if (!REDIRECT_TYPES.includes(type)) errors.type = "نوع فقط ۳۰۱ یا ۳۰۲ است.";
  const note = typeof input?.note === "string" ? input.note.trim().slice(0, 300) : "";

  return {
    redirect: { source: source || "", destination, type, active: input?.active !== false, note },
    errors,
  };
}
