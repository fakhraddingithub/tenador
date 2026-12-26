/**
 * GET → سفارشِ قبلی و بعدیِ یک سفارش: { previous, next } هر کدام { _id, trackingCode } یا null
 *
 * query: `from=user` (سفارش‌های همان مشتری) یا همان search / paymentStatus /
 * fulfillmentStatus / paymentMethod که لیستِ سفارشات با آن فیلتر شده بود.
 */
import "base/models/registerModels";
import { NextResponse } from "next/server";
import mongoose from "mongoose";
import connectToDB from "base/configs/db";
import Order from "base/models/Order";
import requireAdminPermission from "@/lib/requireAdminPermission";
import { findOrderNeighbors } from "base/services/adminOrderList";

export async function GET(req, { params }) {
  const { denied } = await requireAdminPermission("orders.view");
  if (denied) return denied;

  try {
    const { orderId } = await params;
    if (!mongoose.isValidObjectId(orderId)) {
      return NextResponse.json({ message: "شناسه سفارش نامعتبر است" }, { status: 400 });
    }
    await connectToDB();
    const order = await Order.findById(orderId).select("user createdAt").lean();
    if (!order) return NextResponse.json({ message: "سفارش یافت نشد" }, { status: 404 });

    return NextResponse.json(await findOrderNeighbors(order, new URL(req.url).searchParams));
  } catch (error) {
    console.error("[admin/orders/[orderId]/neighbors GET]", error);
    return NextResponse.json({ message: "خطای داخلی سرور" }, { status: 500 });
  }
}
