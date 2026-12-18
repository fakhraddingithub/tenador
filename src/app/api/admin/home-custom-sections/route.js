import { NextResponse } from "next/server";
import connectToDB from "base/configs/db";
import HomeCustomSection from "base/models/HomeCustomSection";
import requireAdminPermission from "@/lib/requireAdminPermission";
import { apiError, handleApiError } from "@/lib/apiError";
import { DEFAULT_HOME_CUSTOM_SECTION_SLOT, sanitizeHomeCustomSectionMeta } from "@/lib/homeCustomSections";
import { revalidateHomeCustomSections } from "@/lib/homeCustomSectionsRevalidate";

const summary = (section) => ({
  _id: section._id,
  name: section.name,
  position: section.position,
  order: section.order,
  enabled: section.enabled,
  blockCount: (section.blocks || []).length,
  updatedAt: section.updatedAt,
});

/** فهرستِ سکشن‌ها، بدونِ خودِ بلوک‌ها (فقط شمارشِ آن‌ها). */
export async function GET() {
  const { denied } = await requireAdminPermission("homeCustomSections.view");
  if (denied) return denied;
  try {
    await connectToDB();
    const sections = await HomeCustomSection.find({}).sort({ order: 1, createdAt: 1 }).lean();
    return NextResponse.json({ sections: sections.map(summary) });
  } catch (error) {
    return handleApiError(error, "خطا در دریافت سکشن‌های کاستوم");
  }
}

/** سکشنِ تازه، خالی و در انتهای جایگاهش. بلوک‌ها در صفحه‌ی خودش نوشته می‌شوند. */
export async function POST(req) {
  const { denied } = await requireAdminPermission("homeCustomSections.edit");
  if (denied) return denied;
  try {
    const body = await req.json().catch(() => ({}));
    const { meta, error } = sanitizeHomeCustomSectionMeta(
      { name: body?.name, position: body?.position ?? DEFAULT_HOME_CUSTOM_SECTION_SLOT },
      { requireName: true },
    );
    if (error) return apiError(error, 400);
    await connectToDB();
    const order = await HomeCustomSection.countDocuments({ position: meta.position });
    const section = await HomeCustomSection.create({ ...meta, order, enabled: false, blocks: [] });
    return NextResponse.json({ section: summary(section.toObject()) }, { status: 201 });
  } catch (error) {
    return handleApiError(error, "خطا در ساخت سکشن کاستوم");
  }
}

/** ترتیبِ سکشن‌های یک جایگاه: `{ ids: [...] }` → order = اندیس. */
export async function PATCH(req) {
  const { denied } = await requireAdminPermission("homeCustomSections.edit");
  if (denied) return denied;
  try {
    const body = await req.json().catch(() => ({}));
    const ids = Array.isArray(body?.ids) ? body.ids.map(String) : null;
    if (!ids?.length || new Set(ids).size !== ids.length) return apiError("ترتیب ارسال‌شده معتبر نیست", 400);
    await connectToDB();
    const sections = await HomeCustomSection.find({ _id: { $in: ids } });
    if (sections.length !== ids.length) return apiError("برخی سکشن‌ها پیدا نشدند", 404);
    for (const section of sections) {
      section.order = ids.indexOf(String(section._id));
      if (section.isModified("order")) await section.save();
    }
    revalidateHomeCustomSections();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error, "خطا در ذخیره ترتیب سکشن‌ها");
  }
}
