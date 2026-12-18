/**
 * models/HomeCustomSection.js
 *
 * «سکشن کاستوم» صفحه اصلی — محتوای بلوکی (همان بلوک‌های مقاله) در جایگاهی که
 * ادمین بینِ بخش‌های ثابتِ صفحه اصلی انتخاب می‌کند. جایگاه‌ها و قواعد در
 * src/lib/homeCustomSections.js است.
 */
import mongoose from "mongoose";
import { ArticleBlockSchema } from "base/models/articleSchemas";
import { HOME_CUSTOM_SECTION_SLOT_KEYS, DEFAULT_HOME_CUSTOM_SECTION_SLOT, HOME_CUSTOM_SECTION_NAME_MAX } from "@/lib/homeCustomSections";

const HomeCustomSectionSchema = new mongoose.Schema(
  {
    // فقط برچسبِ پنل؛ روی سایت چاپ نمی‌شود (عنوانِ دیدنی خودش یک بلوک است).
    name: { type: String, required: true, trim: true, maxlength: HOME_CUSTOM_SECTION_NAME_MAX },
    position: { type: String, enum: HOME_CUSTOM_SECTION_SLOT_KEYS, default: DEFAULT_HOME_CUSTOM_SECTION_SLOT, index: true },
    // ترتیب بینِ سکشن‌هایی که یک جایگاه دارند.
    order: { type: Number, default: 0 },
    enabled: { type: Boolean, default: true },
    blocks: { type: [ArticleBlockSchema], default: [] },
  },
  { timestamps: true, minimize: false },
);

export default mongoose.models.HomeCustomSection || mongoose.model("HomeCustomSection", HomeCustomSectionSchema);
