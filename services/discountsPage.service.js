import { unstable_cache } from "next/cache";
import connectToDB from "base/configs/db";
import SiteSetting from "base/models/SiteSetting";
import { DISCOUNTS_PAGE_CACHE_TAG, DISCOUNTS_PAGE_SETTING_KEY, normalizeDiscountsPage } from "@/lib/discountsPage";

/** تنظیماتِ زنده، برای پنل و پیش‌نمایش. */
export async function readDiscountsPage() {
  await connectToDB();
  const setting = await SiteSetting.findOne({ key: DISCOUNTS_PAGE_SETTING_KEY }).lean();
  return JSON.parse(JSON.stringify(normalizeDiscountsPage(setting?.value)));
}

export const getDiscountsPage = unstable_cache(readDiscountsPage, ["discounts-page"], {
  revalidate: 3600,
  tags: [DISCOUNTS_PAGE_CACHE_TAG],
});
