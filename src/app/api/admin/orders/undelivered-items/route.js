/** GET → اقلام تحویل‌نشده‌ی همه‌ی سفارش‌ها */
import "base/models/registerModels";
import { NextResponse } from "next/server";
import connectToDB from "base/configs/db";
import requireAdminPermission from "@/lib/requireAdminPermission";
import { undeliveredItems } from "base/services/undeliveredItems";

export async function GET() {
  const { denied } = await requireAdminPermission(["orders.view", "orderTracking.view"]);
  if (denied) return denied;

  try {
    await connectToDB();
    const rows = await undeliveredItems();
    if (!rows) return NextResponse.json({ message: "وضعیت رهگیری در دسترس نیست" }, { status: 503 });
    return NextResponse.json({ rows });
  } catch (error) {
    console.error("[admin/orders/undelivered-items GET]", error);
    return NextResponse.json({ message: "خطای داخلی سرور" }, { status: 500 });
  }
}
