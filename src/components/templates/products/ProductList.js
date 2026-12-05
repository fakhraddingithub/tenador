"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { listingPage } from "@/lib/seo/listingPagination";
import { useState, useEffect, useMemo } from "react";
import dynamic from "next/dynamic";
import ProductCard from "@/components/modules/cart/ProductCard";
import QuickViewModal from "@/components/modules/cart/QuickViewModal";
import UsedProductCard from "@/components/templates/secondHands/UsedProductCard";

// فقط لیستِ مخلوطِ «ارسال فوری» کالای دست‌دوم (isUsed) دارد؛ بقیه این چانک را هرگز لود نمی‌کنند
const UsedQuickViewModal = dynamic(() => import("@/components/templates/secondHands/Usedquickviewmodal"), { ssr: false });
import { ProductCardSkeleton } from "@/components/templates/sports/ProductCardSkeleton";

// ۵ ردیف در گرید ۴‌ستونه = ۲۰ محصول در هر صفحه
const PAGE_SIZE = 20;

// تعداد محصولاتِ «اولویت‌دار» که فوراً (در همان رندرِ اول) به‌صورتِ کارتِ واقعی
// نمایش داده می‌شوند — ۲ ردیفِ کاملِ دسکتاپ. بقیه‌ی محصولاتِ همین صفحه ابتدا
// اسکلتون‌اند و بلافاصله پس از پِینتِ اول، خودکار (با requestAnimationFrame، نه
// با اسکرول) به کارتِ واقعی تبدیل می‌شوند تا رندرِ سنگین، اولین محتوا را بلاک نکند.
const PRIORITY_COUNT = 8;
const REVEAL_CHUNK = 4;

// `cardOverlay` is an optional React node (decoration) layered onto every card.
// It must be a node, not a function — a function can't cross the server→client
// boundary when a Server Component renders this Client Component.
// `campaignBadge` is a plain serializable object ({text,bgColor,textColor}) that
// each ProductCard renders in its badge stack with the exact discount-badge style.
export default function ProductList({ products = [], rate, loadedOffset = 0, totalResults, onAddToCart, onToggleWishlist, cardOverlay = null, campaignBadge = null }) {
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const page = listingPage(searchParams.get("page"));
  const pageHref = (n) => {
    const params = new URLSearchParams(searchParams.toString());
    if (n > 1) params.set("page", String(n)); else params.delete("page");
    return `${pathname}${params.size ? `?${params}` : ""}`;
  };

  const total = totalResults ?? (Array.isArray(products) ? products.length : 0);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const effectivePage = Math.min(page, totalPages);

  const visibleProducts = useMemo(() => {
    const start = Math.max(0, (effectivePage - 1) * PAGE_SIZE - loadedOffset);
    return (products || []).slice(start, start + PAGE_SIZE);
  }, [products, effectivePage, loadedOffset]);

  // ── پخشِ تدریجیِ کلاینت‌ساید (progressive reveal) ──
  // تعداد کارت‌های واقعیِ نمایش‌داده‌شده از صفحه‌ی فعلی. در رندرِ اول فقط
  // PRIORITY_COUNT کارتِ واقعی + بقیه اسکلتون؛ سپس فریم‌به‌فریم بقیه آشکار می‌شوند.
  const [revealed, setRevealed] = useState(PRIORITY_COUNT);

  // با هر تغییرِ صفحه/فیلتر (visibleProducts عوض می‌شود) دوباره از همان الگوی
  // «۸ تای اول فوری، بقیه استریم» شروع می‌کنیم.
  useEffect(() => {
    // ریستِ شمارنده هنگامِ تعویضِ صفحه/فیلتر — همگام‌سازی با ورودیِ بیرونی
    // (همان قراردادِ این کدبیس برای این قاعده‌ی لینت).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRevealed(PRIORITY_COUNT);
    if (visibleProducts.length <= PRIORITY_COUNT) return;

    let raf;
    let current = PRIORITY_COUNT;
    const step = () => {
      current = Math.min(current + REVEAL_CHUNK, visibleProducts.length);
      setRevealed(current);
      if (current < visibleProducts.length) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [visibleProducts]);

  const goTo = (event, p) => {
    if (p < 1 || p > totalPages) { event.preventDefault(); return; }
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const next = Math.min(Math.max(1, p), totalPages);
    const start = (next - 1) * PAGE_SIZE;
    if (start < loadedOffset || start + Math.min(PAGE_SIZE, total - start) > loadedOffset + products.length) return;
    event.preventDefault();
    window.history.pushState(null, "", pageHref(next));
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // شماره‌ی صفحات قابل‌نمایش (با ... برای مجموعه‌های بزرگ)
  const pageNumbers = useMemo(() => {
    const out = [];
    const add = (n) => out.push(n);
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) add(i);
    } else {
      add(1);
      if (effectivePage > 3) add("…");
      for (let i = Math.max(2, effectivePage - 1); i <= Math.min(totalPages - 1, effectivePage + 1); i++) add(i);
      if (effectivePage < totalPages - 2) add("…");
      add(totalPages);
    }
    return out;
  }, [effectivePage, totalPages]);

  if (!Array.isArray(products) || products.length === 0) {
    return <div className="py-10 text-center text-gray-500">محصولی برای نمایش وجود ندارد</div>;
  }

  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
        {visibleProducts.map((product, i) =>
          i < revealed && product.isUsed ? (
            <UsedProductCard
              key={product._id}
              product={product}
              onQuickView={() => { setSelectedProduct(product); setIsModalOpen(true); }}
            />
          ) : i < revealed ? (
            <ProductCard
              key={product._id}
              product={product}
              rate={rate}
              isWishlisted={product.isWishlisted}
              overlay={cardOverlay}
              campaignBadge={campaignBadge}
              onQuickView={() => { setSelectedProduct(product); setIsModalOpen(true); }}
              onAddToCart={() => onAddToCart?.(product)}
              onToggleWishlist={() => onToggleWishlist?.(product)}
            />
          ) : (
            // کلید = همان product._id تا وقتی اسکلتون به کارتِ واقعی تبدیل می‌شود،
            // در همان جایگاه جابه‌جا شود (بدونِ پرشِ چیدمان؛ ابعاد یکسان است).
            <ProductCardSkeleton key={product._id} />
          )
        )}
      </div>

      {/* پیجینیشن — فقط وقتی بیش از یک صفحه داریم */}
      {totalPages > 1 && (
        <nav className="flex items-center justify-center gap-2 mt-10 select-none" dir="ltr">
          <a
            href={effectivePage > 1 ? pageHref(effectivePage - 1) : undefined}
            onClick={(event) => goTo(event, effectivePage - 1)}
            aria-disabled={effectivePage === 1}
            className="px-3 py-2 rounded-[6px] border border-gray-200 bg-white text-sm font-bold text-gray-600 hover:border-[var(--color-primary)] hover:text-[var(--color-primary)] aria-disabled:opacity-40 aria-disabled:cursor-not-allowed transition-colors"
          >
            قبلی
          </a>

          {pageNumbers.map((n, i) =>
            n === "…" ? (
              <span key={`dots-${i}`} className="px-2 text-gray-400">…</span>
            ) : (
              <a
                key={n}
                href={pageHref(n)}
                aria-current={n === effectivePage ? "page" : undefined}
                onClick={(event) => goTo(event, n)}
                className={`min-w-[40px] px-3 py-2 rounded-[6px] border text-sm font-bold transition-colors ${
                  n === effectivePage
                    ? "border-[var(--color-primary)] bg-[var(--color-primary)] text-white"
                    : "border-gray-200 bg-white text-gray-600 hover:border-[var(--color-primary)] hover:text-[var(--color-primary)]"
                }`}
              >
                {n.toLocaleString("fa-IR")}
              </a>
            )
          )}

          <a
            href={effectivePage < totalPages ? pageHref(effectivePage + 1) : undefined}
            onClick={(event) => goTo(event, effectivePage + 1)}
            aria-disabled={effectivePage === totalPages}
            className="px-3 py-2 rounded-[6px] border border-gray-200 bg-white text-sm font-bold text-gray-600 hover:border-[var(--color-primary)] hover:text-[var(--color-primary)] aria-disabled:opacity-40 aria-disabled:cursor-not-allowed transition-colors"
          >
            بعدی
          </a>
        </nav>
      )}

      {/* rate به مودال پاس داده می‌شود */}
      <QuickViewModal
        product={selectedProduct?.isUsed ? null : selectedProduct}
        rate={rate}
        isOpen={isModalOpen && !selectedProduct?.isUsed}
        onClose={() => { setIsModalOpen(false); setSelectedProduct(null); }}
      />
      {selectedProduct?.isUsed && (
        <UsedQuickViewModal
          product={selectedProduct}
          isOpen={isModalOpen}
          onClose={() => { setIsModalOpen(false); setSelectedProduct(null); }}
        />
      )}
    </>
  );
}
