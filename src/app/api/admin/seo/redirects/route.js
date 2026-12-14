import { NextResponse } from "next/server";
import connectToDB from "base/configs/db";
import SeoRedirect from "base/models/SeoRedirect";
import requireAdminPermission from "@/lib/requireAdminPermission";
import { validateRedirect } from "@/lib/seo/redirects";
import { afterRedirectChange, duplicateSource, redirectJson } from "@/lib/seo/redirectApi";

export async function GET() {
  const { denied } = await requireAdminPermission("seo.technical", { audit: false });
  if (denied) return denied;
  try {
    await connectToDB();
    const rows = await SeoRedirect.find({}).sort({ updatedAt: -1 }).lean();
    return NextResponse.json({ redirects: rows.map(redirectJson) });
  } catch (err) {
    console.error("seo redirects GET error:", err);
    return NextResponse.json({ error: "خطای سرور" }, { status: 500 });
  }
}

export async function POST(req) {
  const { actor, denied } = await requireAdminPermission("seo.technical");
  if (denied) return denied;
  try {
    const body = await req.json().catch(() => null);
    await connectToDB();
    const existing = await SeoRedirect.find({}).select("source destination active").lean();
    const { redirect, errors } = validateRedirect({ ...body, _id: undefined }, existing);
    if (Object.keys(errors).length) return NextResponse.json({ error: Object.values(errors)[0], errors }, { status: 400 });
    const doc = await SeoRedirect.create({ ...redirect, updatedBy: actor?._id || null });
    afterRedirectChange();
    return NextResponse.json({ redirect: redirectJson(doc) }, { status: 201 });
  } catch (err) {
    const dup = duplicateSource(err);
    if (dup) return dup;
    console.error("seo redirects POST error:", err);
    return NextResponse.json({ error: "خطای سرور" }, { status: 500 });
  }
}
