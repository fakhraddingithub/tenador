import NotFoundContent from "@/components/ui/NotFoundContent";

export const metadata = {
  title: "صفحه پیدا نشد",
  // جای robots: index,follow ِ layout را می‌گیرد؛ وگرنه کنارِ noindex ِ خودِ Next دو دستورِ متضاد می‌ماند.
  robots: { index: false, follow: true },
};

export default function NotFound() {
  return <NotFoundContent />;
}
