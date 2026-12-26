// src/app/api/admin/discounts/[id]/route.js
import mongoose from "mongoose";
import connectToDB from "base/configs/db";
import DiscountRule from "base/models/DiscountRule";
import { prepareDiscountRule } from "base/services/discountSelection.service";
import { revalidateContent } from "@/lib/revalidate";
import { NextResponse } from "next/server";

import requireAdminPermission from "@/lib/requireAdminPermission";

// GET /api/admin/discounts/[id]
export async function GET(req, { params }) {
  const { denied } = await requireAdminPermission("discounts.view");
  if (denied) return denied;

  await connectToDB();
  const { id } = await params;
  const rule = mongoose.isValidObjectId(id) ? await DiscountRule.findById(id).lean() : null;
  if (!rule) return NextResponse.json({ error: "پیدا نشد" }, { status: 404 });
  return NextResponse.json(rule);
}

// PATCH /api/admin/discounts/[id]
export async function PATCH(req, { params }) {
  const { denied } = await requireAdminPermission("discounts.edit");
  if (denied) return denied;

  await connectToDB();
  const { id } = await params;
  const body = (await req.json().catch(() => null)) || {};

  const current = mongoose.isValidObjectId(id) ? await DiscountRule.findById(id).lean() : null;
  if (!current) return NextResponse.json({ error: "پیدا نشد" }, { status: 404 });

  const { data, fieldErrors } = await prepareDiscountRule(body, current);
  if (Object.keys(fieldErrors).length) {
    return NextResponse.json({ error: Object.values(fieldErrors)[0], fieldErrors }, { status: 400 });
  }

  const { productSelection, ...fields } = data;
  const rule = await DiscountRule.findByIdAndUpdate(
    id,
    {
      $set: { ...fields, ...(productSelection && { productSelection }) },
      ...(productSelection === null && { $unset: { productSelection: 1 } }),
    },
    { new: true, runValidators: true }
  );
  if (!rule) return NextResponse.json({ error: "پیدا نشد" }, { status: 404 });
  revalidateContent(["products", "events"]);
  return NextResponse.json(rule);
}

// DELETE /api/admin/discounts/[id]
export async function DELETE(req, { params }) {
  const { denied } = await requireAdminPermission("discounts.delete");
  if (denied) return denied;

  await connectToDB();
  const { id } = await params;
  const rule = mongoose.isValidObjectId(id) ? await DiscountRule.findByIdAndDelete(id) : null;
  if (!rule) return NextResponse.json({ error: "پیدا نشد" }, { status: 404 });
  revalidateContent(["products", "events"]);
  return NextResponse.json({ success: true });
}
