/**
 * src/app/api/admin/orders/tracking-items/lookup/route.js
 *
 * GET ?code=XXX
 *
 * جستجوی یک بارکد یا tracking ID در دیتابیس انبارداری
 * استفاده می‌شود هنگام اسکن بارکد در صفحه سفارش ادمین
 */

import { NextResponse } from "next/server";
import {
  connectWarehouseDB,
  getItemTrackingModel,
  getWarehouseModel,
} from "@/lib/warehouseDb";
import requireAdminPermission from "@/lib/requireAdminPermission";
import { reservationSetName } from "@/lib/trackingReservation";

export async function GET(req) {
  const { denied } = await requireAdminPermission("orderTracking.view");
  if (denied) return denied;

  try {
    const { searchParams } = new URL(req.url);
    const code = searchParams.get("code")?.trim();

    if (!code)
      return NextResponse.json(
        { message: ".کد الزامی است", found: false },
        { status: 400 }
      );

    const warehouseConn = await connectWarehouseDB();
    const ItemTracking = getItemTrackingModel(warehouseConn);
    const Warehouse = getWarehouseModel(warehouseConn);

    const item = await ItemTracking.findOne({
      $or: [{ barcode: code }, { trackingId: code }],
    })
      .populate({ path: "currentWarehouse", model: Warehouse })
      .lean();

    if (!item)
      return NextResponse.json({ found: false }, { status: 200 });

    return NextResponse.json(
      {
        found: true,
        item: {
          _id: item._id,
          trackingId: item.trackingId,
          barcode: item.barcode,
          status: item.status,
          procurementStatus: item.procurementStatus,
          productRef: item.productRef,
          variantRef: item.variantRef,
          tenadorOrderId: item.tenadorOrderId,
          currentWarehouse: item.currentWarehouse,
          // رزرو در سیستم انبار: کد قابل اختصاص به سفارش نیست
          reserved: item.reservationSet != null,
          reservationSetName: await reservationSetName(warehouseConn, item.reservationSet),
        },
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("[admin/orders/tracking-items/lookup GET]", error);
    return NextResponse.json({ message: "خطای داخلی سرور" }, { status: 500 });
  }
}
