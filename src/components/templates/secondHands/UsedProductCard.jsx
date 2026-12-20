"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { FaEye, FaRegHeart, FaHeart, FaArrowLeft } from "react-icons/fa";
import { FiStar } from "react-icons/fi";
import VerifiedBadge from "@/components/ui/VerifiedBadge";
import { IranStock } from "@/components/modules/cart/ProductCard";

export default function UsedProductCard({
  product,
  onQuickView,
  onToggleWishlist,
  isWishlisted = false,
}) {
  const { name, price, overallScore, images, baseProduct, tested } = product;
  const sold = product.status === "sold";
  const mainImage = images?.[0] || baseProduct?.mainImage;
  const [activeImage] = useState(mainImage);

  const splitName = (text = "") => {
    const match = text.match(/[a-zA-Z(].*/);
    if (match) {
      return {
        farsi: text.substring(0, match.index).trim(),
        english: match[0].trim(),
      };
    }
    return { farsi: text, english: "" };
  };

  const { farsi, english } = splitName(name);

  return (
    <div className={`relative bg-white border border-gray-200 rounded-[6px] overflow-hidden h-full flex flex-col ${sold
      ? "after:absolute after:inset-0 after:z-30 after:bg-white/45 after:pointer-events-none"
      : "group transition-all duration-500 hover:shadow-[0_20px_40px_rgba(0,0,0,0.1)] hover:-translate-y-1"
    }`}>
      <Link
        href={`/second-hand/${product.slug || product._id}`}
        aria-label={sold ? `${name}، ناموجود` : name}
        className="absolute inset-0 z-0"
      />

      {sold && (
        <span className="pointer-events-none absolute top-3 right-0 z-40 rounded-l-md bg-gray-800 px-3 py-1 text-xs font-bold text-white">
          ناموجود
        </span>
      )}

      {/* نشان تست‌شده - گوشه بالا راست تصویر */}
      {tested && !sold && (
        <div className="absolute top-3 right-3 z-20">
          <VerifiedBadge size={24} />
        </div>
      )}

      {/* لوگو برند - هماهنگ با سایز کارت اصلی */}
      {baseProduct?.brand?.icon && (
        <div className="absolute top-3 left-3 z-20">
          <Image
            src={baseProduct.brand.icon}
            alt={baseProduct.brand.title || baseProduct.brand.name || "برند"}
            width={30}
            height={30}
            className="object-contain"
          />
        </div>
      )}

      {/* تصویر اصلی - پدینگ و افکت هاور بروزرسانی شد */}
      <Link
        href={`/second-hand/${product.slug || product._id}`}
        className="relative w-full aspect-square bg-[#fcfcfc] overflow-hidden"
      >
        <Image
          src={activeImage || "/images/placeholder.jpg"}
          alt={name}
          fill
          sizes="(max-width: 639px) calc((100vw - 48px) / 2), (max-width: 1023px) calc((100vw - 64px) / 3), (max-width: 1439px) 18vw, 246px"
          className="object-contain p-3 transition-all duration-500 group-hover:scale-110"
        />
        {/* در لیستِ مخلوط («ارسال فوری») کارت باید از کالای نو تمیز داده شود — همان شکلِ بج‌های ProductCard */}
        {product.isUsed && (
          <span
            className="absolute bottom-3 right-0 z-10 py-1 pr-3 pl-5 text-[10px] font-bold text-white bg-gray-800 shadow-sm"
            style={{ clipPath: "polygon(0 0, 100% 0, 100% 100%, 0 100%, 20% 50%)" }}
          >
            دست دوم
          </span>
        )}
      </Link>

      {/* امتیاز سلامت - هماهنگ با ارتفاع باکس واریانت‌ها */}
      <div className="pointer-events-none relative z-20 flex items-center justify-center h-[56px] bg-white">
        <div className="flex items-center gap-2 px-3 text-[var(--color-primary)]">
          <FiStar size={16} className="fill-current" />
          <span className="text-[13px] font-bold">امتیاز سلامت:</span>
          <span className="text-[15px] font-black">{`${overallScore}/10`}</span>
        </div>
      </div>

      {/* محتوا و متون کالا */}
      <div className="p-4 pt-0 flex flex-col items-center text-center relative z-10 pointer-events-none flex-1">
        <div className="mb-4 min-h-[60px] flex flex-col justify-start">
          {farsi && (
            <h3 className="text-[14px] font-bold text-gray-800 leading-6 mb-1 line-clamp-2">
              {farsi}
            </h3>
          )}
          {english && (
            <p
              dir="ltr"
              className="text-[12px] text-gray-800 font-medium leading-4 break-words"
            >
              {english}
            </p>
          )}
        </div>

        {/* فقط صفحه‌ی «ارسال فوری» این داده را دارد (services/iranStock.service.js) */}
        {product.iranStock && <IranStock stock={product.iranStock} />}

        {/* قیمت به همراه اعداد فارسی */}
        <div className="mt-auto flex flex-col items-center">
          <span className="text-[18px] font-black text-[#aa4725]">
            {Number(price).toLocaleString("fa-IR")}{" "}
            <small className="text-[10px] font-bold">تومان</small>
          </span>
        </div>

        {/* دکمه‌های اکشن بار پایینی */}
        <div className="flex items-center gap-7 pointer-events-auto border-t border-gray-50 pt-4 w-full justify-center">
          <ActionButton
            icon={<FaEye />}
            label="نمایش سریع"
            onClick={(e) => {
              e.preventDefault();
              onQuickView?.();
            }}
          />

          <Link
            href={`/second-hand/${product.slug || product._id}`}
            onClick={(e) => e.stopPropagation()}
          >
            <ActionButton icon={<FaArrowLeft />} label="صفحه محصول" />
          </Link>

          <ActionButton
            icon={
              isWishlisted ? (
                <FaHeart className="text-red-500" />
              ) : (
                <FaRegHeart />
              )
            }
            label={isWishlisted ? "حذف از لیست" : "افزودن به علاقه‌مندی"}
            onClick={(e) => {
              e.preventDefault();
              onToggleWishlist?.();
            }}
          />
        </div>
      </div>
    </div>
  );
}

function ActionButton({ icon, label, onClick }) {
  return (
    <div className="relative group/btn flex flex-col items-center">
      {/* تول‌تیپ پیشرفته کپی شده از کامپوننت اصلی به همراه فلش کوچک زیرین */}
      <span className="absolute -top-9 bg-gray-800 text-white text-[9px] px-2 py-1 rounded-[3px] whitespace-nowrap opacity-0 group-hover/btn:opacity-100 transition-all duration-300 pointer-events-none transform translate-y-1 group-hover/btn:translate-y-0">
        {label}
        <span className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-800" />
      </span>
      <button
        onClick={onClick}
        className="text-gray-800 hover:text-[#aa4725] transition-colors duration-300 text-[18px] cursor-pointer"
      >
        {icon}
      </button>
    </div>
  );
}
