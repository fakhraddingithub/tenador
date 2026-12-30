/**
 * PATCH /api/admin/comments/:id/content → ویرایشِ متن، امتیاز و تصاویرِ نظر
 *
 * بدنه: { updatedAt, text?, rating?, images? } — کلیدِ نفرستاده دست نمی‌خورد؛
 * rating: null امتیاز را برمی‌دارد. updatedAt نسخه‌ای است که ادمین دیده؛ اگر
 * نظر از آن پس عوض شده باشد ۴۰۹ برمی‌گردد. وضعیت، پاداش و خریدِ تأییدشده اینجا
 * هرگز نوشته نمی‌شوند.
 */

import { NextResponse } from "next/server";
import mongoose from "mongoose";
import connectToDB from "base/configs/db";
import "base/models/registerModels";
import Comment from "base/models/Comment";
import { revalidateContent } from "@/lib/revalidate";
import requireAdminPermission from "@/lib/requireAdminPermission";
import { COMMENT_MAX_IMAGES, commentTextError, isTrustedImageUrl } from "@/lib/commentInput";

const fail = (message, status = 400) => NextResponse.json({ message }, { status });
const STALE = "این نظر پس از باز شدنِ پنجره‌ی ویرایش تغییر کرده است؛ پنجره را ببندید و دوباره باز کنید";

export async function PATCH(req, { params }) {
  const { denied } = await requireAdminPermission("comments.edit");
  if (denied) return denied;

  try {
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return fail("شناسه نظر نامعتبر است");

    const body = (await req.json().catch(() => null)) || {};
    const { text, rating, images, updatedAt } = body;

    // null یعنی نظرِ قدیمیِ بدونِ updatedAt؛ نفرستادنش یعنی کلاینت نسخه را نمی‌داند.
    const version = updatedAt === null ? null : new Date(updatedAt);
    if (version && Number.isNaN(version.getTime())) return fail("نسخه‌ی نظر ارسال نشده است");
    if (text === undefined && rating === undefined && images === undefined) return fail("تغییری ارسال نشده است");

    await connectToDB();
    const current = await Comment.findById(id).select("parent images isVerifiedPurchase").lean();
    if (!current) return fail("نظر یافت نشد", 404);
    if (current.parent && (rating !== undefined || images !== undefined)) {
      return fail("پاسخ‌ها امتیاز و تصویر ندارند");
    }

    const $set = {};
    const $unset = {};

    if (text !== undefined) {
      const trimmed = typeof text === "string" ? text.trim() : "";
      const message = commentTextError(trimmed);
      if (message) return fail(message);
      $set.text = trimmed;
    }

    if (rating === null) $unset.rating = 1;
    else if (rating !== undefined) {
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) return fail("امتیاز باید عددی بین ۱ تا ۵ باشد");
      $set.rating = rating;
    }

    if (images !== undefined) {
      if (!Array.isArray(images)) return fail("قالب تصاویر نامعتبر است");
      const urls = [...new Set(images)];
      if (urls.length > COMMENT_MAX_IMAGES) return fail("حداکثر ۴ تصویر برای هر نظر مجاز است");
      // تصویرِ فعلیِ خودِ نظر (هر میزبانی) می‌تواند بماند؛ قاعده فقط برای تصویرِ تازه است.
      const added = urls.filter((url) => !(current.images || []).includes(url));
      if (added.some((url) => !isTrustedImageUrl(url))) return fail("آدرس یکی از تصاویر نامعتبر است");
      if (added.length && !current.isVerifiedPurchase) return fail("تصویر فقط برای نظرِ خریدِ تأییدشده مجاز است");
      $set.images = urls;
    }

    // به‌جای save(): نظرِ قدیمیِ بدونِ status (فقط approved:true) با save وضعیتِ
    // پیش‌فرضِ pending می‌گرفت و ویرایشِ متن، آن را از سایت برمی‌داشت.
    const comment = await Comment.findOneAndUpdate(
      { _id: id, updatedAt: version },
      { ...(Object.keys($set).length && { $set }), ...(Object.keys($unset).length && { $unset }) },
      { returnDocument: "after", runValidators: true },
    )
      .select("text rating images updatedAt")
      .lean();
    if (!comment) return fail(STALE, 409);

    revalidateContent(["comments"]);
    return NextResponse.json({ message: "نظر ویرایش شد", comment });
  } catch (error) {
    console.error("[PATCH /api/admin/comments/:id/content]", error);
    return fail("ویرایش نظر انجام نشد؛ دوباره تلاش کنید", 500);
  }
}
