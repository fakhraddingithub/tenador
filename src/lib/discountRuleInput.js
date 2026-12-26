/**
 * اعتبارسنجیِ قانونِ تخفیف — یک تابعِ خالص برای فرم، POST و PATCH.
 *
 * فقط فیلدهای همین فهرست نوشته می‌شوند (شمارنده‌ی استفاده و منبع از بدنه‌ی درخواست
 * نمی‌آیند). در PATCH فیلدِ نفرستاده دست نمی‌خورد، پس فعال/غیرفعال کردنِ یک قانونِ
 * قدیمی به کامل‌بودنِ بقیه‌ی فیلدهایش گیر نمی‌کند.
 */
import { validateDiscountDates } from "./discountDateValidation.js";
import { sanitizeProductSelection } from "./productSelectionRules.js";

export const DISCOUNT_TYPE_LABELS = {
  global: "همه محصولات",
  product: "محصولات منتخب",
  category: "دسته‌بندی",
  brand: "برند",
  serie: "سری",
  variant: "واریانت",
  userRole: "نقش کاربر",
  userLevel: "سطح کاربر",
  cartValue: "حداقل سبد",
};

export const DISCOUNT_ROLES = { coach: "مربی", national_player: "ملی‌پوش", store: "فروشگاه", user: "کاربر عادی" };
export const DISCOUNT_LEVELS = { 1: "نقره‌ای", 2: "طلایی", 3: "پلاتینیوم" };

/** نوع‌هایی که هدفشان مستقیم انتخاب می‌شود (نه با قوانینِ انتخابِ محصول). */
export const ENTITY_TYPES = ["category", "brand", "serie", "variant"];

const TARGETING_KEYS = ["type", "targets", "targetBrands", "targetRoles", "targetLevels", "productSelection"];
const ids = (value) =>
  [...new Set((Array.isArray(value) ? value : []).map((id) => String(id?._id ?? id ?? "")))].filter((id) => /^[0-9a-fA-F]{24}$/.test(id));
const blank = (value) => value === null || value === undefined || value === "";

/**
 * @param {object} body     بدنه‌ی درخواست
 * @param {object|null} current قانونِ ذخیره‌شده (PATCH) یا null (ساخت)
 * @returns {{ data: object, fieldErrors: object }}
 *   data.productSelection: undefined = دست نزن، null = پاک کن
 */
export function normalizeDiscountRule(body, current = null) {
  const data = {};
  const fieldErrors = {};
  const sent = (key) => !current || body[key] !== undefined;

  if (sent("title")) {
    data.title = typeof body.title === "string" ? body.title.trim() : "";
    if (!data.title) fieldErrors.title = "عنوان قانون را بنویسید";
  }

  if (sent("discount")) {
    const { kind, value, maxAmount } = body.discount || {};
    const amount = blank(value) ? NaN : Number(value);
    const cap = blank(maxAmount) || Number(maxAmount) === 0 ? null : Number(maxAmount);
    data.discount = { kind, value: amount, maxAmount: kind === "percent" ? cap : null };
    if (kind !== "percent" && kind !== "amount") fieldErrors.discount = "نوع محاسبه‌ی تخفیف معتبر نیست";
    else if (!Number.isFinite(amount) || amount <= 0) fieldErrors.discount = "مقدار تخفیف باید بیشتر از صفر باشد";
    else if (kind === "percent" && amount > 100) fieldErrors.discount = "درصد تخفیف نمی‌تواند بیشتر از ۱۰۰ باشد";
    else if (data.discount.maxAmount !== null && !(cap > 0 && Number.isFinite(cap))) fieldErrors.discount = "سقف تخفیف معتبر نیست";
  }

  if (!current || TARGETING_KEYS.some((key) => body[key] !== undefined)) {
    const type = body.type ?? current?.type;
    const sameType = !!current && current.type === type;
    const input = (key) => (body[key] !== undefined ? body[key] : sameType ? current[key] : undefined);
    Object.assign(data, { type, targets: [], targetBrands: [], targetRoles: [], targetLevels: [], productSelection: null });

    if (!Object.hasOwn(DISCOUNT_TYPE_LABELS, type ?? "")) {
      fieldErrors.type = "نوع تخفیف را انتخاب کنید";
    } else if (type === "product") {
      // کلاینتِ قدیمی فقط targets می‌فرستد؛ همان فهرستِ ثابت می‌ماند و قوانینِ قبلی کنار می‌روند.
      const legacy = body.productSelection == null && body.targets !== undefined;
      const selection = legacy ? null : input("productSelection");
      if (selection || !ids(input("targets")).length) {
        const result = sanitizeProductSelection(selection);
        if (result.error) fieldErrors.productSelection = result.error;
        else data.productSelection = result.selection;
      }
      data.targets = ids(input("targets"));
    } else if (ENTITY_TYPES.includes(type)) {
      data.targets = ids(input("targets"));
      if (!data.targets.length) fieldErrors.targets = `حداقل یک ${DISCOUNT_TYPE_LABELS[type]} انتخاب کنید`;
      if (type === "category") data.targetBrands = ids(input("targetBrands"));
    } else if (type === "userRole") {
      data.targetRoles = [...new Set(input("targetRoles") || [])].filter((role) => Object.hasOwn(DISCOUNT_ROLES, role));
      if (!data.targetRoles.length) fieldErrors.targetRoles = "حداقل یک نقش انتخاب کنید";
    } else if (type === "userLevel") {
      data.targetLevels = [...new Set((input("targetLevels") || []).map(Number))].filter((level) => Object.hasOwn(DISCOUNT_LEVELS, level));
      if (!data.targetLevels.length) fieldErrors.targetLevels = "حداقل یک سطح انتخاب کنید";
    }
  }

  if (body.conditions !== undefined) {
    const { minCartValue, onlyFirstOrders, maxUsagePerUser } = body.conditions || {};
    data.conditions = {
      minCartValue: Number(minCartValue) || 0,
      onlyFirstOrders: !!onlyFirstOrders,
      maxUsagePerUser: Number(maxUsagePerUser) || null,
    };
    if (data.conditions.minCartValue < 0) fieldErrors.conditions = "حداقل سبد خرید معتبر نیست";
  }

  if (body.priority !== undefined) {
    data.priority = blank(body.priority) ? 1000 : Number(body.priority);
    if (!Number.isFinite(data.priority)) fieldErrors.priority = "اولویت معتبر نیست";
  }
  if (body.usageLimit !== undefined) {
    data.usageLimit = blank(body.usageLimit) ? null : Number(body.usageLimit);
    if (data.usageLimit !== null && !(Number.isInteger(data.usageLimit) && data.usageLimit > 0)) {
      fieldErrors.usageLimit = "حداکثر استفاده باید یک عدد صحیح مثبت باشد";
    }
  }
  for (const key of ["active", "combinable"]) if (body[key] !== undefined) data[key] = body[key] === true;
  if (body.note !== undefined) data.note = String(body.note ?? "").trim();

  if (!current || body.startAt !== undefined || body.endAt !== undefined) {
    const { startAt, endAt, error } = validateDiscountDates(body, current || {});
    if (error) fieldErrors.dates = error;
    if (sent("startAt")) data.startAt = startAt;
    if (sent("endAt")) data.endAt = endAt;
  }

  return { data, fieldErrors };
}
