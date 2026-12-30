import { NextResponse } from "next/server";
import connectToDB from "base/configs/db";
import SiteSetting from "base/models/SiteSetting";
import { readDiscountsPage } from "base/services/discountsPage.service";
import { apiError, handleApiError } from "@/lib/apiError";
import { sanitizeArticleBlocks } from "@/lib/articleValidation";
import { DISCOUNTS_PAGE_CACHE_TAG, DISCOUNTS_PAGE_SETTING_KEY, validateDiscountsHeader } from "@/lib/discountsPage";
import requireAdminPermission from "@/lib/requireAdminPermission";
import { revalidateContent } from "@/lib/revalidate";

export async function GET() {
  const { denied } = await requireAdminPermission("discountsPage.view");
  if (denied) return denied;
  try {
    return NextResponse.json(await readDiscountsPage());
  } catch (error) {
    return handleApiError(error, "خطا در دریافت تنظیمات صفحه تخفیف‌ها");
  }
}

/** فقط کلیدهای فرستاده‌شده نوشته می‌شوند (title، image، blocks، blocksBottom). */
export async function PUT(req) {
  const { denied } = await requireAdminPermission("discountsPage.edit");
  if (denied) return denied;
  try {
    const body = await req.json().catch(() => null);
    const { values, errors } = validateDiscountsHeader(body);
    for (const key of ["blocks", "blocksBottom"]) {
      if (body?.[key] === undefined) continue;
      values[key] = sanitizeArticleBlocks(body[key], errors).filter((block) => block.type !== "header");
    }
    if (Object.keys(errors).length) return apiError(errors.title || errors.image || "محتوای مینی‌مقاله معتبر نیست", 400, { fieldErrors: errors });

    const keys = Object.keys(values);
    if (keys.length) {
      await connectToDB();
      // $set ِ کلیدبه‌کلید تا ذخیره‌ی هم‌زمانِ هدر و مینی‌مقاله روی هم ننویسند.
      await SiteSetting.findOneAndUpdate(
        { key: DISCOUNTS_PAGE_SETTING_KEY },
        { $set: Object.fromEntries(keys.map((key) => [`value.${key}`, values[key]])) },
        { upsert: true, new: true },
      );
      revalidateContent([DISCOUNTS_PAGE_CACHE_TAG]);
    }
    return NextResponse.json({ message: "ذخیره شد", ...(await readDiscountsPage()) });
  } catch (error) {
    return handleApiError(error, "خطا در ذخیره تنظیمات صفحه تخفیف‌ها");
  }
}
