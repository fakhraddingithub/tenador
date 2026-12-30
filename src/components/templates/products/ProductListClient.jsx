'use client';

import { matchesSearch } from "@/lib/search";
import { useState, useMemo, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import ProductList from "./ProductList";
import FilterSidebar, { categoryInSports } from "./FilterSidebar";
import SearchBar from "./SearchBar";
import useFilterScrollAnchor from "@/hooks/useFilterScrollAnchor";
import useDeferredProducts from "@/hooks/useDeferredProducts";
import { outOfStockLast } from "@/lib/outOfStock";
import { getListingPriceToman } from "@/components/features/filters/PriceRangeFilter";
import {
  buildAttributeMeta,
  parseAttrFiltersFromParams,
  writeAttrFiltersToParams,
  productMatchesAttrFilters,
} from "@/lib/attributeFilters";
import { DISCOUNT_SORTS, readListingFilters, sortByDiscount, writeListingFilters } from "@/lib/listingUrlFilters";
import {
  TARGET_AUDIENCE,
  getEffectiveTargetAudienceFilters,
  targetAudienceListMatches,
} from "base/utils/targetAudience";

const NO_PRODUCTS = [];
const ALL_LISTING = {};
const DISCOUNTED_LISTING = { discounted: "1" };
const KIDS = { targetAudience: TARGET_AUDIENCE.KIDS };
const URL_WRITE_DELAY = 150;

// جستجو و همه‌ی فیلترها در query نوشته و از آن خوانده می‌شوند تا لینکِ صفحه با
// فیلترهایش قابلِ اشتراک باشد.
//
// kidsTotal: لیستِ پیش‌فرضِ فروشگاه کالای بچگانه ندارد؛ تعدادشان جدا می‌آید و خودشان
// فقط با انتخابِ «بچگانه» لود می‌شوند. لیستی که همه‌چیز را یک‌جا دارد این را نمی‌دهد.
//
// discounted: صفحه‌ی تخفیف‌ها — بقیه‌ی لیست هم فقط تخفیف‌دارهاست و مرتب‌سازیِ تخفیف دارد.
export default function ProductListClient({ products: initialProducts, totalResults, rate, initialOffset = 0, filterableAttributes = [], kidsTotal = 0, discounted = false }) {
  const searchParams = useSearchParams();
  const [searchTerm, setSearchTerm] = useState(() => searchParams.get("q") || "");
  const [selection, setSelection] = useState(() => readListingFilters(searchParams));

  const listing = discounted ? DISCOUNTED_LISTING : ALL_LISTING;
  const main = useDeferredProducts(initialProducts, totalResults, listing, initialOffset);
  const kidsSelected = selection.audiences.includes(TARGET_AUDIENCE.KIDS);
  const kids = useDeferredProducts(NO_PRODUCTS, kidsSelected ? kidsTotal : 0, { ...listing, ...KIDS });
  const { loadedOffset } = main;
  const isLoadingMore = main.isLoadingMore || kids.isLoadingMore;
  const products = useMemo(
    () => (kidsSelected ? outOfStockLast([...main.products, ...kids.products]) : main.products),
    [kidsSelected, main.products, kids.products],
  );

  const audienceOptions = useMemo(() => {
    const available = getEffectiveTargetAudienceFilters([
      ...products.map((p) => p.targetAudience),
      ...(kidsTotal > 0 ? [TARGET_AUDIENCE.KIDS] : []),
    ]);
    return available.map((value) => ({ _id: value, title: value }));
  }, [products, kidsTotal]);

  // انتخابی که گزینه‌اش در سایدبار دیده نمی‌شود اثر ندارد: دسته‌ی ورزشِ دیگر (مثلاً
  // «راکتِ پدل» بعد از انتخابِ تنیس) و «وضعیت کالا» در لیستی که کالای دست‌دوم ندارد —
  // چه از کلیک بیاید چه از لینک، و چه محصولش تازه لود شده باشد.
  const prune = useMemo(() => {
    const categoriesById = new Map(products.map((p) => [String(p.category?._id || p.category), p.category]));
    const hasUsed = products.some((p) => p.isUsed);
    return (next) => ({
      ...next,
      audiences: next.audiences || [],
      categories: (next.categories || []).filter((id) => categoryInSports(categoriesById.get(id), next.sports)),
      conditions: hasUsed ? next.conditions || [] : [],
    });
  }, [products]);
  const filters = useMemo(() => prune(selection), [prune, selection]);

  // ─────────────────────────────────────────────
  // فیلتر بر اساس ویژگی‌های «قابل فیلتر» (در هر دسته‌بندی) — دکمه‌های انتخابی.
  // متادیتا و گزینه‌ها از روی همان محصولاتِ لودشده ساخته می‌شوند (همان هلپر
  // مشترکِ صفحه‌ی دسته)؛ ویژگیِ «رنگ» خودش گریدِ ۱۶ سواچ می‌شود.
  // ─────────────────────────────────────────────
  const attrMeta = useMemo(
    () => buildAttributeMeta(filterableAttributes, products),
    [filterableAttributes, products],
  );
  // با لودِ تدریجی هم ویژگیِ تازه پیدا می‌شود و هم نوعِ ویژگی (بازه/دکمه) عوض می‌شود
  const attrMetaKey = JSON.stringify(attrMeta.map((m) => [m.name, m.type]));

  // فیلترهای اعمال‌شده — شکلِ مشترک: { [name]: [value, ...] }
  const [attrFilters, setAttrFilters] = useState(() => parseAttrFiltersFromParams(searchParams, attrMeta));

  // ── نوشتن در URL ──
  // با کمی تأخیر: اسلایدرِ قیمت و تایپ ده‌ها تغییر در ثانیه می‌دهند و مرورگرها تعدادِ
  // replaceState را محدود می‌کنند (سافاری خطا می‌دهد) و آدرس عقب می‌ماند.
  const pendingWrite = useRef(null); // { timer, filters?, term?, attrs? }
  const writtenSearch = useRef(null); // آخرین query که خودمان نوشتیم

  const scheduleUrlWrite = (patch) => {
    clearTimeout(pendingWrite.current?.timer);
    const next = { filters, term: searchTerm, attrs: attrFilters, ...pendingWrite.current, ...patch };
    next.timer = setTimeout(() => {
      pendingWrite.current = null;
      const params = writeAttrFiltersToParams(
        writeListingFilters(new URLSearchParams(window.location.search), next.filters, next.term),
        next.attrs,
        // تا لیست کامل نشده، فیلترِ ویژگیِ هنوز لودنشده در آدرس می‌ماند؛ بعدش پارامترِ یتیم پاک می‌شود
        isLoadingMore ? attrMeta : filterableAttributes,
      );
      const qs = params.toString();
      window.history.replaceState(null, "", qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
      writtenSearch.current = window.location.search;
      // به خطِ «فیلترهای فعال»ِ هدر خبر می‌دهیم تا دوباره از URL بخواند.
      window.dispatchEvent(new Event("products:filters-change"));
    }, URL_WRITE_DELAY);
    pendingWrite.current = next;
  };
  const cancelUrlWrite = () => {
    clearTimeout(pendingWrite.current?.timer);
    pendingWrite.current = null;
  };
  useEffect(() => cancelUrlWrite, []);

  const updateFilters = (next) => {
    // «حذف فیلترها» مرتب‌سازی را عوض نمی‌کند
    const pruned = prune({ sort: filters.sort, ...next });
    setSelection(pruned);
    scheduleUrlWrite({ filters: pruned });
  };
  const updateSearch = (term) => {
    setSearchTerm(term);
    scheduleUrlWrite({ term });
  };
  const applyAttrFilters = (next) => {
    setAttrFilters(next);
    scheduleUrlWrite({ attrs: next });
  };

  // ── خواندن از URL ── وقتی آدرس را چیزی غیر از خودمان عوض کرده (Back/Forward یا
  // لینکِ /products از منو)، وگرنه لیست با فیلتری می‌ماند که در آدرس نیست.
  const query = searchParams.toString();
  useEffect(() => {
    if (window.location.search === writtenSearch.current) return;
    writtenSearch.current = null;
    cancelUrlWrite();
    const params = new URLSearchParams(window.location.search);
    setSearchTerm(params.get("q") || "");
    setSelection(readListingFilters(params));
    setAttrFilters(parseAttrFiltersFromParams(params, attrMeta));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  // ویژگیِ تازه‌لودشده فیلترش را از URL می‌گیرد؛ تغییرِ نوشته‌نشده‌ی کاربر دست نمی‌خورد
  useEffect(() => {
    if (pendingWrite.current) return;
    setAttrFilters(parseAttrFiltersFromParams(new URLSearchParams(window.location.search), attrMeta));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attrMetaKey]);

  // منطق فیلترینگ فوق حرفه‌ای
  const filteredProducts = useMemo(() => {
    const matched = products.filter((product) => {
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

      // فیلتر مخاطب هدف — «یونی سکس» هم مردانه است هم زنانه، و هرگز بچگانه نیست
      const matchesAudience = filters.audiences.length === 0 ||
                              filters.audiences.some((a) => targetAudienceListMatches([product.targetAudience], a));

      return matchesAudience && matchesQuery && matchesBrand && matchesSport && matchesCategory && matchesSerie && matchesPrice && matchesAttributes && matchesCondition;
    });
    return discounted ? sortByDiscount(matched, filters.sort) : matched;
  }, [searchTerm, filters, products, attrFilters, attrMeta, discounted]);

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
          audienceOptions={audienceOptions}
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
          {discounted && (
            <label className="flex w-full items-center gap-2 text-sm font-bold text-gray-500 md:w-auto">
              <span className="shrink-0">مرتب‌سازی:</span>
              <select
                value={filters.sort}
                onChange={(e) => updateFilters({ ...filters, sort: e.target.value })}
                className="w-full cursor-pointer rounded-[6px] border border-gray-200 bg-white px-3 py-2 text-sm font-bold text-gray-700 outline-none focus:border-[#aa4725] md:w-auto"
              >
                {DISCOUNT_SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </label>
          )}
          <div className="text-sm font-bold text-gray-500 md:whitespace-nowrap">
             نمایش <span className="text-[#aa4725]">{filteredProducts.length}</span> محصول
             {isLoadingMore && <span className="mr-1 text-gray-400">(در حال تکمیل فهرست…)</span>}
          </div>
        </div>

        {filteredProducts.length > 0 ? (
          <ProductList
            products={filteredProducts}
              loadedOffset={loadedOffset}
              totalResults={!kidsSelected && filteredProducts.length === products.length && (isLoadingMore || loadedOffset > 0) ? totalResults : undefined}
            rate={rate}
            onAddToCart={(p) => console.log("Added", p)}
            onToggleWishlist={(p) => console.log("Wishlist", p)}
          />
        ) : (
          <div className="text-center py-20 bg-gray-50 rounded-[6px] border border-dashed border-gray-200">
            <p className="text-gray-400 font-bold">
              {isLoadingMore ? "در حال جستجو بین محصولات…" : "محصولی با این مشخصات پیدا نشد :("}
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
