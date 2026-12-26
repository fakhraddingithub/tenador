import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import connectToDB from "base/configs/db";
import { syncDiscountSelections } from "base/services/discountSelection.service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/cron/discount-selections
 * Called by Vercel Cron only (Authorization: Bearer CRON_SECRET), at midnight in Tehran. Product
 * edits already refresh the discount selections; this covers the rules whose result changes on
 * its own («محصولات جدید» by date, «پرفروش‌ها» by score).
 */
export async function GET(req) {
  const auth = req.headers.get("authorization");
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  await connectToDB();
  const changed = await syncDiscountSelections();
  if (changed) for (const tag of ["products", "events"]) revalidateTag(tag);
  return NextResponse.json({ ok: true, changed });
}
