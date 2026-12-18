import { unstable_cache } from "next/cache";
import connectToDB from "base/configs/db";
import HomeCustomSection from "base/models/HomeCustomSection";
import { HOME_CUSTOM_SECTIONS_CACHE_TAG } from "@/lib/homeCustomSections";

/**
 * سکشن‌های کاستومِ فعالِ صفحه اصلی، به ترتیبِ نمایش. موجودیت‌های داخلِ بلوک‌ها
 * (محصول، برند، نظر…) جدا و با getCachedBlockEntities خوانده می‌شوند، با تگ‌های
 * خودشان؛ این کش فقط خودِ بلوک‌هاست و با ذخیره در پنل باطل می‌شود.
 */
export const getHomeCustomSections = unstable_cache(
  async () => {
    await connectToDB();
    const sections = await HomeCustomSection.find({ enabled: true, "blocks.0": { $exists: true } })
      .select("position order blocks")
      .sort({ order: 1, createdAt: 1 })
      .lean();
    return JSON.parse(JSON.stringify(sections));
  },
  ["home-custom-sections-v1"],
  { revalidate: 3600, tags: [HOME_CUSTOM_SECTIONS_CACHE_TAG] },
);
