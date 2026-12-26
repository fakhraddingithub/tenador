// app/api/admin/discounts/route.js
import connectToDB from "base/configs/db";
import DiscountRule from "base/models/DiscountRule";
import { prepareDiscountRule } from "base/services/discountSelection.service";
import { revalidateContent } from "@/lib/revalidate";
import { NextResponse } from "next/server";

import requireAdminPermission from "@/lib/requireAdminPermission";

// GET /api/admin/discounts  → لیست قوانین تخفیف
export async function GET(req) {
  const { denied } = await requireAdminPermission("discounts.view");
  if (denied) return denied;

  await connectToDB();
  const { searchParams } = new URL(req.url);
  const page = parseInt(searchParams.get("page") || "1");
  const limit = parseInt(searchParams.get("limit") || "20");
  const type = searchParams.get("type");
  const active = searchParams.get("active");

  const filter = {};
  if (type) filter.type = type;
  if (active !== null && active !== "") filter.active = active === "true";

  const [rules, total] = await Promise.all([
    DiscountRule.find(filter)
      .sort({ priority: 1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    DiscountRule.countDocuments(filter),
  ]);

  return NextResponse.json({ rules, total, page, pages: Math.ceil(total / limit) });
}

// POST /api/admin/discounts  → ساخت قانون جدید
export async function POST(req) {
  const { denied } = await requireAdminPermission("discounts.create");
  if (denied) return denied;

  await connectToDB();
  const body = (await req.json().catch(() => null)) || {};

  const { data, fieldErrors } = await prepareDiscountRule(body);
  if (Object.keys(fieldErrors).length) {
    return NextResponse.json({ error: Object.values(fieldErrors)[0], fieldErrors }, { status: 400 });
  }

  const { productSelection, ...fields } = data;
  const rule = await DiscountRule.create({ ...fields, ...(productSelection && { productSelection }) });
  revalidateContent(["products", "events"]);
  return NextResponse.json(rule, { status: 201 });
}
