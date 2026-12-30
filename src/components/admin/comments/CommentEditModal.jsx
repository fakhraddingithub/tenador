"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";
import Swal from "sweetalert2";
import { FaCamera, FaPen, FaTimes, FaTrash } from "react-icons/fa";
import { getUserFullName } from "base/utils/userName";
import RatingStars from "@/components/reviews/RatingStars";
import CommentImageLightbox from "@/components/ui/CommentImageLightbox";
import { reviewRequest } from "@/lib/reviewRequest";
import { COMMENT_MAX_IMAGES, COMMENT_MAX_TEXT, COMMENT_MIN_TEXT } from "@/lib/commentInput";

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"];
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;
const fa = (n) => n.toLocaleString("fa-IR");

/**
 * ویرایشِ متن، امتیاز و تصاویرِ یک نظر.
 *
 * هیچ چیز تا «ذخیره تغییرات» نوشته نمی‌شود: عکسِ تازه هم فقط همان موقع آپلود
 * می‌شود، پس انصراف واقعاً انصراف است. فقط فیلدهای تغییرکرده فرستاده می‌شوند.
 *
 * props: comment (از فهرستِ پنل)، onClose، onSaved(changes)
 */
export default function CommentEditModal({ comment, onClose, onSaved }) {
  const isReply = Boolean(comment.parent);
  const initialRating = comment.rating || 0;
  const [initialImages] = useState(() => comment.images || []);

  const [text, setText] = useState(comment.text || "");
  const [rating, setRating] = useState(initialRating);
  // هر تصویر: { src } برای موجود، { src, file } برای تازه (src = blob URL)
  const [images, setImages] = useState(() => initialImages.map((src) => ({ src })));
  const [stage, setStage] = useState("");
  const [error, setError] = useState("");
  const [lightbox, setLightbox] = useState(null);

  const panelRef = useRef(null);
  const confirming = useRef(false);
  const uploaded = useRef(new WeakMap()); // تلاشِ دوباره، عکسِ آپلودشده را از نو نمی‌فرستد
  const blobUrls = useRef(new Set());

  const saving = Boolean(stage);
  const length = text.trim().length;
  const textChanged = text.trim() !== (comment.text || "").trim();
  const textInvalid = textChanged && (length < COMMENT_MIN_TEXT || length > COMMENT_MAX_TEXT);
  const ratingChanged = rating !== initialRating;
  const imagesChanged =
    images.length !== initialImages.length || images.some((image, i) => image.src !== initialImages[i]);
  const dirty = textChanged || ratingChanged || imagesChanged;
  const canAddImages = comment.isVerifiedPurchase && images.length < COMMENT_MAX_IMAGES;

  async function requestClose() {
    if (saving || confirming.current) return;
    if (dirty) {
      confirming.current = true;
      const result = await Swal.fire({
        title: "تغییرات ذخیره نشده‌اند",
        text: "اگر ببندید، تغییرات این نظر از بین می‌رود.",
        icon: "warning",
        showCancelButton: true,
        confirmButtonText: "بستن بدون ذخیره",
        cancelButtonText: "ادامه ویرایش",
        confirmButtonColor: "#aa4725",
        cancelButtonColor: "#6b7280",
        reverseButtons: true,
        focusCancel: true,
      });
      confirming.current = false;
      if (!result.isConfirmed) return;
    }
    onClose();
  }

  useEffect(() => {
    const urls = blobUrls.current;
    const opener = document.activeElement;
    panelRef.current?.focus();
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
      opener?.focus?.();
    };
  }, []);

  useEffect(() => {
    // تا لایت‌باکس باز است Escape فقط همان را می‌بندد.
    const onKey = (e) => e.key === "Escape" && !lightbox && requestClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function addImages(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (images.length + files.length > COMMENT_MAX_IMAGES) {
      setError(`هر نظر حداکثر ${fa(COMMENT_MAX_IMAGES)} تصویر دارد؛ ${fa(COMMENT_MAX_IMAGES - images.length)} جای خالی مانده است`);
      return;
    }
    if (files.some((file) => !IMAGE_TYPES.includes(file.type))) {
      setError("فقط تصاویر JPG، PNG، WebP و AVIF مجاز هستند");
      return;
    }
    if (files.some((file) => file.size > MAX_IMAGE_SIZE)) {
      setError("حجم هر تصویر نباید بیشتر از ۵ مگابایت باشد");
      return;
    }
    setError("");
    const added = files.map((file) => {
      const src = URL.createObjectURL(file);
      blobUrls.current.add(src);
      return { src, file };
    });
    setImages((current) => [...current, ...added]);
  }

  async function upload({ src, file }) {
    if (!file) return src;
    if (uploaded.current.has(file)) return uploaded.current.get(file);
    const form = new FormData();
    form.append("file", file);
    form.append("folder", comment.usedProduct ? "used-product-reviews" : "product-reviews");
    const { response, data } = await reviewRequest("/api/upload", { method: "POST", body: form }, {
      timeoutMs: 60000,
      timeoutMessage: "آپلود تصویر بیش از حد طول کشید؛ تغییرات شما حفظ شده است، دوباره تلاش کنید",
    });
    if (!response.ok || !data.url) throw new Error(data.error || "آپلود یکی از تصاویر ناموفق بود؛ دوباره تلاش کنید");
    uploaded.current.set(file, data.url);
    return data.url;
  }

  async function save(event) {
    event.preventDefault();
    if (saving || !dirty || textInvalid) return;
    setError("");
    try {
      const payload = { updatedAt: comment.updatedAt ?? null };
      if (textChanged) payload.text = text.trim();
      if (ratingChanged) payload.rating = rating || null;
      if (imagesChanged) {
        if (images.some((image) => image.file)) setStage("در حال آپلود تصاویر…");
        payload.images = await Promise.all(images.map(upload));
      }
      setStage("در حال ذخیره…");
      const { response, data } = await reviewRequest(`/api/admin/comments/${comment._id}/content`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }, { timeoutMs: 30000, timeoutMessage: "پاسخ سرور دریافت نشد؛ فهرست را تازه کنید و نتیجه را ببینید" });
      if (!response.ok) throw new Error(data.message || "ویرایش نظر انجام نشد");
      toast.success(data.message);
      onSaved({
        text: data.comment.text,
        rating: data.comment.rating,
        images: data.comment.images,
        updatedAt: data.comment.updatedAt,
      });
    } catch (e) {
      setError(e instanceof TypeError ? "ارتباط با سرور برقرار نشد؛ دوباره تلاش کنید" : e.message);
      setStage("");
    }
  }

  const productName = comment.product?.name || comment.usedProduct?.name;

  return (
    <>
      <div className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center sm:p-4" dir="rtl">
        <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={requestClose} />
        <form
          ref={panelRef}
          tabIndex={-1}
          onSubmit={save}
          role="dialog"
          aria-modal="true"
          aria-labelledby="comment-edit-title"
          className="relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl outline-none sm:max-w-lg sm:rounded-2xl"
        >
          <div className="flex items-center gap-3 border-b border-[#e8e4df] px-5 py-4">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#aa4725]/10">
              <FaPen className="text-sm text-[#aa4725]" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 id="comment-edit-title" className="text-sm font-bold text-[#1a1a1a]">
                {isReply ? "ویرایش پاسخ" : "ویرایش نظر"}
              </h2>
              <p className="truncate text-xs text-gray-500">
                {getUserFullName(comment.user, comment.user?.phone || "کاربر حذف‌شده")}
                {productName && ` · ${productName}`}
              </p>
            </div>
            <button
              type="button"
              onClick={requestClose}
              disabled={saving}
              aria-label="بستن"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 disabled:opacity-40"
            >
              <FaTimes />
            </button>
          </div>

          <fieldset disabled={saving} className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-5">
            {comment.status === "approved" && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
                این نظر منتشر شده است؛ تغییرات پس از ذخیره در سایت دیده می‌شود.
              </p>
            )}

            {!isReply && (
              <div>
                <p className="mb-2 text-xs font-bold text-gray-700">امتیاز</p>
                <div className="flex min-h-9 flex-wrap items-center gap-3">
                  <RatingStars value={rating} onChange={setRating} size={26} />
                  <span className="text-xs text-gray-500">{rating ? `${fa(rating)} از ۵` : "بدون امتیاز"}</span>
                  {rating > 0 && (
                    <button
                      type="button"
                      onClick={() => setRating(0)}
                      className="mr-auto rounded px-2 py-1 text-xs text-gray-500 transition-colors hover:bg-gray-100 hover:text-red-600"
                    >
                      حذف امتیاز
                    </button>
                  )}
                </div>
              </div>
            )}

            <div>
              <label htmlFor="comment-edit-text" className="mb-2 block text-xs font-bold text-gray-700">
                {isReply ? "متن پاسخ" : "متن نظر"}
              </label>
              <textarea
                id="comment-edit-text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={6}
                aria-invalid={textInvalid}
                aria-describedby="comment-edit-count"
                className={`w-full resize-y rounded-lg border bg-white p-3 text-sm leading-relaxed text-gray-800 outline-none transition-colors focus:ring-2 ${
                  textInvalid
                    ? "border-red-400 focus:ring-red-100"
                    : "border-gray-200 focus:border-[#aa4725]/40 focus:ring-[#aa4725]/15"
                }`}
              />
              <div id="comment-edit-count" className={`mt-1 flex justify-between text-[11px] ${textInvalid ? "text-red-600" : "text-gray-400"}`}>
                <span>
                  {textInvalid && (length < COMMENT_MIN_TEXT ? `دست‌کم ${fa(COMMENT_MIN_TEXT)} نویسه بنویسید` : "متن از حد مجاز بلندتر است")}
                </span>
                <span className="tabular-nums">{fa(length)} از {fa(COMMENT_MAX_TEXT)}</span>
              </div>
            </div>

            {!isReply && (comment.isVerifiedPurchase || initialImages.length > 0) && (
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-xs font-bold text-gray-700">تصاویر</p>
                  <span className="text-[11px] tabular-nums text-gray-400">{fa(images.length)} از {fa(COMMENT_MAX_IMAGES)}</span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {images.map((image, index) => (
                    <div key={image.src} className="relative aspect-square overflow-hidden rounded-lg border border-gray-200 bg-gray-50">
                      <button
                        type="button"
                        onClick={() => setLightbox(image.src)}
                        aria-label={`نمایش بزرگ تصویر ${fa(index + 1)}`}
                        className="block h-full w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#aa4725]"
                      >
                        <img src={image.src} alt="" className="h-full w-full object-cover" />
                      </button>
                      <button
                        type="button"
                        onClick={() => { setError(""); setImages((current) => current.filter((item) => item !== image)); }}
                        aria-label={`حذف تصویر ${fa(index + 1)}`}
                        className="absolute left-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-black/65 text-[11px] text-white transition-colors hover:bg-red-600"
                      >
                        <FaTrash />
                      </button>
                      {image.file && (
                        <span className="pointer-events-none absolute bottom-1 right-1 rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white">جدید</span>
                      )}
                    </div>
                  ))}
                  {canAddImages && (
                    <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#aa4725]/40 bg-[#aa4725]/5 text-[11px] font-bold text-[#aa4725] transition-colors focus-within:ring-2 focus-within:ring-[#aa4725]/50 hover:bg-[#aa4725]/10">
                      <FaCamera className="text-base" />
                      افزودن عکس
                      <input type="file" multiple accept={IMAGE_TYPES.join(",")} onChange={addImages} className="sr-only" />
                    </label>
                  )}
                </div>
                <p className="mt-2 text-[11px] text-gray-400">
                  {comment.isVerifiedPurchase
                    ? "JPG، PNG، WebP یا AVIF، هر کدام تا ۵ مگابایت"
                    : "افزودن عکس فقط برای نظرِ خریدِ تأییدشده ممکن است"}
                </p>
              </div>
            )}
          </fieldset>

          <div className="border-t border-[#e8e4df] px-5 py-4">
            {error && <p role="alert" className="mb-3 text-xs leading-relaxed text-red-700">{error}</p>}
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={!dirty || textInvalid || saving}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#aa4725] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#933d1f] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#aa4725]/50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />}
                {stage || "ذخیره تغییرات"}
              </button>
              <button
                type="button"
                onClick={requestClose}
                disabled={saving}
                className="rounded-lg border border-[#e8e4df] px-4 py-2.5 text-sm font-bold text-gray-600 transition-colors hover:bg-gray-50 disabled:opacity-50"
              >
                انصراف
              </button>
            </div>
          </div>
        </form>
      </div>
      <CommentImageLightbox src={lightbox} onClose={() => setLightbox(null)} alt="پیش‌نمایش تصویر نظر" />
    </>
  );
}
