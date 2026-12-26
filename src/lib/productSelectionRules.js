/**
 * قوانینِ انتخابِ محصول — مشترک بینِ کالکشن‌ها (EventForm) و قوانینِ تخفیف.
 *
 * خالص و بدونِ import: هم فرم‌ها و هم روت‌ها از همین فهرست استفاده می‌کنند. تبدیلِ
 * قانون به محصول کارِ services/eventProductResolver.js است؛ نوعِ جدید باید آن‌جا هم
 * یک شاخه داشته باشد.
 *
 * input: entity → آرایه‌ی شناسه (EventEntityPicker) · discountRules → آرایه‌ی شناسه‌ی
 * قانون · number/tags → ورودیِ ساده · color/attribute → آبجکت · none → بدونِ مقدار.
 */
export const PRODUCT_RULES = {
  manual: { label: "محصولات مشخص", input: "entity", searchType: "product", hint: "محصولات را جستجو و انتخاب کنید" },
  category: { label: "دسته‌بندی", input: "entity", searchType: "category", hint: "دسته‌بندی‌ها را انتخاب کنید" },
  brand: { label: "برند", input: "entity", searchType: "brand", hint: "برندها را انتخاب کنید" },
  serie: { label: "سری", input: "entity", searchType: "serie", hint: "سری‌ها را انتخاب کنید" },
  sport: { label: "ورزش", input: "entity", searchType: "sport", hint: "ورزش‌ها را انتخاب کنید" },
  featured: { label: "ویژه‌شده", input: "none" },
  bestseller: { label: "پرفروش‌ها", input: "number", placeholder: "تعداد (پیش‌فرض ۵۰)" },
  new: { label: "محصولات جدید", input: "number", placeholder: "تعداد روز (پیش‌فرض ۳۰)" },
  discountRule: { label: "بر اساس قانون تخفیف", input: "discountRules" },
  color: { label: "بر اساس رنگ", input: "color" },
  attribute: { label: "بر اساس مشخصات", input: "attribute" },
  tag: { label: "تگ", input: "tags", placeholder: "تگ‌ها را با کاما جدا کنید" },
};

const MAX_RULES = 30;
const isId = (value) => /^[0-9a-fA-F]{24}$/.test(value);
const isObject = (value) => !!value && typeof value === "object" && !Array.isArray(value);
const list = (value) => (Array.isArray(value) ? value : []);
const idList = (value) => [...new Set(list(value).map((id) => String(id ?? "").toLowerCase()))].filter(isId);

/** مقدارِ خالیِ هر نوع؛ با عوض‌شدنِ نوعِ قانون، مقدارِ قبلی معنا ندارد. */
export function emptyRuleValue(type) {
  switch (PRODUCT_RULES[type]?.input) {
    case "entity":
    case "discountRules":
    case "tags":
      return [];
    case "color":
      return { hex: "#ff0080", excludedIds: [] };
    case "attribute":
      return { filters: {} };
    default:
      return "";
  }
}

/** مقدارِ تمیزِ یک قانون، یا null اگر قانون هنوز کامل نیست (و محصولی انتخاب نمی‌کند). */
export function cleanRuleValue({ type, value } = {}) {
  switch (PRODUCT_RULES[type]?.input) {
    case "entity":
    case "discountRules": {
      const ids = idList(value);
      return ids.length ? ids : null;
    }
    case "tags": {
      const tags = [...new Set(list(value).map((tag) => String(tag ?? "").trim()).filter(Boolean))];
      return tags.length ? tags : null;
    }
    case "number": {
      if (value === "" || value === null || value === undefined) return "";
      const number = Number(value);
      return Number.isInteger(number) && number > 0 ? number : null;
    }
    case "color":
      return isObject(value) && /^#[0-9a-fA-F]{6}$/.test(value.hex)
        ? { hex: value.hex.toLowerCase(), excludedIds: idList(value.excludedIds) }
        : null;
    case "attribute": {
      const filters = Object.fromEntries(
        Object.entries(isObject(value) && isObject(value.filters) ? value.filters : {})
          .map(([name, values]) => [name, list(values).filter((v) => typeof v === "string" || typeof v === "number")])
          .filter(([, values]) => values.length),
      );
      return Object.keys(filters).length ? { filters } : null;
    }
    case "none":
      return "";
    default:
      return null;
  }
}

/** فقط قانون‌های کامل، برای پیش‌نمایشِ زنده هنگامِ ویرایش. */
export const completeRules = (rules) =>
  list(rules).flatMap((rule) => {
    const value = cleanRuleValue(rule);
    return value === null ? [] : [{ type: rule.type, value }];
  });

/** انتخابِ محصولِ یک قانونِ تخفیف: { selection } یا { error }. */
export function sanitizeProductSelection(input) {
  const rules = isObject(input) ? list(input.rules) : [];
  if (!rules.length) return { error: "حداقل یک قانون انتخاب محصول اضافه کنید" };
  if (rules.length > MAX_RULES) return { error: `حداکثر ${MAX_RULES} قانون انتخاب محصول مجاز است` };
  const clean = [];
  for (const [index, rule] of rules.entries()) {
    const meta = Object.hasOwn(PRODUCT_RULES, rule?.type) ? PRODUCT_RULES[rule.type] : null;
    if (!meta) return { error: `نوع قانون ${index + 1} انتخاب محصول معتبر نیست` };
    const value = cleanRuleValue(rule);
    if (value === null) return { error: `قانون ${index + 1} انتخاب محصول («${meta.label}») مقدار معتبری ندارد` };
    clean.push({ type: rule.type, value });
  }
  return { selection: { rules: clean, excludedIds: idList(input.excludedIds) } };
}
