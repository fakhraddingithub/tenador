import ProductSlider from "@/components/features/bestSellers/ProductSliderContent";
import { productSliderStyles } from "./productSliderStyles";
import { getSimilarProducts } from "base/services/relatedProducts.service";
import { getAvailableUsedListings } from "base/services/usedListings.service";

/**
 * فقط در صفحه‌ی محصولِ «ناموجود»، بالای تب‌ها: سه محصولِ مشابهِ اسلایدرِ «محصولات مرتبط»
 * و پس از آن‌ها آگهی‌های دست‌دومِ موجودِ همین محصول.
 */
export default async function SimilarSuggestions({ productId, rate }) {
  let products, usedProducts;
  try {
    [products, usedProducts] = await Promise.all([
      getSimilarProducts(productId, rate),
      getAvailableUsedListings(productId, rate),
    ]);
  } catch (error) {
    // پیشنهاد اختیاری است و خطایش نباید صفحه‌ی محصول را از کار بیندازد.
    console.error("Similar suggestions failed:", error);
    return null;
  }

  if (!products.length && !usedProducts.length) return null;

  // فاصله‌ی پایین را خودِ بخشِ تب‌ها دارد
  return (
    <div className="mt-10 sm:mt-12 md:mt-16 [&>section]:bg-transparent [&>section]:pb-0">
      <style>{productSliderStyles}</style>
      <ProductSlider
        deferActivation
        isolated
        removeTopPadding
        headingAs="span"
        title="پیشنهادهای مشابه"
        highlight="پیشنهادهای"
        subtitle={usedProducts.length ? "محصولات مشابه و نمونه‌های دست دوم همین محصول در جمعه بازار" : "محصولات مشابه این کالا که می‌توانید جایگزین کنید"}
        products={products}
        usedProducts={usedProducts}
        ctaLabel=""
        rate={rate}
      />
    </div>
  );
}
