/**
 * src/lib/trackingReservation.js
 *
 * «رزرو» در سیستم انبار: کدی که reservationSet آن null یا ناموجود نیست به هیچ
 * سفارشی اختصاص داده نمی‌شود و فقط ادمینِ انبار آزادش می‌کند. این فایل reservationSet
 * و reservationsets را فقط می‌خواند؛ هیچ‌وقت رویشان نمی‌نویسد.
 *
 * reservationSet در اسکیمای mongoose این اپ تعریف نشده (اسکیمای انبار مالِ این اپ
 * نیست)، پس همه‌ی کوئری‌ها strictQuery: false دارند و خواندن‌ها lean هستند.
 */

import { connectWarehouseDB, getUsedItemTrackingModel } from "@/lib/warehouseDb";

const LOOSE = { strictQuery: false };

export const NOT_RESERVED = {
  $or: [{ reservationSet: null }, { reservationSet: { $exists: false } }],
};

/** فیلترِ «قابل اختصاص»: آزاد از رزرو و بدون سفارش. sameOrderId یعنی اختصاصِ دوباره به همان سفارش مجاز است */
export function assignableFilter(_id, sameOrderId = null) {
  return {
    _id,
    ...NOT_RESERVED,
    tenadorOrderId: { $in: sameOrderId ? [null, "", String(sameOrderId)] : [null, ""] },
  };
}

export function reservedMessage(name) {
  return name
    ? `این کد رهگیری در مجموعه‌ی «${name}» رزرو شده و قابل اختصاص به سفارش نیست`
    : "این کد رهگیری رزرو شده و قابل اختصاص به سفارش نیست";
}

/** نامِ مجموعه‌ی رزرو (یا null) */
export async function reservationSetName(conn, reservationSet) {
  if (reservationSet == null) return null;
  const set = await conn.collection("reservationsets").findOne(
    { _id: reservationSet },
    { projection: { name: 1 } },
  );
  return set?.name || null;
}

/** پیامِ رزرو برای یک سندِ lean، یا null اگر رزرو نیست */
export async function reservationError(conn, doc) {
  if (doc?.reservationSet == null) return null;
  return reservedMessage(await reservationSetName(conn, doc.reservationSet));
}

/**
 * اختصاصِ اتمیک: چک و نوشتن در یک updateOne شرطی. اگر شرط نخورد هیچ چیز
 * (نه history، نه فیلدی) نوشته نمی‌شود و پیامِ فارسی برمی‌گردد؛ در موفقیت null.
 */
export async function claimTracking(conn, Model, _id, update, { sameOrderId = null } = {}) {
  const res = await Model.updateOne(assignableFilter(_id, sameOrderId), update, LOOSE);
  if (res.matchedCount === 1) return null;

  const now = await Model.findById(_id).lean();
  if (!now) return "آیتمی با این بارکد یافت نشد";
  return (
    (await reservationError(conn, now)) ||
    (now.tenadorOrderId
      ? `این آیتم قبلاً به سفارش ${now.tenadorOrderId} اختصاص داده شده`
      : "این کد رهگیری در حال حاضر قابل اختصاص به سفارش نیست")
  );
}

/**
 * پیش از مقداردادنِ usedproducts.order: اگر رکوردِ useditemtrackings یکی از این
 * محصولات دست دوم رزرو باشد، پیامِ خطا؛ وگرنه null.
 * اتصالِ ناموفق به انبار خطا پرتاب می‌کند (fail-closed): بدون دانستنِ وضعیت رزرو، اختصاص انجام نمی‌شود.
 */
export async function usedProductsReservationError(usedProductIds) {
  const ids = [...new Set((usedProductIds || []).filter(Boolean).map(String))];
  if (ids.length === 0) return null;
  const conn = await connectWarehouseDB();
  const reserved = await getUsedItemTrackingModel(conn)
    .findOne({ usedProductRef: { $in: ids }, reservationSet: { $ne: null } }, null, LOOSE)
    .lean();
  return reserved ? reservedMessage(await reservationSetName(conn, reserved.reservationSet)) : null;
}
