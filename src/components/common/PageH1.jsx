/**
 * H1 ِ صفحه، با گزینه‌ی «فقط در کد» ِ پنل سئو (seoH1Hidden).
 *
 * hidden: H1 در HTML می‌ماند (sr-only، برای موتورِ جست‌وجو و صفحه‌خوان) ولی تیتر و
 * تزئینِ همراهش (after، مثلاً خطِ زیرِ تیتر) از ظاهرِ صفحه برداشته می‌شوند.
 * بدونِ hidden خروجی دقیقاً همان <h1 className style> + after است.
 */
export default function PageH1({ hidden = false, className, style, after = null, children }) {
  if (hidden) return <h1 className="sr-only">{children}</h1>;
  return (
    <>
      <h1 className={className} style={style}>
        {children}
      </h1>
      {after}
    </>
  );
}
