import mongoose from "mongoose";

/**
 * ریدایرکت‌های پنل سئو. source مسیرِ نرمال‌شده (دیکدشده، بدونِ query و اسلشِ آخر)
 * است و در middleware با همان normalizeSeoPath ِ درخواست مقایسه می‌شود.
 * اعتبارسنجی (تکراری، خودش، حلقه، زنجیره، مسیرهای محافظت‌شده) در
 * src/lib/seo/redirects.js است؛ ایندکسِ یکتا جلوی رقابتِ دو ذخیره‌ی هم‌زمان را می‌گیرد.
 */
const SeoRedirectSchema = new mongoose.Schema(
  {
    source: { type: String, required: true, unique: true, trim: true, maxlength: 500 },
    destination: { type: String, required: true, trim: true, maxlength: 1000 },
    type: { type: Number, enum: [301, 302], default: 301 },
    active: { type: Boolean, default: true },
    note: { type: String, trim: true, maxlength: 300, default: "" },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true, optimisticConcurrency: true },
);

export default mongoose.models.SeoRedirect || mongoose.model("SeoRedirect", SeoRedirectSchema);
