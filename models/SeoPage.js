import mongoose from "mongoose";
import { ArticleBlockSchema } from "base/models/articleSchemas";

/**
 * تنظیماتِ سئوی یک صفحه‌ی عمومی (پنل سئو).
 *
 * کلید از شناسه‌ها ساخته می‌شود، نه از متنِ URL (src/lib/seo/seoKeys.js):
 * تغییرِ نام یا اسلاگ، تنظیمات را یتیم نمی‌کند. path فقط آخرین آدرسِ شناخته‌شده
 * است، برای جست‌وجو و فهرستِ پنل. مقاله و دسته‌ی مقاله اینجا نیستند؛ سئوی
 * خودشان (article.seo) تنها منبع است.
 *
 * هر فیلدِ خالی یعنی «رفتارِ فعلیِ صفحه». سندی که همه‌ی فیلدهایش خالی است حذف
 * می‌شود (services/seo.service.js).
 */
const ImageAltSchema = new mongoose.Schema(
  {
    url: { type: String, trim: true, required: true },
    alt: { type: String, trim: true, maxlength: 300, default: "" },
    decorative: { type: Boolean, default: false },
  },
  { _id: false },
);

const SeoPageSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, trim: true },
    kind: { type: String, required: true, trim: true },
    path: { type: String, trim: true, default: "" },
    title: { type: String, trim: true, maxlength: 70, default: "" },
    description: { type: String, trim: true, maxlength: 320, default: "" },
    h1: { type: String, trim: true, maxlength: 200, default: "" },
    // true = H1 فقط در HTML (sr-only)، تیترِ دیده‌شده از ظاهرِ صفحه برداشته می‌شود. پیش‌فرض: دیده می‌شود.
    h1Hidden: { type: Boolean, default: false },
    focusKeyword: { type: String, trim: true, maxlength: 100, default: "" },
    canonical: { type: String, trim: true, maxlength: 500, default: "" },
    // متنِ معرفیِ صفحه‌های فهرستی (زیرِ لیست محصولات) — همان بلوک‌های مینی‌مقاله.
    introBlocks: { type: [ArticleBlockSchema], default: [] },
    imageAlts: { type: [ImageAltSchema], default: [] },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true, optimisticConcurrency: true },
);

SeoPageSchema.index({ kind: 1, updatedAt: -1 });

export default mongoose.models.SeoPage || mongoose.model("SeoPage", SeoPageSchema);
