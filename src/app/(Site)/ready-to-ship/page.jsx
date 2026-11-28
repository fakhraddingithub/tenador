import ProductListClient from "@/components/templates/products/ProductListClient";
import SportHero from "@/components/templates/sports/SportHero";
import ActiveFiltersLine from "@/components/templates/products/ActiveFiltersLine";
import { getFilterableAttributes } from "base/services/product.service";
import { getIranStockProducts } from "base/services/iranStock.service";
import { getFirstSport } from "@/lib/sportService";
import { getCachedRate } from "@/lib/Exchangerate";

// موجودیِ انبار بیرون از این اپ عوض می‌شود؛ همان TTLِ داده (۶۰ث) سقفِ کهنگی است
export const revalidate = 60;

const TITLE = "کالاهای در دسترس ارسال فوری";

export const metadata = {
  title: TITLE,
  description: "تجهیزات تنیس و پدلی که همین حالا در انبار ایران موجودند و بلافاصله ارسال می‌شوند؛ با تعداد موجودیِ هر مدل و سایز.",
  alternates: { canonical: "/ready-to-ship" },
};

export default async function ReadyToShipPage() {
  const [products, rate, filterableAttributes, firstSport] = await Promise.all([
    getIranStockProducts(),
    getCachedRate(),
    getFilterableAttributes(),
    getFirstSport(),
  ]);

  return (
    <>
      <SportHero
        image={firstSport?.image}
        title={TITLE}
        headerExtra={<ActiveFiltersLine filterableAttributes={filterableAttributes} />}
      />

      <div className="max-w-7xl mx-auto px-4 py-8">
        <h1 className="text-xl font-bold mb-2 text-[#1a1a1a]">{TITLE}</h1>
        <p className="text-sm text-gray-500 mb-6">
          این کالاها در انبار ایران موجودند و بدونِ انتظارِ واردات ارسال می‌شوند. تعدادِ روی هر کارت
          موجودیِ آزادِ همان مدل است؛ کالاهای رزروشده برای سفارش‌های دیگر حساب نشده‌اند.
        </p>

        {/* همه‌ی محصولات یک‌جا می‌آیند (totalResults = طول لیست)، پس لودِ تدریجیِ
            /api/storefront/products — که کلِ کاتالوگ را برمی‌گرداند — هرگز اجرا نمی‌شود. */}
        <ProductListClient
          products={products}
          totalResults={products.length}
          rate={rate}
          filterableAttributes={filterableAttributes}
        />
      </div>
    </>
  );
}
