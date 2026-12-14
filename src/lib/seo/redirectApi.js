// مشترکِ روت‌های /api/admin/seo/redirects (فایلِ روت جز هندلر چیزی export نمی‌کند).
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { clearRedirectMapCache } from "@/lib/seo/redirectMap";

export const redirectJson = (doc) => ({
  _id: String(doc._id), source: doc.source, destination: doc.destination, type: doc.type,
  active: doc.active !== false, note: doc.note || "", updatedAt: doc.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
});

export const duplicateSource = (err) => err?.code === 11000
  ? NextResponse.json({ error: "برای این مبدأ قبلاً ریدایرکت ثبت شده است.", errors: { source: "برای این مبدأ قبلاً ریدایرکت ثبت شده است." } }, { status: 400 })
  : null;

/** ریدایرکت‌ها در middleware هر ۶۰ ثانیه از نو خوانده می‌شوند؛ این نمونه همین حالا. */
export function afterRedirectChange() {
  clearRedirectMapCache();
  revalidatePath("/sitemap.xml");
}
