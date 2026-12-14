"use client";

import { useState, useEffect, useRef } from "react";
import Image from "next/image";
import { motion, AnimatePresence } from "framer-motion";
import VerifiedBadge from "@/components/ui/VerifiedBadge";
import GalleryImageViewer from "@/components/ui/GalleryImageViewer";
import { PRODUCT_IMAGE_SIZES } from "@/lib/productImageSizing";
import { seoAltFor } from "@/lib/seo/seoFields";

// alts: تنظیماتِ پنل سئو ({url, alt, decorative}[])؛ تصویری که در آن نیست alt ِ فعلی را نگه می‌دارد.
const ProductGallery = ({ images = [], logo, verified = false, productName = "", alts = [] }) => {
  const mainAlt = productName || "نمای محصول";
  const altOf = (url, fallback) => seoAltFor(alts, url, fallback);
  const [activeIndex, setActiveIndex] = useState(0);

  const prevImagesRef = useRef(images);
  useEffect(() => {
    if (prevImagesRef.current !== images) {
      prevImagesRef.current = images;
      setActiveIndex(0);
    }
  }, [images]);

  if (!images || images.length === 0) return null;

  return (
    <div className="flex flex-col gap-4 w-full min-w-0 border border-gray-100 shadow-sm" dir="rtl">
      
      {/* Main Image */}
      <div className="relative group w-full">
        <div className="relative aspect-square w-full overflow-hidden rounded-[6px] bg-[#fdfdfd]">

          {/* نشان تست‌شده - گوشه بالا راست تصویر گالری */}
          {verified && (
            <div className="absolute top-3 right-3 z-30">
              <VerifiedBadge size={28} />
            </div>
          )}

          {/* Logo */}
          {logo && (
            <div className="absolute top-3 left-3 z-30">
              <Image
                src={logo}
                alt="brand logo"
                width={45}
                height={45}
                loading="eager"
                className="object-contain"
              />
            </div>
          )}

          {/* initial={false} فقط انیمیشنِ ورودِ رندر اول را حذف می‌کند تا تصویر اصلی
              در HTML سرور با opacity:1 بیاید؛ کراس‌فیدِ تعویض تامبنیل دست‌نخورده می‌ماند. */}
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeIndex}
              initial={{ opacity: 0, scale: 1.02 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.3, ease: "easeOut" }}
              className="relative w-full h-full"
            >
              <Image
                src={images[activeIndex]}
                alt={altOf(images[activeIndex], mainAlt)}
                fill
                sizes={PRODUCT_IMAGE_SIZES}
                priority
                fetchPriority="high"
                className="object-contain p-6 transition-transform duration-700 group-hover:scale-110"
              />
            </motion.div>
          </AnimatePresence>

          {/* لایهٔ تعاملی: تول‌تیپِ دنبال‌کنندهٔ ماوس + لایت‌باکسِ زوم */}
          <GalleryImageViewer
            src={images[activeIndex]}
            alt={altOf(images[activeIndex], mainAlt)}
            images={images}
            index={activeIndex}
          />
        </div>
      </div>

      {/* Thumbnails */}
      <div className="flex flex-nowrap gap-3 mt-2 w-full overflow-x-auto p-1 pb-3">
        {images.map((image, index) => {
          const isActive = index === activeIndex;
          return (
            <button
              key={image}
              onClick={() => setActiveIndex(index)}
              className={`
                relative h-20 w-20 shrink-0
                rounded-[6px] overflow-hidden transition-all duration-300
                border-2 group
                ${isActive
                  ? "border-[#aa4725] shadow-md shadow-[#aa4725]/10 scale-105"
                  : "border-transparent bg-gray-50 hover:bg-white hover:border-gray-200"}
              `}
            >
              <Image
                src={image}
                alt={altOf(image, `${mainAlt} - تصویر ${index + 1}`)}
                sizes="80px"
                loading={index < 4 ? "eager" : "lazy"}
                fetchPriority="low"
                fill
                className={`
                  object-cover p-1.5 transition-transform duration-300
                  ${isActive ? "scale-100" : "scale-90 opacity-50 group-hover:opacity-100"}
                `}
              />
              {!isActive && (
                <div className="absolute inset-0 bg-white/10 group-hover:bg-transparent transition-colors" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default ProductGallery;
