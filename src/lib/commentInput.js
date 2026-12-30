// قواعدِ ورودیِ نظر — مشترک بینِ ثبتِ نظر (/api/comments) و ویرایشِ ادمین.
// فایلِ خالص است؛ مودالِ ویرایش هم سقف‌ها را از همین‌جا می‌خواند.

export const COMMENT_MIN_TEXT = 3;
export const COMMENT_MAX_TEXT = 1000;
export const COMMENT_MAX_IMAGES = 4;

/** فقط تصویرِ https روی میزبانِ ImageKitِ خودمان؛ نظر هرگز تصویرِ سایتِ دیگری را نشان نمی‌دهد. */
export function isTrustedImageUrl(value) {
  if (typeof value !== "string" || value.length > 2048) return false;

  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return false;

    const configuredEndpoints = [
      process.env.IMAGEKIT_URL_ENDPOINT,
      process.env.NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT,
    ].filter(Boolean);

    return configuredEndpoints.some((endpoint) => {
      try {
        return url.hostname === new URL(endpoint).hostname;
      } catch {
        return false;
      }
    });
  } catch {
    return false;
  }
}

/** متنِ خطا، یا null اگر متنِ trimشده معتبر است. */
export function commentTextError(trimmed) {
  if (trimmed.length < COMMENT_MIN_TEXT) return "متن نظر بسیار کوتاه است";
  if (trimmed.length > COMMENT_MAX_TEXT) return "متن نظر بیش از حد طولانی است";
  return null;
}
