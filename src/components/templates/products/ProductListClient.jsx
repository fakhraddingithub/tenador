'use client';

import { matchesSearch } from "@/lib/search";
import { useState, useMemo, useEffect, useRef } from "react";
import ProductList from "./ProductList";
import FilterSidebar, { categoryInSports } from "./FilterSidebar";
import SearchBar from "./SearchBar";
import useFilterScrollAnchor from "@/hooks/useFilterScrollAnchor";
import useDeferredProducts from "@/hooks/useDeferredProducts";
import { getListingPriceToman } from "@/components/features/filters/PriceRangeFilter";
import {
  buildAttributeMeta,
  parseAttrFiltersFromParams,
  writeAttrFiltersToParams,
  productMatchesAttrFilters,
} from "@/lib/attributeFilters";

// فیلترهای چندانتخابی → نامِ پارامترِ URL (هر مقدار یک پارامترِ تکراری: ?brand=a&brand=b)
// conditions: نو/دست‌دوم — فقط لیستی که کالای isUsed دارد («ارسال فوری») گزینه‌اش را نشان می‌دهد
const LIST_PARAMS = { sports: "sport", categories: "category", brands: "brand", series: "serie", conditions: "condition" };
const FILTER_PARAMS = ["q", "minPrice", "maxPrice", ...Object.values(LIST_PARAMS)];

function readFiltersFromParams(sp) {
  const price = (key) => Math.max(0, Math.floor(Number(sp.get(key)) || 0));
  return {
    ...Object.fromEntries(Object.entries(LIST_PARAMS).map(([key, param]) => [key, sp.getAll(param).filter(Boolean)])),
    minPrice: price("minPrice"),
    maxPrice: price("maxPrice"),
  };
}

// syncUrl: جستجو و همه‌ی فیلترها در query نوشته و از آن خوانده می‌شوند تا صفحه با
// فیلترهایش قابلِ اشتراک باشد. فیلترهای ویژگی از قبل همیشه در URL بودند.
export default function ProductListClient({ products: initialProducts, totalResults, rate, initialOffset = 0, filterableAttributes = [], syncUrl = false }) {
  const { products, isLoadingMore, loadedOffset } = useDeferredProducts(
    initialProducts,
    totalResults,
    {},
    initialOffset,
  );
  const [searchTerm, setSearchTerm] = useState("");
  const [filters, setFilters] = useState({
    brands: [],      // حتماً آرایه خالی باشد
    categories: [],  // حتماً آرایه خالی باشد
    sports: [],      // حتماً آرایه خالی باشد
    series: [],      // حتماً آرایه خالی باشد
    conditions: [],  // "new" | "used"
    minPrice: 0,
    maxPrice: 0, // 0 = بدون سقف
  });

  // دسته‌ای که به ورزش‌های انتخاب‌شده تعلق ندارد کنار گذاشته می‌شود (مثلاً «راکتِ پدل»
  // بعد از انتخابِ تنیس)، چه از کلیک بیاید چه از یک لینکِ دست‌کاری‌شده.
  const categoriesById = new Map(products.map((p) => [String(p.category?._id || p.category), p.category]));
  // بدونِ کالای دست‌دوم گزینه‌ی «وضعیت کالا» نمایش داده نمی‌شود، پس ?condition= از لینک
  // نباید بی‌صدا همه‌چیز را پنهان کند
  const hasUsed = products.some((p) => p.isUsed);
  const pruneCategories = (next) => ({
    ...next,
    categories: (next.categories || []).filter((id) => categoryInSports(categoriesById.get(id), next.sports)),
    conditions: hasUsed ? (next.conditions || []).filter((c) => c === "new" || c === "used") : [],
  });

  const writeUrl = (nextFilters, nextTerm) => {
    if (!syncUrl || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    for (const key of [...FILTER_PARAMS, "page"]) params.delete(key); // فیلترِ تازه = صفحه‌ی اول
    if (nextTerm.trim()) params.set("q", nextTerm);
    for (const [key, param] of Object.entries(LIST_PARAMS)) {
      for (const value of nextFilters[key] || []) params.append(param, value);
    }
    if (nextFilters.minPrice > 0) params.set("minPrice", String(nextFilters.minPrice));
    if (nextFilters.maxPrice > 0) params.set("maxPrice", String(nextFilters.maxPrice));
    const qs = params.toString();
    window.history.replaceState(null, "", qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
  };

  const updateFilters = (next) => {
    const pruned = pruneCategories(next);
    setFilters(pruned);
    writeUrl(pruned, searchTerm);
  };
  const updateSearch = (term) => {
    setSearchTerm(term);
    writeUrl(filters, term);
  };

  // خواندنِ فیلترها از لینکِ اشتراکی؛ بعد از mount، چون سرور به window دسترسی ندارد
  useEffect(() => {
    if (!syncUrl) return;
    const sp = new URLSearchParams(window.location.search);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSearchTerm(sp.get("q") || "");
    setFilters(pruneCategories(readFiltersFromParams(sp)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncUrl]);

  // ─────────────────────────────────────────────
  // فیلتر بر اساس ویژگی‌های «قابل فیلتر» (در هر دسته‌بندی) — دکمه‌های انتخابی.
  // متادیتا و گزینه‌ها از روی همان محصولاتِ لودشده ساخته می‌شوند (همان هلپر
  // مشترکِ صفحه‌ی دسته)؛ ویژگیِ «رنگ» خودش گریدِ ۱۶ سواچ می‌شود.
  // ─────────────────────────────────────────────
  const attrMeta = useMemo(
    () => buildAttributeMeta(filterableAttributes, products),
    [filterableAttributes, products],
  );

  // فیلترهای اعمال‌شده — شکلِ مشترک: { [name]: [value, ...] }
  const [attrFilters, setAttrFilters] = useState({});

  // ── مقداردهی اولیه از روی URL (کلاینت‌ساید) تا لینکِ به‌اشتراک‌گذاشته همان
  //    نمای فیلترشده را بازتولید کند. ──
  useEffect(() => {
    if (typeof window === "undefined" || attrMeta.length === 0) return;
    const sp = new URLSearchParams(window.location.search);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAttrFilters(parseAttrFiltersFromParams(sp, attrMeta));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attrMeta.length]);

  // اعمال تغییر فیلتر + همگام‌سازی URL بدون رفرش کامل (داده از قبل در حافظه است).
  const applyAttrFilters = (next) => {
    setAttrFilters(next);
    if (typeof window === "undefined") return;
    const params = writeAttrFiltersToParams(
      new URLSearchParams(window.location.search),
      next,
      attrMeta,
    );
    const qs = params.toString();
    window.history.replaceState(
      null,
      "",
      qs ? `${window.location.pathname}?${qs}` : window.location.pathname,
    );

    // history.replaceState رویدادی منتشر نمی‌کند؛ به هدر اطلاع می‌دهیم تا خطِ
    // «فیلترهای فعال» را دوباره از URL بخواند.
    window.dispatchEvent(new Event("products:filters-change"));
  };

  // منطق فیلترینگ فوق حرفه‌ای
  const filteredProducts = useMemo(() => {
    return products.filter((product) => {
      // سرچ متنی — توکنی: ترتیبِ کلمات و نقطه‌گذاری بی‌اهمیت است
      const matchesQuery = matchesSearch(
        searchTerm,
        product.name,
        product.sku,
        product.brand?.title || product.brand?.name,
        product.serie?.title || product.serie?.name,
        product.tag
      );

      // فیلتر برند
      const matchesBrand = filters.brands.length === 0 ||
                           filters.brands.includes(product.brand?._id?.toString() || product.brand?.toString());

      // فیلتر ورزش
      const matchesSport = filters.sports.length === 0 ||
                           filters.sports.includes(product.sport?._id?.toString() || product.sport?.toString());

      // فیلتر کاتگوری
      const matchesCategory = filters.categories.length === 0 ||
                              filters.categories.includes(product.category?._id?.toString() || product.category?.toString());

      // فیلتر سری
      const matchesSerie = !filters.series || filters.series.length === 0 ||
                           filters.series.includes(product.serie?._id?.toString() || product.serie?.toString());

      // فیلتر قیمت — بر اساس قیمتِ نمایشیِ تومان (نه basePrice که یورو است)؛ maxPrice=0 یعنی بدون سقف
      const priceToman = getListingPriceToman(product);
      const matchesPrice = priceToman >= (filters.minPrice || 0) &&
                           (!filters.maxPrice || priceToman <= filters.maxPrice);

      // فیلتر ویژگی‌ها (همان منطق مشترکِ صفحه‌ی دسته: substring + AND)
      const matchesAttributes = productMatchesAttrFilters(product, attrFilters, attrMeta);

      // فیلتر وضعیت کالا (نو / دست دوم)
      const matchesCondition = !filters.conditions?.length ||
                               filters.conditions.includes(product.isUsed ? "used" : "new");

      return matchesQuery && matchesBrand && matchesSport && matchesCategory && matchesSerie && matchesPrice && matchesAttributes && matchesCondition;
    });
  }, [searchTerm, filters, products, attrFilters, attrMeta]);

  // با تغییرِ فیلتر و کوتاه‌شدنِ لیست، نمای صفحه را به ناحیه‌ی فیلتر لنگر می‌اندازد
  // (جلوگیری از افتادن روی فوتر). signal = خودِ فیلترها؛ بارگذاریِ محصولات بیشتر اسکرول را تغییر نمی‌دهد.
  const anchorRef = useRef(null);
  useFilterScrollAnchor(anchorRef, JSON.stringify([searchTerm, filters, attrFilters]));

  return (
    <div
      ref={anchorRef}
      data-filter-scroll-anchor
      className="max-w-[1440px] mx-auto px-4 py-8 flex flex-col lg:flex-row gap-8"
      dir="rtl"
    >

      {/* Sidebar: فیلترهای پیشرفته */}
      <aside className="w-full lg:w-1/4">
        <FilterSidebar
          initialProducts={products}
          filters={filters}
          setFilters={updateFilters}
          attributeMeta={attrMeta}
          attrFilters={attrFilters}
          setAttrFilters={applyAttrFilters}
        />
      </aside>

      {/* Main Content: سرچ و لیست محصولات */}
      <main className="w-full lg:w-3/4">
        <div className="mb-8 flex flex-col md:flex-row justify-between items-center gap-4 bg-white p-4 rounded-[6px] border border-gray-100 shadow-sm">
          <div className="w-full md:w-1/2">
            <SearchBar value={searchTerm} onChange={updateSearch} />
          </div>
          <div className="text-sm font-bold text-gray-500">
             نمایش <span className="text-[#aa4725]">{filteredProducts.length}</span> محصول
             {isLoadingMore && <span className="mr-1 text-gray-400">(در حال تکمیل فهرست…)</span>}
          </div>
        </div>

        {filteredProducts.length > 0 ? (
          <ProductList
            products={filteredProducts}
              loadedOffset={loadedOffset}
              totalResults={filteredProducts.length === products.length && (isLoadingMore || loadedOffset > 0) ? totalResults : undefined}
            rate={rate}
            onAddToCart={(p) => console.log("Added", p)}
            onToggleWishlist={(p) => console.log("Wishlist", p)}
          />
        ) : (
          <div className="text-center py-20 bg-gray-50 rounded-[6px] border border-dashed border-gray-200">
            <p className="text-gray-400 font-bold">محصولی با این مشخصات پیدا نشد :(</p>
          </div>
        )}
      </main>
    </div>
  );
}
