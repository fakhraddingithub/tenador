import ProductListClient from "@/components/templates/products/ProductListClient";
import SportHero from "@/components/templates/sports/SportHero";
import ActiveFiltersLine from "@/components/templates/products/ActiveFiltersLine";
import { getFilterableAttributes } from "base/services/product.service";
import { getIranStockProducts } from "base/services/iranStock.service";
import { getFirstSport } from "@/lib/sportService";
import { getCachedRate } from "@/lib/Exchangerate";

// هر درخواست رندر می‌شود (داده خودش ۶۰ث کش دارد): پیش‌رندر در بیلد یعنی بیلد به
// دیتابیسِ جداگانه‌ی انبار وابسته باشد، و قطعیِ آن کلِ دیپلوی را می‌شکست.
export const dynamic = "force-dynamic";

const TITLE = "کالاهای در دسترس ارسال فوری";

export const metadata = {
  title: TITLE,
  description: "تجهیزات تنیس و پدلی که همین حالا در انبار ایران موجودند و بلافاصله ارسال می‌شوند؛ با تعداد موجودیِ هر مدل و سایز.",
  alternates: { canonical: "/ready-to-ship" },
};

export default async function ReadyToShipPage() {
  const [products, rate, filterableAttributes, firstSport] = await Promise.all([
    // خطا کش نمی‌شود؛ «ناموجود» نشان دادنِ همه‌چیز دروغ است، پس پیامِ جدا
    getIranStockProducts().catch((error) => {
      console.error("[ready-to-ship] warehouse stock unavailable:", error?.message);
      return null;
    }),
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
          موجودیِ همان مدل در انبار ایران است؛ کالاهایی که برای سفارشی ثبت شده‌اند حساب نشده‌اند.
          کالاهای دست‌دومِ موجود در انبار ایران هم کنارِ مدلِ نوِ خود آمده‌اند و با فیلترِ «وضعیت کالا» جدا می‌شوند.
        </p>

        {/* همه‌ی محصولات یک‌جا می‌آیند (totalResults = طول لیست)، پس لودِ تدریجیِ
            /api/storefront/products — که کلِ کاتالوگ را برمی‌گرداند — هرگز اجرا نمی‌شود. */}
        {products ? (
          <ProductListClient
            products={products}
            totalResults={products.length}
            rate={rate}
            filterableAttributes={filterableAttributes}
            syncUrl
          />
        ) : (
          <div className="text-center py-20 bg-gray-50 rounded-[6px] border border-dashed border-gray-200">
            <p className="text-gray-500 font-bold">دریافتِ موجودیِ انبار در حال حاضر ممکن نیست؛ لطفاً چند دقیقه‌ی دیگر دوباره سر بزنید.</p>
          </div>
        )}
      </div>
    </>
  );
}
