/**
 * services/adminOrderList.js
 *
 * فیلتر و جستجوی لیستِ سفارشاتِ پنل، مشترک بین خودِ لیست (GET /api/admin/orders) و
 * دکمه‌های «قبلی/بعدی» صفحه‌ی سفارش. اگر جدا بودند، ناوبری از لیستی که ادمین دیده بود
 * منحرف می‌شد.
 */
import Order from "base/models/Order";
import { buildSearchFilter } from "@/lib/search";

/** جدیدترین اول؛ _id به‌عنوان tiebreaker تا ترتیب پایدار بماند */
export const ORDER_LIST_SORT = { createdAt: -1, _id: -1 };

export function orderListFilter(searchParams) {
  const filter = {};
  for (const key of ["paymentStatus", "fulfillmentStatus", "paymentMethod"]) {
    const value = searchParams.get(key);
    if (value && value !== "all") filter[key] = value;
  }
  return { filter, search: searchParams.get("search")?.trim() || "" };
}

/** خریدار را به `userObj` وصل می‌کند و سفارش‌های نامربوط به عبارت را کنار می‌گذارد. */
export function orderSearchStages(search) {
  return [
    {
      $lookup: {
        from: "users",
        localField: "user",
        foreignField: "_id",
        as: "userObj",
        pipeline: [{ $project: { name: 1, lastName: 1, phone: 1, email: 1 } }],
      },
    },
    { $unwind: { path: "$userObj", preserveNullAndEmptyArrays: true } },
    // هر توکنِ عبارت باید در یکی از این فیلدها بیاید — پس «رضا ۱۲۳۴» هم
    // کار می‌کند و ترتیبِ «نام خانوادگی نام» هم فرقی ندارد.
    {
      $match: buildSearchFilter(search, [
        "trackingCode",
        "userObj.name",
        "userObj.lastName",
        "userObj.phone",
        "userObj.email",
      ]) || {},
    },
  ];
}

/**
 * سفارشِ قبلی (ردیفِ بالایی، جدیدتر) و بعدی (ردیفِ پایینی، قدیمی‌تر).
 *
 * از روی *جایگاهِ* سفارش در ترتیبِ لیست حساب می‌شود، نه عضویتش در فیلتر: اگر ادمین
 * وضعیت را عوض کند و سفارش از فیلتر بیرون برود، قبلی/بعدی همچنان درست می‌ماند.
 *
 * `from=user` → فقط سفارش‌های همان مشتری؛ وگرنه همان فیلترها و جستجوی لیست.
 */
export async function findOrderNeighbors(order, searchParams) {
  const { filter, search } = searchParams.get("from") === "user"
    ? { filter: { user: order.user }, search: "" }
    : orderListFilter(searchParams);

  const nearest = async (operator, direction) => {
    const [found] = await Order.aggregate([
      {
        $match: {
          ...filter,
          $or: [
            { createdAt: { [operator]: order.createdAt } },
            { createdAt: order.createdAt, _id: { [operator]: order._id } },
          ],
        },
      },
      { $sort: { createdAt: direction, _id: direction } },
      ...(search ? orderSearchStages(search) : []),
      { $limit: 1 },
      { $project: { trackingCode: 1 } },
    ]);
    return found || null;
  };

  const [previous, next] = await Promise.all([nearest("$gt", 1), nearest("$lt", -1)]);
  return { previous, next };
}
