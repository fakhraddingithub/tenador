/**
 * انتخابِ محصولِ قوانینِ تخفیف (نوعِ product).
 *
 * قوانینِ انتخاب (دسته، برند، رنگ، …) روی سند می‌مانند، ولی نتیجه‌شان در همان
 * `targets` نوشته می‌شود که موتورِ قیمت از قبل می‌خواند؛ پس هیچ مسیرِ قیمت‌گذاری از
 * وجودِ آن‌ها خبر ندارد. syncDiscountSelections پس از هر تغییرِ محصول (از
 * revalidateContent) و هر شب (cron) targets را تازه می‌کند، تا محصولِ جدیدِ یک دسته
 * مثلِ کالکشن‌ها خودبه‌خود واردِ تخفیف شود.
 */
import mongoose from "mongoose";
import DiscountRule from "base/models/DiscountRule";
import { normalizeDiscountRule } from "@/lib/discountRuleInput";
import { resolveProductRuleIds, DISCOUNT_RULE_PRODUCT_TYPES } from "base/services/eventProductResolver";

const usesDiscountRule = (selection) => !!selection?.rules?.some((rule) => rule.type === "discountRule");

export async function resolveSelectionTargets(selection) {
  const excluded = new Set(selection.excludedIds || []);
  return (await resolveProductRuleIds(selection.rules)).filter((id) => !excluded.has(id));
}

/**
 * ارجاع به قانونِ تخفیفِ دیگر: قانونِ حذف‌شده کنار می‌رود؛ ارجاع به خود، به قانونی که
 * محصول ندارد و هر زنجیره‌ای رد می‌شود (وگرنه نتیجه به ترتیبِ به‌روزرسانی بستگی داشت).
 * selection را در جا تمیز می‌کند و پیامِ خطا یا null برمی‌گرداند.
 */
export async function checkDiscountReferences(selection, selfId = null) {
  if (!usesDiscountRule(selection)) return null;
  const self = selfId ? String(selfId) : null;
  const wanted = selection.rules.filter((rule) => rule.type === "discountRule").flatMap((rule) => rule.value);
  if (self && wanted.includes(self)) return "یک قانون تخفیف نمی‌تواند محصولاتش را از خودش بگیرد";

  const found = await DiscountRule.find({ _id: { $in: wanted } }).select("title type productSelection").lean();
  for (const rule of found) {
    if (!DISCOUNT_RULE_PRODUCT_TYPES.includes(rule.type)) return `قانون «${rule.title}» به محصول خاصی محدود نیست و نمی‌شود محصولاتش را گرفت`;
    if (usesDiscountRule(rule.productSelection)) return `قانون «${rule.title}» خودش محصولاتش را از قانون دیگری می‌گیرد؛ همان قانون اصلی را انتخاب کنید`;
  }
  if (self) {
    const parent = await DiscountRule.findOne({
      type: "product",
      "productSelection.rules": { $elemMatch: { type: "discountRule", value: self } },
    }).select("title").lean();
    if (parent) return `قانون «${parent.title}» محصولاتش را از این قانون می‌گیرد؛ این قانون نمی‌تواند به قانون دیگری وابسته باشد`;
  }

  const existing = new Set(found.map((rule) => String(rule._id)));
  for (const rule of selection.rules) {
    if (rule.type === "discountRule") rule.value = rule.value.filter((id) => existing.has(id));
  }
  selection.rules = selection.rules.filter((rule) => rule.type !== "discountRule" || rule.value.length);
  return selection.rules.length ? null : "قانون تخفیفی که انتخاب شده بود حذف شده است؛ محصولات را دوباره انتخاب کنید";
}

/** بدنه‌ی POST/PATCH → فیلدهای آماده‌ی نوشتن، با targetsِ حساب‌شده از قوانینِ انتخابِ محصول. */
export async function prepareDiscountRule(body, current = null) {
  const { data, fieldErrors } = normalizeDiscountRule(body, current);
  if (data.productSelection && !Object.keys(fieldErrors).length) {
    const error = await checkDiscountReferences(data.productSelection, current?._id);
    if (error) fieldErrors.productSelection = error;
    else data.targets = await resolveSelectionTargets(data.productSelection);
  }
  return { data, fieldErrors };
}

/**
 * targetsِ همه‌ی قوانینِ دارای انتخابِ محصول را تازه می‌کند.
 *
 * نوشتن از درایورِ خام است تا نه دفترِ فعالیتِ ادمین پر شود و نه updatedAt عوض شود؛
 * شرطِ updatedAt یعنی اگر ادمین هم‌زمان قانون را ذخیره کرده باشد، نتیجه‌ی او می‌ماند.
 * @returns {Promise<number>} تعدادِ قوانینی که واقعاً عوض شدند
 */
export async function syncDiscountSelections() {
  const rules = await DiscountRule.find({ type: "product", "productSelection.rules.0": { $exists: true } })
    .select("targets productSelection updatedAt")
    .lean();
  // قوانینِ وابسته به قانونِ دیگر باید targetsِ تازه‌ی آن را ببینند.
  rules.sort((a, b) => usesDiscountRule(a.productSelection) - usesDiscountRule(b.productSelection));

  let changed = 0;
  for (const rule of rules) {
    try {
      const next = await resolveSelectionTargets(rule.productSelection);
      const before = new Set((rule.targets || []).map(String));
      if (next.length === before.size && next.every((id) => before.has(id))) continue;
      const result = await DiscountRule.collection.updateOne(
        { _id: rule._id, updatedAt: rule.updatedAt },
        { $set: { targets: next.map((id) => new mongoose.Types.ObjectId(id)) } },
      );
      changed += result.modifiedCount;
    } catch (error) {
      // targetsِ قبلی می‌ماند؛ یک قانونِ خراب جلوی بقیه را نمی‌گیرد.
      console.error("[discountSelection:sync]", String(rule._id), error);
    }
  }
  return changed;
}
