import { revalidatePath } from "next/cache";
import { revalidateContent } from "@/lib/revalidate";
import { HOME_CUSTOM_SECTIONS_CACHE_TAG } from "@/lib/homeCustomSections";

/** بعد از هر تغییرِ سکشن کاستوم: کشِ داده و صفحه‌ی ISRِ اصلی. */
export function revalidateHomeCustomSections() {
  revalidateContent([HOME_CUSTOM_SECTIONS_CACHE_TAG]);
  try {
    revalidatePath("/");
  } catch {
    // بیرون از درخواستِ Next (تست‌ها) در دسترس نیست.
  }
}
