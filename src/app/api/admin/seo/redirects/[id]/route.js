import { NextResponse } from "next/server";
import mongoose from "mongoose";
import connectToDB from "base/configs/db";
import SeoRedirect from "base/models/SeoRedirect";
import requireAdminPermission from "@/lib/requireAdminPermission";
import { validateRedirect } from "@/lib/seo/redirects";
import { afterRedirectChange, duplicateSource, redirectJson } from "@/lib/seo/redirectApi";

const EDITABLE = ["source", "destination", "type", "active", "note"];

// PATCH: فقط کلیدهای آمده عوض می‌شوند (مثلاً فقط active برای روشن/خاموش).
export async function PATCH(req, { params }) {
  const { actor, denied } = await requireAdminPermission("seo.technical");
  if (denied) return denied;
  try {
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return NextResponse.json({ error: "شناسه نامعتبر است" }, { status: 400 });
    const body = (await req.json().catch(() => null)) || {};
    await connectToDB();
    const doc = await SeoRedirect.findById(id);
    if (!doc) return NextResponse.json({ error: "ریدایرکت پیدا نشد" }, { status: 404 });
    const merged = { _id: id };
    for (const key of EDITABLE) merged[key] = body[key] !== undefined ? body[key] : doc[key];
    const existing = await SeoRedirect.find({}).select("source destination active").lean();
    const { redirect, errors } = validateRedirect(merged, existing);
    if (Object.keys(errors).length) return NextResponse.json({ error: Object.values(errors)[0], errors }, { status: 400 });
    doc.set({ ...redirect, updatedBy: actor?._id || null });
    await doc.save();
    afterRedirectChange();
    return NextResponse.json({ redirect: redirectJson(doc) });
  } catch (err) {
    const dup = duplicateSource(err);
    if (dup) return dup;
    console.error("seo redirect PATCH error:", err);
    return NextResponse.json({ error: "خطای سرور" }, { status: 500 });
  }
}

export async function DELETE(req, { params }) {
  const { denied } = await requireAdminPermission("seo.technical");
  if (denied) return denied;
  try {
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return NextResponse.json({ error: "شناسه نامعتبر است" }, { status: 400 });
    await connectToDB();
    const removed = await SeoRedirect.findByIdAndDelete(id);
    if (!removed) return NextResponse.json({ error: "ریدایرکت پیدا نشد" }, { status: 404 });
    afterRedirectChange();
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("seo redirect DELETE error:", err);
    return NextResponse.json({ error: "خطای سرور" }, { status: 500 });
  }
}
