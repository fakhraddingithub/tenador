import { NextResponse } from "next/server";
import { isValidObjectId } from "mongoose";
import connectToDB from "base/configs/db";
import HomeCustomSection from "base/models/HomeCustomSection";
import requireAdminPermission from "@/lib/requireAdminPermission";
import { apiError, handleApiError } from "@/lib/apiError";
import { sanitizeArticleBlocks } from "@/lib/articleValidation";
import { sanitizeHomeCustomSectionMeta } from "@/lib/homeCustomSections";
import { revalidateHomeCustomSections } from "@/lib/homeCustomSectionsRevalidate";

async function findSection(params) {
  const { id } = await params;
  if (!isValidObjectId(id)) return null;
  await connectToDB();
  return HomeCustomSection.findById(id);
}

/** یک سکشن با بلوک‌هایش — همان قراردادِ BlockDocumentEditor (`blocks`). */
export async function GET(req, { params }) {
  const { denied } = await requireAdminPermission("homeCustomSections.view");
  if (denied) return denied;
  try {
    const section = await findSection(params);
    if (!section) return apiError("سکشن پیدا نشد", 404);
    const { blocks, ...rest } = section.toObject();
    return NextResponse.json({ section: rest, blocks: blocks || [] });
  } catch (error) {
    return handleApiError(error, "خطا در دریافت سکشن کاستوم");
  }
}

/**
 * `undefined ≠ []`: هر کلیدی که نیامده دست نمی‌خورد. ویرایشگرِ بلوک فقط `blocks`
 * می‌فرستد و فهرستِ پنل فقط نام/جایگاه/وضعیت، پس هیچ‌کدام دیگری را پاک نمی‌کند.
 */
export async function PUT(req, { params }) {
  const { denied } = await requireAdminPermission("homeCustomSections.edit");
  if (denied) return denied;
  try {
    const section = await findSection(params);
    if (!section) return apiError("سکشن پیدا نشد", 404);
    const body = await req.json().catch(() => ({}));

    const { meta, error } = sanitizeHomeCustomSectionMeta({ name: body?.name, position: body?.position, enabled: body?.enabled });
    if (error) return apiError(error, 400);

    if (body?.blocks !== undefined) {
      const errors = {};
      const blocks = sanitizeArticleBlocks(body.blocks, errors).filter((block) => block.type !== "header");
      if (Object.keys(errors).length > 0) return apiError("محتوای سکشن معتبر نیست", 400, { fieldErrors: errors });
      section.blocks = blocks;
    }
    // جایگاهِ تازه = انتهای همان جایگاه.
    if (meta.position && meta.position !== section.position) {
      meta.order = await HomeCustomSection.countDocuments({ position: meta.position });
    }
    Object.assign(section, meta);
    if (section.isModified()) await section.save();

    revalidateHomeCustomSections();
    const { blocks, ...rest } = section.toObject();
    return NextResponse.json({ message: "سکشن ذخیره شد", section: rest, blocks });
  } catch (error) {
    return handleApiError(error, "خطا در ذخیره سکشن کاستوم");
  }
}

export async function DELETE(req, { params }) {
  const { denied } = await requireAdminPermission("homeCustomSections.edit");
  if (denied) return denied;
  try {
    const section = await findSection(params);
    if (!section) return apiError("سکشن پیدا نشد", 404);
    await section.deleteOne();
    revalidateHomeCustomSections();
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error, "خطا در حذف سکشن کاستوم");
  }
}
