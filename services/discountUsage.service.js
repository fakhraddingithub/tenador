/**
 * شمارشِ «حداکثر استفاده کل»ِ قوانینِ تخفیف.
 *
 * هر سفارش برای هر قانون یک استفاده است (نه هر قلم) و شناسه‌ی قوانینش در
 * order.discountRules می‌ماند تا لغو یا حذفِ سفارش همان استفاده را آزاد کند.
 */
import DiscountRule from "base/models/DiscountRule";
import Order from "base/models/Order";

const refuse = (message) => Object.assign(new Error(message), { status: 409, code: "WALLET_CHECKOUT_ERROR" });

/** شناسه‌ی یکتای DiscountRuleهایی که روی این اقلامِ قیمت‌گذاری‌شده نشسته‌اند (نه حراج و نه تخفیفِ تعدادی) */
export function discountRuleIdsOf(pricedItems) {
  const rules = pricedItems.flatMap((item) => item.appliedRules || []);
  return [...new Set(rules.filter((rule) => rule.type !== "flash" && rule.type !== "quantity").map((rule) => String(rule.id)))].sort();
}

// timestamps: false → شمارش نباید مثلِ ویرایشِ قانون دیده شود (syncDiscountSelections با updatedAt مقایسه می‌کند)
const countUses = (ids, by, session) =>
  DiscountRule.updateMany(
    { _id: { $in: ids }, ...(by < 0 && { usedCount: { $gt: 0 } }) },
    { $inc: { usedCount: by } },
    { session, timestamps: false },
  );

/**
 * استفاده‌ی این سفارش را ثبت می‌کند؛ سفارش باید از قبل نوشته شده باشد. اگر بین
 * قیمت‌گذاری و ثبت، ظرفیت پر شده یا سفارشِ دیگری «اولین سفارش» شده باشد 409 می‌دهد و
 * چیزی شمرده نمی‌ماند. ترتیبِ «اول شمارش، بعد بررسیِ اولین سفارش» عمدی است: نوشتن روی
 * همان سند دو ثبتِ هم‌زمان را پشتِ هم می‌کند.
 */
export async function claimDiscountUses(order, session = null, ids = order.discountRules || []) {
  const claimed = [];
  try {
    for (const _id of ids) {
      const rule = await DiscountRule.findOneAndUpdate(
        { _id, $or: [{ usageLimit: null }, { $expr: { $lt: ["$usedCount", "$usageLimit"] } }] },
        { $inc: { usedCount: 1 } },
        { session, timestamps: false },
      ).lean();
      if (!rule) throw refuse("ظرفیت یکی از تخفیف‌های سبد همین حالا تمام شد؛ مبلغ جدید را ببینید و دوباره ثبت کنید");
      claimed.push(_id);
      if (rule.conditions?.onlyFirstOrders && await Order.exists({
        user: order.user, _id: { $ne: order._id }, fulfillmentStatus: { $ne: "CANCELED" },
      }).session(session)) {
        throw refuse(`تخفیف «${rule.title}» فقط برای اولین سفارش است؛ مبلغ جدید را ببینید و دوباره ثبت کنید`);
      }
    }
  } catch (error) {
    // داخلِ تراکنش، خودِ تراکنش برمی‌گردد
    if (!session && claimed.length) await countUses(claimed, -1, null);
    throw error;
  }
}

/** لغو یا حذفِ سفارش (by = -1) و بازگرداندنِ سفارشِ لغوشده (by = 1، بدونِ بررسیِ سقف: تصمیمِ ادمین است) */
export async function adjustDiscountUses(order, by, session = null) {
  if (order.discountRules?.length) await countUses(order.discountRules, by, session);
}

/** قیمتِ کش‌شده‌ی لیست‌ها فقط وقتی باطل می‌شود که قانونی به سقفش رسیده یا همین حالا از آن برگشته باشد. */
export async function refreshLimitedDiscountPrices(ids) {
  if (!ids?.length) return;
  try {
    const atLimit = await DiscountRule.exists({
      _id: { $in: ids }, usageLimit: { $ne: null }, $expr: { $gte: ["$usedCount", { $subtract: ["$usageLimit", 1] }] },
    });
    if (atLimit) (await import("@/lib/revalidate")).revalidateContent(["products", "events"]);
  } catch (error) {
    console.error("[discountUsage:refresh]", error);
  }
}
