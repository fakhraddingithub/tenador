/**
 * src/app/api/admin/orders/[orderId]/payments/route.js
 *
 * ثبتِ رسید بانکی توسط خودِ ادمین روی یک سفارش.
 *
 * دقیقاً همان سندی را می‌سازد که رسیدِ مشتری (POST /api/payments/bank-receipt)
 * می‌سازد: BANK_RECEIPT، PENDING، مبلغ = مانده‌ی سفارش. تأیید و مبلغِ واقعی و یورو
 * عمداً این‌جا نیست؛ همان مسیرِ موجودِ /api/admin/payments/[id]/approve انجامش
 * می‌دهد (صفحه بلافاصله مودالِ تأیید را باز می‌کند)، پس منطقِ پولی دوبار نوشته نشده.
 *
 * کلید = payments.approve: هر کسی که می‌تواند رسید را تأیید کند، می‌تواند رسید ثبت کند؛
 * قدرتِ تازه‌ای نمی‌دهد. اعلانِ «پرداخت جدید» ساخته نمی‌شود، چون ادمین خودش ثبت کرده؛
 * با تأیید، مسیرِ approve اعلانِ تأیید را می‌سازد.
 *
 * POST body: { receiptImageUrls: string[] }  (۱ تا ۵ آدرسِ https روی ImageKit)
 */

import { NextResponse } from "next/server";
import mongoose from "mongoose";

import connectToDB from "base/configs/db";
import "base/models/registerModels";
import Order from "base/models/Order";
import Payment from "base/models/Payment";
import Installment from "base/models/Installment";
import { receiptImages, receiptRemoval } from "@/lib/receiptImages";
import { revalidateContent } from "@/lib/revalidate";

import requireAdminPermission from "@/lib/requireAdminPermission";

const MAX_IMAGES = 5;

// فقط آدرسِ https روی دامنه‌ی ImageKit همین سایت (همان قاعده‌ی تصاویرِ نظرات)
function isTrustedImageUrl(value) {
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return false;
    return [process.env.IMAGEKIT_URL_ENDPOINT, process.env.NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT]
      .filter(Boolean)
      .some((endpoint) => {
        try { return url.hostname === new URL(endpoint).hostname; } catch { return false; }
      });
  } catch {
    return false;
  }
}

const fail = (message, status) => NextResponse.json({ message }, { status });

export async function DELETE(req, { params }) {
  const { denied } = await requireAdminPermission("payments.edit");
  if (denied) return denied;

  const { orderId } = await params;
  const body = await req.json().catch(() => null);
  const { paymentId, index, images, action } = body || {};
  if (![orderId, paymentId].every(id => typeof id === "string" && mongoose.Types.ObjectId.isValid(id)) ||
      !Array.isArray(images) || !Number.isSafeInteger(index) || index < 0 || index >= images.length ||
      typeof images[index] !== "string" || body.confirmImage !== true) {
    return fail("اطلاعات یا تأیید حذف تصویر معتبر نیست", 400);
  }
  const conflict = () => fail("رسید تغییر کرده است. اطلاعات تازه را بررسی کنید و دوباره تأیید کنید.", 409);
  try {
    await connectToDB();
    const session = await mongoose.startSession();
    try {
      const result = await session.withTransaction(async () => {
        const payment = await Payment.findOne({
          _id: paymentId, order: orderId, method: "BANK_RECEIPT",
        }).session(session).lean();
        if (!payment) return fail("رسید پیدا نشد", 404);
        const current = receiptImages(payment.bankReceipt);
        if (current.length !== images.length || current.some((url, i) => url !== images[i]) ||
            payment.status !== body.status || payment.amount !== body.amount) return conflict();

        const order = await Order.findOne({ _id: orderId, payments: paymentId })
          .select("paymentsEUR.payment").session(session).lean();
        if (!order) return conflict();
        const downPayment = current.length === 1 &&
          await Installment.exists({ downPayment: paymentId }).session(session);
        const expected = receiptRemoval(payment, downPayment);
        if (expected === "blocked") return fail("آخرین تصویر پیش‌پرداخت تأییدنشده قابل حذف نیست", 409);
        if (expected !== action) return conflict();

        if (expected === "deleteReceipt") {
          if (body.confirmReceipt !== true) return fail("حذف رسید نیاز به تأیید جداگانه دارد", 400);
          const update = { $pull: { payments: payment._id } };
          const options = { session };
          // Preserve the EUR ledger even if a legacy unapproved receipt has a link.
          if (order.paymentsEUR?.some(p => String(p.payment) === String(payment._id))) {
            update.$unset = { "paymentsEUR.$[entry].payment": 1 };
            options.arrayFilters = [{ "entry.payment": payment._id }];
          }
          await Order.updateOne({ _id: orderId }, update, options);
          await Payment.deleteOne({ _id: payment._id }, { session });
        } else {
          // Remove exactly one occurrence and prevent legacy imageUrl from resurfacing.
          await Payment.updateOne({ _id: payment._id }, {
            $set: { "bankReceipt.imageUrls": current.filter((_, i) => i !== index) },
            $unset: { "bankReceipt.imageUrl": 1 },
          }, { session, strict: false });
        }
        return null;
      });
      if (result) return result;
    } finally {
      await session.endSession();
    }
    revalidateContent(["orders", "payments"]);
    return NextResponse.json({ message: action === "deleteReceipt" ? "تصویر و رسید حذف شدند" : "تصویر رسید حذف شد" });
  } catch (error) {
    console.error("[admin/orders/payments DELETE]", error);
    return fail("حذف تصویر رسید انجام نشد", 500);
  }
}

export async function POST(req, { params }) {
  const { actor: admin, denied } = await requireAdminPermission("payments.approve");
  if (denied) return denied;

  try {
    await connectToDB();

    const { orderId } = await params;
    if (!mongoose.Types.ObjectId.isValid(orderId)) return fail("شناسه سفارش نامعتبر است", 400);

    const body = await req.json().catch(() => null);
    const urls = body?.receiptImageUrls;
    if (!Array.isArray(urls) || urls.length === 0) return fail("حداقل یک تصویر رسید الزامی است", 400);
    if (urls.length > MAX_IMAGES) return fail("حداکثر ۵ تصویر رسید مجاز است", 400);
    if (!urls.every(isTrustedImageUrl)) return fail("آدرس تصویر رسید معتبر نیست", 400);

    const session = await mongoose.startSession();
    try {
      let payment;
      await session.withTransaction(async () => {
        payment = null;
        const order = await Order.findById(orderId).session(session);
        if (!order) throw Object.assign(new Error("سفارش یافت نشد"), { status: 404 });
        if (order.fulfillmentStatus === "CANCELED") {
          throw Object.assign(new Error("سفارش لغو شده قابل پرداخت نیست"), { status: 409 });
        }
        if (order.paymentStatus === "PAID") {
          throw Object.assign(new Error("این سفارش قبلاً پرداخت شده است"), { status: 400 });
        }

        // مانده = مبلغ کل − پرداخت‌های تأییدشده (همان محاسبه‌ی مسیرِ رسیدِ مشتری)
        const paid = await Payment.find({ order: order._id, status: "PAID" }).select("amount").session(session).lean();
        const remaining = order.totalPrice - paid.reduce((s, p) => s + (Number(p.amount) || 0), 0);
        if (remaining <= 0) {
          throw Object.assign(new Error("مانده‌ای برای پرداخت این سفارش باقی نمانده است"), { status: 400 });
        }

        [payment] = await Payment.create([{
          order: order._id,
          method: "BANK_RECEIPT",
          amount: remaining,
          status: "PENDING",
          bankReceipt: { imageUrls: urls, uploadedAt: new Date(), reviewStatus: "PENDING" },
          meta: { createdByAdmin: String(admin.userId) },
        }], { session });

        order.payments.push(payment._id);
        await order.save({ session });
      });

      return NextResponse.json({ message: "رسید ثبت شد", payment }, { status: 201 });
    } catch (err) {
      if (err?.status) return fail(err.message, err.status);
      throw err;
    } finally {
      await session.endSession();
    }
  } catch (error) {
    console.error("[admin/orders/payments]", error);
    return fail("خطای داخلی سرور", 500);
  }
}
