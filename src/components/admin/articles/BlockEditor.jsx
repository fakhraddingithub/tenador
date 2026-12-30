"use client";

import { matchesSearch } from "@/lib/search";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { FiArrowDown, FiArrowLeft, FiArrowRight, FiArrowUp, FiCheck, FiChevronDown, FiChevronUp, FiClipboard, FiColumns, FiCopy, FiDroplet, FiGrid, FiMenu, FiMoreHorizontal, FiMove, FiPlus, FiScissors, FiSearch, FiShare2, FiSliders, FiTrash2, FiX } from "react-icons/fi";
import ImageUpload from "@/components/admin/ImageUpload";
import { LEGACY_BLOCK_TYPES, hasConvertibleLegacyBlocks, upgradeLegacyBlocks } from "@/lib/legacyArticleBlocks";
import ArticleEntityPicker from "./ArticleEntityPicker";
import BlockLayoutModal from "./BlockLayoutModal";
import { AdminPortal, inputClass } from "./blockUi";
import RichTextField from "./RichTextField";
import { ARTICLE_BLOCKS, BLOCK_GROUPS, BLOCK_GROUP_SLUGS, createArticleBlock } from "./blockRegistry";
import { insertBlockAt } from "@/lib/articleBlockLayout";
import { toast } from "react-toastify";
import { confirmDelete } from "@/lib/swal";
import { BLOCK_CLIPBOARD_EVENT, copyBlockToClipboard, readBlockClipboard, takeBlockFromClipboard } from "@/lib/articleBlockClipboard";
import { IMAGE_DISPLAY_HEIGHT, IMAGE_SHADE, MAX_IMAGE_BLOCK_ITEMS, imageBlockItems, imageShadeLayer, imageShadeSettings, mirrorFirstImage, normalizeHexColor, normalizeImageHref } from "@/lib/articleImageBlock";
import { FAQ_ANSWER_ALIGNS, IMAGE_SLIDER_CHILD_TYPES, IMAGE_SLIDER_DELAY, IMAGE_SLIDER_HEIGHT, MAX_MERGED_CHILDREN, MERGED_GRID_GAP_STEP, normalizeHeaderPosition, MERGED_GRID_LIMITS, MERGED_GRID_REFERENCE, defaultMergedGrid, imageOverlayChildren, isMergedBlock, mergedChildren, mergedGridColumnsAt, sanitizeMergedGrid } from "@/lib/articleBlockTypes";
import { cloneWithFreshIds, mergeBlocker, mergeBlocks, unmergeBlock } from "@/lib/articleBlockMerge";
import { ICON_LOGO_SIZE, parseImageSource } from "@/lib/entityImages";


// <button> عنصری «برچسب‌پذیر» است، پس <label> بدونِ for اولین دکمه‌ی داخلش را
// برچسب می‌زند و مرورگر هاور و کلیکِ کلِ ناحیه را به همان دکمه می‌فرستد. فیلدِ
// متنِ غنی یک نوارِ دکمه دارد (اولینش «پررنگ») و ناحیه‌ی ویرایشش contentEditable
// است که اصلاً برچسب‌پذیر نیست — پس باید در یک wrapper ساده بنشیند.
// همین دلیل برای هر فیلدِ چندکنترلی صادق است، پس فهرست برعکس شده: فقط نوع‌هایی
// که دقیقاً *یک* کنترل دارند <label> می‌گیرند. فهرستِ قبلی («این‌ها div باشند»)
// faq را جا انداخته بود و هر کلیک روی ناحیه‌ی پاسخ به کادرِ پرسش می‌رفت؛ همان دام
// کلیک روی چیپِ محصول را به دکمه‌ی حذفِ اولین چیپ و کلیک روی پیش‌نمایشِ تصویر را
// به انتخابگرِ فایل می‌فرستاد. نوعِ تازه به‌طورِ پیش‌فرض div است، یعنی امن.
const SINGLE_CONTROL_KINDS = ["text", "url", "number", "select", "textarea", "html", "fontSize", "imageHeight"];
const fieldWrapper = (kind) => (SINGLE_CONTROL_KINDS.includes(kind) ? "label" : "div");
// این نوع‌ها کلِ data را می‌خوانند و وصله‌ی چندکلیدی برمی‌گردانند.
const WHOLE_DATA_KINDS = ["table", "imageList"];
const PATCH_KINDS = ["table", "image", "imageList"];

// پهنای هر فیلد در ردیفش، از روی نوعش. فیلدهای کوتاه (انتخاب، عدد) جای یک متنِ
// بلند را نمی‌گیرند؛ ویرایشگرهای چندکنترلی همیشه تمام‌عرض‌اند. ردیف flex-wrap است،
// نه گریدِ نقطه‌شکن‌دار: کارت‌ها تودرتو و با پهنای متفاوت می‌آیند (داخلِ ادغام، روی
// تصویر، در مودالِ پیش‌نمایش)، و wrap با پهنای *واقعیِ* همان کارت می‌شکند.
const SHORT_KINDS = ["select", "number", "fontSize", "checkbox", "imageHeight"];
const INLINE_KINDS = ["text", "url"];
function fieldWidth(kind, alone) {
  if (SHORT_KINDS.includes(kind)) return "min-w-0 grow basis-32 max-w-64";
  // متنِ غنی کنارِ یک کنترلِ کوتاه (سطحِ تیتر، نامِ گوینده) هم می‌نشیند. basis به
  // اندازه‌ی نوارِ ابزار است و grow-[6] جای خالی را به آن می‌دهد، نه به کنترلِ کوتاه،
  // تا نوارِ ابزار تا جای ممکن یک خط بماند.
  if (kind === "rich" && !alone) return "min-w-0 grow-[6] basis-[30rem]";
  if (INLINE_KINDS.includes(kind)) return `min-w-0 grow basis-44${alone ? " max-w-xl" : ""}`;
  return "w-full";
}

/** فیلدهای پشتِ‌سرِ‌همی که row یکسان دارند، یک ردیف. */
function fieldRows(fields) {
  const rows = [];
  for (const field of fields) {
    const last = rows.at(-1);
    if (field.row && last?.row === field.row) last.fields.push(field);
    else rows.push({ row: field.row, fields: [field] });
  }
  return rows;
}

// این نوع‌ها برای هر کنترلِ خودشان برچسب دارند؛ برچسبِ فیلد فقط برای صفحه‌خوان می‌ماند.
const SELF_LABELLED_KINDS = ["imageShade", "imageSliderSettings"];
// فیلدهایی که خودشان یک BlockEditor‌اند.
const NESTED_KINDS = ["mergedBlocks", "imageSliderBlocks"];
// برچسبِ کوچکِ بالای کنترل‌های داخلیِ یک فیلد. راهنماهای بلند در title می‌نشینند
// نه زیرِ کنترل، تا هر کنترل فقط یک خط جا بگیرد.
const smallLabel = "be-label";

/**
 * پاسخ همان ویرایشگرِ متنِ غنیِ پاراگراف است: متنِ ساده در answer می‌ماند (همان
 * چیزی که داده‌ی ساختاریافته‌ی FAQ گوگل می‌خواند) و نسخه‌ی قالب‌دار در answerHtml.
 * پرسش متنِ ساده می‌ماند — داخلِ <summary> می‌نشیند و پیوند آنجا با باز و بسته شدن
 * می‌جنگد.
 */
function FaqEditor({ value = [], onChange }) {
  const items = value.length ? value : [{ question: "", answer: "" }];
  const update = (index, patch) => onChange(items.map((item, i) => i === index ? { ...item, ...patch } : item));
  // فهرستی با خطِ جداکننده، نه یک قاب برای هر پرسش: شماره | پرسش | حذف، و پاسخ
  // زیرِ پرسش در همان ستون — ساختارِ پرسش و پاسخ بی‌قابِ اضافه خوانده می‌شود.
  return <div className="space-y-1.5">
    <ol className="divide-y divide-[var(--be-border)]">
      {items.map((item, index) => <li key={index} className="grid grid-cols-[1.25rem_minmax(0,1fr)_auto] items-start gap-x-2 gap-y-1.5 py-2.5 first:pt-0">
        <span className="mt-1.5 grid size-5 place-items-center rounded-full bg-[var(--be-well)] text-[10px] font-black text-[var(--be-muted)]">{(index + 1).toLocaleString("fa-IR")}</span>
        <input className={`${inputClass} font-semibold`} value={item.question} onChange={(e) => update(index, { question: e.target.value })} placeholder="پرسش" aria-label={`پرسش ${index + 1}`} />
        <button type="button" onClick={() => onChange(items.filter((_, i) => i !== index))} className="be-act be-act--danger" aria-label={`حذف پرسش ${index + 1}`} title="حذف پرسش"><FiTrash2 /></button>
        <div className="col-start-2 col-end-4 min-w-0">
          {/* چینشِ هر پاسخ مالِ خودِ همان پاسخ است (answerAlign)، نه style.alignِ بلوک. */}
          <RichTextField label={`پاسخ ${index + 1}`} value={{ text: item.answer, html: item.answerHtml }} onChange={({ text, html }) => update(index, { answer: text, answerHtml: html })} align={item.answerAlign} onAlign={(answerAlign) => update(index, { answerAlign })} aligns={FAQ_ANSWER_ALIGNS} />
        </div>
      </li>)}
    </ol>
    <button type="button" onClick={() => onChange([...items, { question: "", answer: "" }])} className="be-act text-[var(--color-primary)]"><FiPlus aria-hidden="true" />افزودن پرسش</button>
  </div>;
}

function TableEditor({ value, onChange }) {
  const headers = value?.headers?.length ? value.headers : ["ستون ۱", "ستون ۲"];
  const rows = value?.rows?.length ? value.rows : [["", ""]];
  const emit = (nextHeaders, nextRows) => onChange({ headers: nextHeaders, rows: nextRows });
  // شبکه‌ی کادرها بدونِ خطوطِ جدول: فاصله‌ی ۴px کافی است و سرستون‌ها پررنگ‌ترند.
  return <div className="space-y-1.5"><div className="overflow-x-auto"><table className="w-full border-separate border-spacing-1 text-xs"><thead><tr>{headers.map((header, col) => <th key={col} className="p-0 font-normal"><input className={`${inputClass} bg-[var(--be-well)] font-bold`} value={header} onChange={(e) => emit(headers.map((x, i) => i === col ? e.target.value : x), rows)} /></th>)}</tr></thead><tbody>{rows.map((row, rowIndex) => <tr key={rowIndex}>{headers.map((_, col) => <td key={col} className="p-0"><input className={inputClass} value={row[col] || ""} onChange={(e) => emit(headers, rows.map((r, i) => i === rowIndex ? headers.map((__, c) => c === col ? e.target.value : (r[c] || "")) : r))} /></td>)}</tr>)}</tbody></table></div><div className="flex gap-1"><button type="button" className="be-act text-[var(--color-primary)]" onClick={() => emit(headers, [...rows, headers.map(() => "")])}><FiPlus aria-hidden="true" />سطر</button><button type="button" className="be-act text-[var(--color-primary)]" onClick={() => emit([...headers, `ستون ${headers.length + 1}`], rows.map((row) => [...row, ""]))}><FiPlus aria-hidden="true" />ستون</button></div></div>;
}

// ابعادِ واقعیِ تصویر را کنارِ آدرس ذخیره می‌کند تا رندرِ عمومی بتواند پیش از
// بارگذاری، جای درست را رزرو کند و پرش چیدمان (CLS) رخ ندهد.
function ImageFieldWithSize({ value, onChange }) {
  const emit = (url) => {
    if (!url) return onChange({ url: "", width: undefined, height: undefined });
    const probe = new window.Image();
    probe.onload = () => onChange({ url, width: probe.naturalWidth || undefined, height: probe.naturalHeight || undefined });
    probe.onerror = () => onChange({ url, width: undefined, height: undefined });
    probe.src = url;
  };
  return <ImageUpload value={value || ""} onChange={emit} folder="articles" compact />;
}

// در ویرایشگر اسلاتِ خالی هم باید دیده شود، پس برخلافِ imageBlockItems چیزی
// فیلتر نمی‌شود. بلوکِ قدیمی (بدونِ images) به‌صورتِ یک آیتم خوانده می‌شود و
// تا ادمین به فهرست دست نزند، به همان شکلِ قدیمی باقی می‌ماند.
const editorImageItems = (data) => (Array.isArray(data?.images) && data.images.length
  ? data.images
  : [{ url: data?.url || "", alt: data?.alt || "", width: data?.width, height: data?.height }]);

function ImageListEditor({ data, onChange }) {
  // ابعادِ تصویر نامتقارن می‌رسد (پس از بارگذاریِ probe)؛ مبنای هر تغییر آخرین
  // داده است، نه closure کهنه — وگرنه متنِ تایپ‌شده در همان فاصله پاک می‌شد.
  const latest = useRef(data);
  useEffect(() => { latest.current = data; });
  const items = editorImageItems(data);
  const emit = (images) => onChange({ images, ...mirrorFirstImage(images.filter((image) => image.url)) });
  const update = (index, patch) => emit(editorImageItems(latest.current).map((item, i) => (i === index ? { ...item, ...patch } : item)));
  const remove = (index) => emit(editorImageItems(latest.current).filter((_, i) => i !== index));
  const add = () => emit([...editorImageItems(latest.current), { url: "", alt: "" }]);
  // تک‌تصویر (حالتِ رایج) سربرگ ندارد؛ از دو تصویر به بعد هر کدام شماره و دکمه‌ی
  // حذفِ خودش را می‌گیرد و با یک خط از بعدی جدا می‌شود — نه با قابِ جدا.
  const several = items.length > 1;
  return <div className="space-y-1.5">
    {items.map((item, index) => <div key={index} className={several ? "space-y-1.5 border-b border-[var(--be-border)] pb-2.5 last-of-type:border-b-0" : undefined}>
      {several ? <div className="flex items-center justify-between">
        <span className="be-label mb-0">تصویر {(index + 1).toLocaleString("fa-IR")}</span>
        <button type="button" onClick={() => remove(index)} className="be-act be-act--danger" aria-label={`حذف تصویر ${index + 1}`} title="حذف تصویر"><FiTrash2 /></button>
      </div> : null}
      {/* بارگذاری یک طرف، متنِ جایگزین و پیوند طرفِ دیگر؛ در جای تنگ زیرِ هم. */}
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <div className="min-w-0 grow basis-60">
          {/* ImageUpload پیش‌نمایش را فقط یک‌بار از value می‌خواند؛ key بر اساسِ آدرس
              باعث می‌شود پس از حذفِ یک تصویر، اسلاتِ جابه‌جاشده پیش‌نمایشِ درست را نشان دهد. */}
          <ImageFieldWithSize key={item.url || `empty-${index}`} value={item.url} onChange={(patch) => update(index, patch)} />
        </div>
        <div className="min-w-0 grow basis-60 space-y-1.5">
          <label className="block"><span className={smallLabel}>متن جایگزین</span><input value={item.alt || ""} onChange={(e) => update(index, { alt: e.target.value })} className={inputClass} /></label>
          <label className="block" title="در همین زبانه باز می‌شود"><span className={smallLabel}>پیوند (اختیاری)</span><input dir="ltr" value={item.href || ""} onChange={(e) => update(index, { href: e.target.value })} placeholder="/tennis/racket یا https://…" aria-invalid={normalizeImageHref(item.href) === null} className={inputClass} />
            {normalizeImageHref(item.href) === null ? <span role="alert" className="mt-1 block text-[11px] font-bold text-red-600">این پیوند معتبر نیست و ذخیره‌ی برند را رد می‌کند. آن را اصلاح یا پاک کنید.</span> : null}
          </label>
          {!item.url && item.href ? <p className="text-[11px] text-amber-600">تا تصویری بارگذاری نشود، پیوندِ این مورد ذخیره نمی‌شود.</p> : null}
        </div>
      </div>
    </div>)}
    <button type="button" onClick={add} disabled={items.length >= MAX_IMAGE_BLOCK_ITEMS} className="be-act text-[var(--color-primary)]"><FiPlus aria-hidden="true" />افزودن تصویر</button>
  </div>;
}

function ImageHeightField({ value, onChange }) {
  const hint = `${IMAGE_DISPLAY_HEIGHT.min.toLocaleString("fa-IR")} تا ${IMAGE_DISPLAY_HEIGHT.max.toLocaleString("fa-IR")} پیکسل. خالی = اندازه‌ی اصلیِ تصویر. در موبایل متناسب کوچک می‌شود.`;
  return <div className="flex items-center gap-2" title={hint}>
    <input type="number" min={IMAGE_DISPLAY_HEIGHT.min} max={IMAGE_DISPLAY_HEIGHT.max} step={10} value={value ?? ""} placeholder="خودکار" onChange={(e) => onChange(e.target.value === "" ? undefined : Number(e.target.value))} className="be-input w-28" />
    <span className="be-unit">px</span>
  </div>;
}

/**
 * اندازه و زمان‌بندیِ اسلایدرِ تصویر. ارتفاع *ثابت* است — همین است که نمی‌گذارد
 * اسلایدر با عوض‌شدنِ تصویر بالا و پایین بپرد؛ تصویرها با object-cover در همان
 * قاب جا می‌شوند. عرض از «ظاهر و چیدمان» خودِ بلوک می‌آید، مثلِ هر بلوکِ دیگر.
 */
function ImageSliderSettings({ block, onUpdate }) {
  const delay = Number(block.data?.delay) || IMAGE_SLIDER_DELAY.default;
  const height = Number(block.data?.height) || IMAGE_SLIDER_HEIGHT.default;
  const row = (label, hint, spec, current, key, unit) => <label className="block min-w-0 grow basis-64" title={hint}>
    <span className={smallLabel}>{label}</span>
    <div className="flex items-center gap-2">
      <input type="range" min={spec.min} max={spec.max} step={spec.step} value={current} onChange={(event) => onUpdate({ [key]: Number(event.target.value) })} className="h-1.5 min-w-0 flex-1 cursor-pointer accent-[var(--color-primary)]" />
      <input type="number" min={spec.min} max={spec.max} step={spec.step} value={current} onChange={(event) => onUpdate({ [key]: Number(event.target.value) })} className="be-input w-24 shrink-0" />
      <span className="be-unit">{unit}</span>
    </div>
  </label>;
  return <div className="flex flex-wrap items-start gap-x-6 gap-y-2">
    {row("ارتفاع اسلایدر", "همه‌ی تصویرها در همین ارتفاع برش می‌خورند، پس اسلایدر با عوض‌شدنِ اسلاید تغییرِ اندازه نمی‌دهد. عرضِ اسلایدر از «ظاهر و چیدمان» همین بلوک تنظیم می‌شود.", IMAGE_SLIDER_HEIGHT, height, "height", "پیکسل")}
    {row("مکث هر اسلاید", "زمانِ ماندنِ هر تصویر پیش از رفتن به بعدی.", IMAGE_SLIDER_DELAY, delay, "delay", "میلی‌ثانیه")}
  </div>;
}

const IMAGE_POSITION_LABELS = { top: "بالا", center: "وسط", bottom: "پایین" };

// Enter داخلِ ویرایشگر نباید فرمِ برند/سری را ثبت کند.
const keepEnter = (event) => { if (event.key === "Enter") event.preventDefault(); };

/** گزینه‌های کنارِ هم (رادیو)، فشرده. options: [[value, text, Icon?]] */
function Segmented({ label, value, options, onChange }) {
  return <div role="radiogroup" aria-label={label} className="be-seg">
    {options.map(([key, text, Icon]) => <button key={key} type="button" role="radio" aria-checked={value === key} onClick={() => onChange(key)} title={text} aria-label={Icon ? text : undefined}>
      {Icon ? <Icon aria-hidden="true" /> : text}
    </button>)}
  </div>;
}

/**
 * رنگ: انتخابگر + کادرِ هگز. مقدارِ نیمه‌تایپ‌شده («#ff») فقط در کادر می‌ماند و
 * ذخیره نمی‌شود؛ با ترکِ کادر به آخرین رنگِ معتبر برمی‌گردد.
 */
function ColorField({ label, value, onChange }) {
  const [draft, setDraft] = useState(null);
  const invalid = draft !== null && !normalizeHexColor(draft);
  return <div className="be-color" data-invalid={invalid ? "true" : undefined}>
    <input type="color" value={value} onChange={(e) => { setDraft(null); onChange(e.target.value); }} aria-label={`${label} — انتخابگر`} className="be-color-swatch" />
    <input dir="ltr" value={draft ?? value} maxLength={7} spellCheck={false} aria-label={`${label} — کدِ هگز`} aria-invalid={invalid}
      onChange={(e) => { setDraft(e.target.value); const hex = normalizeHexColor(e.target.value); if (hex) onChange(hex); }}
      onBlur={() => setDraft(null)} onKeyDown={keepEnter} className="be-color-hex" />
  </div>;
}

/** درصدِ ۰ تا ۱۰۰ با صفحه‌کلید. مقدارِ بیرونِ بازه یا غیرعددی ذخیره نمی‌شود. */
function PercentField({ label, value, onChange }) {
  const [draft, setDraft] = useState(null);
  const valid = (text) => /^\d{1,3}$/.test(text.trim()) && Number(text) <= IMAGE_SHADE.max;
  const invalid = draft !== null && !valid(draft);
  return <div className="be-percent" data-invalid={invalid ? "true" : undefined}>
    <input type="number" inputMode="numeric" min={IMAGE_SHADE.min} max={IMAGE_SHADE.max} step={IMAGE_SHADE.step} value={draft ?? value} aria-label={label} aria-invalid={invalid}
      onChange={(e) => { setDraft(e.target.value); if (valid(e.target.value)) onChange(Number(e.target.value)); }}
      onBlur={() => setDraft(null)} onKeyDown={keepEnter} />
    <span aria-hidden="true">٪</span>
  </div>;
}

/**
 * پیش‌نمایشِ زنده با *همان* imageShadeLayer که صفحه رندر می‌کند. تصویر contain است
 * تا جاهای شفاف یا خالی دیده شوند؛ شطرنجی زیرِ همه فقط «شفافیت» را نشان می‌دهد.
 */
function ShadePreview({ data }) {
  const image = imageBlockItems(data)[0]?.url;
  const layer = imageShadeLayer(data);
  return <div className="be-shade-preview" aria-hidden="true">
    <div className="absolute inset-0" style={layer?.layer === "below" ? { background: layer.background } : undefined} />
    {image ? <div className="absolute inset-0 bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${JSON.stringify(image)})` }} /> : null}
    {layer?.layer === "above" ? <div className="absolute inset-0" style={{ background: layer.background }} /> : null}
  </div>;
}

const SHADE_MODES = [["solid", "رنگِ ساده"], ["gradient", "گرادیان"]];
const SHADE_LAYERS = [["above", "روی تصویر"], ["below", "پشتِ تصویر"]];
const SHADE_DIRECTIONS = [["to-bottom", "بالا به پایین", FiArrowDown], ["to-top", "پایین به بالا", FiArrowUp], ["to-right", "چپ به راست", FiArrowRight], ["to-left", "راست به چپ", FiArrowLeft]];

/**
 * لایه‌ی رنگ (ساده یا گرادیان، روی یا پشتِ تصویر) و جای عمودیِ بلوک‌های روی
 * تصویر — تنظیماتِ خودِ *ظرف*. بلوک‌های رویی تنظیماتِ همیشگیِ خودشان را دارند.
 * هر کلید را جدا می‌نویسد؛ پاک‌سازیِ سرور پیش‌فرض‌ها را ذخیره نمی‌کند، پس تصویرِ
 * قدیمی تا ادمین به این بخش دست نزند همان داده را دارد.
 */
function ImageShadeField({ block, onUpdate, background = false }) {
  const settings = imageShadeSettings(block.data);
  const gradient = settings.mode === "gradient";
  const position = block.data?.contentPosition || "center";
  const group = (label, control) => <div className="min-w-0"><span className="be-label">{label}</span>{control}</div>;
  // background: همین کنترل‌ها به‌عنوانِ *زمینه‌ی* یک قاب (بلوکِ «آیکن و لوگو») — جای
  // لایه همیشه پشتِ تصویر است و بلوکِ رویی‌ای در کار نیست، پس آن دو کنترل نیستند.
  return <div className="space-y-2.5">
    <div className="flex flex-wrap items-end gap-x-4 gap-y-2.5">
      {group(background ? "نوعِ زمینه" : "لایه‌ی رنگ", <Segmented label={background ? "نوعِ زمینه" : "نوعِ لایه"} value={settings.mode} options={SHADE_MODES} onChange={(shadeMode) => onUpdate({ shadeMode })} />)}
      {background ? null : group("جای لایه", <Segmented label="جای لایه" value={settings.layer} options={SHADE_LAYERS} onChange={(shadeLayer) => onUpdate({ shadeLayer })} />)}
      {group(background ? "شدتِ رنگ" : "شدت", <PercentField label={background ? "شدتِ رنگِ زمینه (درصد) — ۰ یعنی بی‌زمینه" : "شدتِ لایه (درصد)"} value={settings.shade} onChange={(shade) => onUpdate({ shade })} />)}
      <div className="ms-auto"><ShadePreview data={background ? { ...block.data, shadeLayer: "below" } : block.data} /></div>
    </div>
    <div className="flex flex-wrap items-end gap-x-4 gap-y-2.5">
      {group(gradient ? "رنگِ اول" : "رنگ", <ColorField label={gradient ? "رنگِ اول" : "رنگ"} value={settings.color} onChange={(shadeColor) => onUpdate({ shadeColor })} />)}
      {gradient ? group("رنگِ دوم", <ColorField label="رنگِ دوم" value={settings.color2} onChange={(shadeColor2) => onUpdate({ shadeColor2 })} />) : null}
      {gradient ? group("جهت", <Segmented label="جهتِ گرادیان" value={settings.direction} options={SHADE_DIRECTIONS} onChange={(shadeDirection) => onUpdate({ shadeDirection })} />) : null}
      {background ? null : <label className="block min-w-0 grow basis-40 max-w-56" title="جای افقی، عرض و فاصله‌ی هر بلوک از «ظاهر و چیدمان» خودِ آن بلوک می‌آید.">
        <span className="be-label">جای عمودیِ بلوک‌های رویی</span>
        <select value={position} onChange={(e) => onUpdate({ contentPosition: e.target.value })} className={inputClass}>
          {Object.entries(IMAGE_POSITION_LABELS).map(([option, text]) => <option key={option} value={option}>{text}</option>)}
        </select>
      </label>}
    </div>
  </div>;
}

/**
 * تصاویرِ واقعیِ منبعِ انتخاب‌شده (ورزش، برند، سری، دسته) — entityImages در API، از
 * روی فیلدهای خودِ سند. انتخاب آدرس و برچسب را در بلوک می‌نویسد؛ alt نامِ منبع است.
 * حالت‌ها: بی‌منبع (راهنما)، در حالِ بارگذاری، بی‌تصویر، و فهرست.
 */
function EntityImageGrid({ block, onUpdate }) {
  const source = block.data?.source || "";
  const [state, setState] = useState({ source: null, items: [], loading: false, failed: false });
  useEffect(() => {
    if (!parseImageSource(source)) return undefined;
    const controller = new AbortController();
    Promise.resolve().then(() => setState({ source, items: [], loading: true, failed: false }));
    fetch(`/api/admin/article-cms/entities?type=entityImages&source=${encodeURIComponent(source)}`, { signal: controller.signal })
      .then((res) => res.json())
      .then((data) => setState({ source, items: data.items || [], loading: false, failed: false }))
      .catch((error) => { if (error.name !== "AbortError") setState({ source, items: [], loading: false, failed: true }); });
    return () => controller.abort();
  }, [source]);

  const current = block.data?.url || "";
  const selected = current ? <div className="be-well flex items-center gap-3 p-2">
    <span className="be-swatch-grid grid size-12 shrink-0 place-items-center overflow-hidden rounded-[var(--admin-radius)] border bg-white" style={{ borderColor: "var(--admin-border)" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={current} alt="" className="max-h-full max-w-full object-contain" />
    </span>
    <span className="min-w-0 text-xs"><strong className="block truncate">{block.data?.imageLabel || "تصویرِ انتخاب‌شده"}</strong><span className="text-gray-500">{block.data?.alt || ""}</span></span>
  </div> : null;

  if (!parseImageSource(source)) return <div className="space-y-2">{selected}<p className="text-xs text-gray-400">ابتدا یک ورزش، برند، سری یا دسته را جستجو و انتخاب کنید؛ تصاویرِ ثبت‌شده‌ی آن اینجا می‌آیند.</p></div>;
  const ready = state.source === source && !state.loading;
  return <div className="space-y-2">
    {selected}
    {!ready ? <p className="text-xs text-gray-400">در حالِ بارگذاریِ تصاویر…</p>
      : state.failed ? <p className="text-xs text-red-600">بارگذاریِ تصاویر انجام نشد.</p>
      : !state.items.length ? <p className="text-xs text-gray-400">برای این مورد هنوز هیچ تصویری (آیکن، لوگو، تصویر…) ثبت نشده است.</p>
      : <div role="listbox" aria-label="تصاویرِ این منبع" className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2">
        {state.items.map((item) => {
          const active = item.url === current;
          return <button
            key={item._id}
            type="button"
            role="option"
            aria-selected={active}
            onClick={() => onUpdate({ url: item.url, imageLabel: item.label, alt: item.entity || "" })}
            className={`group relative flex flex-col overflow-hidden rounded-[var(--admin-radius)] border bg-white text-right transition-shadow hover:shadow-md ${active ? "ring-2 ring-[var(--color-primary)]" : ""}`}
            style={{ borderColor: active ? "var(--color-primary)" : "var(--admin-border)" }}
          >
            <span className="be-swatch-grid grid aspect-square w-full place-items-center p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={item.url} alt="" loading="lazy" className="max-h-full max-w-full object-contain" />
            </span>
            <span className="truncate border-t px-2 py-1 text-[11px] font-bold text-gray-600" style={{ borderColor: "var(--admin-border)" }}>{item.label}</span>
            {active ? <FiCheck aria-hidden="true" className="absolute left-1.5 top-1.5 rounded-full bg-[var(--color-primary)] p-0.5 text-lg text-white" /> : null}
          </button>;
        })}
      </div>}
  </div>;
}

const ICON_SIZE_PRESETS = [["کوچک", 64], ["متوسط", 120], ["بزرگ", 200]];

/**
 * عرض و ارتفاعِ تصویرِ «آیکن و لوگو». پیش‌فرض «حفظِ نسبت» است: فقط عرض ذخیره می‌شود و
 * ارتفاع از خودِ تصویر می‌آید. با برداشتنِ آن، ارتفاع از نسبتِ واقعیِ تصویر شروع
 * می‌شود؛ تصویر در قابِ عرض×ارتفاع contain می‌ماند، پس هرگز کشیده نمی‌شود.
 */
function IconSizeField({ block, onUpdate }) {
  const width = block.data?.width ?? ICON_SIZE_DEFAULT;
  const height = block.data?.height ?? null;
  const keepRatio = height === null;
  const clamp = (value) => Math.min(ICON_LOGO_SIZE.max, Math.max(ICON_LOGO_SIZE.min, Math.round(Number(value) || ICON_LOGO_SIZE.min)));
  // ارتفاع از تنظیمات شروع می‌شود (همان مربعی که تا الان دیده می‌شد)، نه از ابعادِ
  // فایل — وگرنه دو بلوک با «همان تنظیم» به‌خاطرِ تصویرشان اندازه‌ی متفاوت می‌گرفتند.
  const unlock = () => onUpdate({ height: width });
  const number = (label, value, onChange, disabled = false) => <label className="block min-w-0 basis-28">
    <span className="be-label">{label}</span>
    <span className="flex items-center gap-1.5"><input type="number" min={ICON_LOGO_SIZE.min} max={ICON_LOGO_SIZE.max} value={value} disabled={disabled} onChange={(e) => e.target.value !== "" && onChange(clamp(e.target.value))} onKeyDown={keepEnter} className="be-input w-24 disabled:opacity-50" /><span className="be-unit">px</span></span>
  </label>;
  return <div className="flex flex-wrap items-end gap-x-4 gap-y-2.5">
    {number("عرض", width, (next) => onUpdate({ width: next }))}
    <label className="be-check" title="کادرِ مربع (ارتفاع = عرض). تصویر در هر حالت بی‌کشیدگی داخلِ کادر می‌نشیند؛ ابعادِ خودِ فایل اندازه‌ی بلوک را عوض نمی‌کند">
      <input type="checkbox" checked={keepRatio} onChange={(e) => (e.target.checked ? onUpdate({ height: null }) : unlock())} className="be-select" />حفظِ نسبت
    </label>
    {number("ارتفاع", keepRatio ? "" : height, (next) => onUpdate({ height: next }), keepRatio)}
    <div role="group" aria-label="اندازه‌های آماده" className="flex gap-1">
      {ICON_SIZE_PRESETS.map(([label, size]) => <button key={size} type="button" onClick={() => onUpdate({ width: size, ...(keepRatio ? {} : { height: size }) })} aria-pressed={width === size} className={`be-act ${width === size ? "text-[var(--color-primary)]" : ""}`}>{label}</button>)}
    </div>
  </div>;
}
const ICON_SIZE_DEFAULT = ICON_LOGO_SIZE.default;

/** رنگ سه‌حالته: تنظیم‌نشده (پیش‌فرضِ قالب) یا یک هگزِ مشخص. */
function ColorControl({ label, hint, value, onChange }) {
  return <div className="flex items-center gap-2">
    <input type="color" aria-label={label} value={value || "#aa4725"} onChange={(e) => onChange(e.target.value)} className="h-8 w-10 shrink-0 cursor-pointer border p-0.5" style={{ borderColor: "var(--admin-border)", borderRadius: "var(--admin-radius)" }} />
    <span className="text-[11px] text-gray-600">{label}{hint ? <em className="not-italic text-gray-400"> ({hint})</em> : null}</span>
    {value
      ? <button type="button" onClick={() => onChange(undefined)} className="mr-auto text-[11px] font-bold text-red-600">حذف رنگ</button>
      : <span className="mr-auto text-[11px] text-gray-400">پیش‌فرض</span>}
  </div>;
}

/**
 * دکمه‌ی «ظاهر و چیدمان بلوک». خودِ کنترل‌ها در BlockLayoutModal هستند — همان
 * مودالی که ویرایشگرِ پیش‌نمایش هم باز می‌کند، پس یک تنظیم در دو جا رفتار
 * متفاوتی ندارد. مودال فقط وقتی باز است mount می‌شود، پس وضعیتش هرگز کهنه نیست.
 */
function BlockStylePanel({ type, style, layout, onApply }) {
  const [open, setOpen] = useState(false);
  // شمارشِ تغییرها روی خودِ داده است، نه روی یک پرچمِ جدا، تا با «بازگشت به حالت
  // پیش‌فرض» خودبه‌خود صفر شود.
  const customised = Object.keys(style || {}).length + Object.keys(layout || {}).length;
  // در سربرگِ کارت می‌نشیند، نه یک ردیفِ تمام‌عرض در بدنه‌ی هر بلوک. در گوشی فقط
  // آیکن و شمارنده می‌ماند (نامش در aria-label و title).
  return <>
    <button type="button" onClick={() => setOpen(true)} aria-label="ظاهر و چیدمان بلوک" title="ظاهر و چیدمان بلوک" className="be-act">
      <FiDroplet aria-hidden="true" /><span className="hidden sm:inline">ظاهر</span>
      {customised ? <span className="rounded-full bg-[var(--color-primary-soft)] px-1.5 text-[10px] font-black leading-4 text-[var(--color-primary)]">{customised.toLocaleString("fa-IR")}</span> : null}
    </button>
    {open ? <BlockLayoutModal
      type={type}
      style={style}
      layout={layout}
      onApply={onApply}
      onClose={() => setOpen(false)}
    /> : null}
  </>;
}

const blockDomId = (id) => `article-block-${id}`;

/** DndContext فقط وقتی ساخته می‌شود که والد یکی نساخته باشد. */
function MaybeDndContext({ enabled, sensors, onDragEnd, children }) {
  if (!enabled) return children;
  return <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>{children}</DndContext>;
}

/**
 * فیلدهای محتوای یک بلوک. هم کارتِ ویرایشگر از آن استفاده می‌کند هم مودالِ
 * ویرایش در پیش‌نمایش — یعنی هر نوعِ بلوکی که اینجا کار می‌کند، آنجا هم بدونِ
 * کارِ اضافه کار می‌کند (از جمله بلوکِ ادغام‌شده، که فیلدش خودش یک BlockEditor است).
 */
export function BlockFields({ block, onUpdate, onStyle }) {
  const definition = ARTICLE_BLOCKS[block.type];
  const setAlign = (align) => {
    const next = { ...(block.style || {}) };
    if (align) next.align = align; else delete next.align;
    onStyle(Object.keys(next).length ? next : undefined);
  };
  // نوعِ حذف‌شده‌ای که جانشین ندارد (بلوک‌های پویا، اسلایدرِ کالکشن/دسته/ورزش): دیده
  // می‌شود تا ادمین بداند، و با ذخیره‌ی بعدی برداشته می‌شود — legacyArticleBlocks.js.
  if (LEGACY_BLOCK_TYPES.has(block.type)) return <p className="text-xs text-amber-700 text-center py-1">این نوع بلوک حذف شده است و با ذخیره‌ی بعدی از این سند برداشته می‌شود.</p>;
  if (!definition?.fields.length) return <p className="text-xs text-gray-400 text-center py-1">این بلوک تنظیمات دیگری ندارد.</p>;
  // برچسبِ تنها فیلدِ یک بلوک («متن پاراگراف»، «پرسش‌ها»، «کد HTML») همان عنوانِ
  // سربرگ را تکرار می‌کند، پس فقط برای صفحه‌خوان می‌ماند. برچسبِ بلوکِ ادغام‌شده
  // راهنماست، نه تکرار، و دیده می‌شود.
  const lone = definition.fields.length === 1;
  const hiddenLabel = (field) => SELF_LABELLED_KINDS.includes(field.kind) || (lone && field.kind !== "mergedBlocks");
  // متنِ غنی همیشه دو کلید است: متنِ ساده در field.key و نسخه‌ی قالب‌دار کنارش —
  // "html" برای متنِ اصلیِ بلوک (همان شکلِ قبلیِ تیتر/پاراگراف/نقل‌قول) یا htmlKey.
  const valueOf = (field) => {
    if (field.kind === "rich") return { text: block.data?.[field.key], html: block.data?.[field.htmlKey || "html"] };
    return WHOLE_DATA_KINDS.includes(field.kind) ? block.data : block.data?.[field.key];
  };
  const changeOf = (field) => (next) => {
    if (field.kind === "rich") return onUpdate({ [field.key]: next.text, [field.htmlKey || "html"]: next.html });
    // clears: فیلدهایی که به این یکی وابسته‌اند (سری‌های یک ورزش) با عوض‌شدنش خالی
    // می‌شوند — فقط وقتی مقدار واقعاً عوض شده، تا انتخابِ دوباره‌ی همان چیزی را نریزد.
    if (field.clears && String(next ?? "") !== String(block.data?.[field.key] ?? "")) {
      // فهرست → [] و انتخابِ تکی → null (null است که validator برای «هیچ» می‌پذیرد).
      // فیلدِ «خودکار» (allByDefault) با غیبتِ کلید خودکار است؛ [] یعنی «هیچ»، نه «همه».
      const emptied = (key) => (definition.fields.find((item) => item.key === key)?.allByDefault ? undefined : Array.isArray(block.data?.[key]) ? [] : null);
      return onUpdate({ [field.key]: next, ...Object.fromEntries(field.clears.map((key) => [key, emptied(key)])) });
    }
    return onUpdate(PATCH_KINDS.includes(field.kind) ? next : { [field.key]: next });
  };
  const rows = (fields) => fieldRows(fields).map(({ fields: row }) => <div key={row[0].key}>
    {row[0].section ? <p className="be-section">{row[0].section}</p> : null}
    <div className="flex flex-wrap items-start gap-x-3 gap-y-2.5">
      {row.map((field) => {
        const Wrapper = fieldWrapper(field.kind);
        // ویرایشگرِ تودرتو (ادغام، روی تصویر، اسلایدها) در چاهک می‌نشیند: یک سطحِ
        // خاکستری به‌جای قابِ دوم، و برچسبش عنوانِ همان چاهک است.
        return <Wrapper key={field.key} className={`block ${fieldWidth(field.kind, row.length === 1)}${NESTED_KINDS.includes(field.kind) ? " be-well" : ""}`}>
          <span className={hiddenLabel(field) ? "sr-only" : "be-label"}>{field.label}</span>
          <BlockField
            field={field}
            block={block}
            onUpdate={onUpdate}
            value={valueOf(field)}
            onChange={changeOf(field)}
            align={field.align === false ? undefined : block.style?.align}
            onAlign={field.align === false ? undefined : setAlign}
          />
        </Wrapper>;
      })}
    </div>
  </div>);
  // فیلدهای advanced با هم در یک «تنظیمات بیشتر»ِ بسته، جای آخرینشان: تصویر →
  // تصاویر، زیرنویس، [ارتفاع و لایه‌ی تیره]، بلوک‌های روی تصویر. نقطه یعنی چیزی
  // داخلش تنظیم شده، تا بسته بودن چیزی را پنهان نکند.
  const advanced = definition.fields.filter((field) => field.advanced);
  const last = definition.fields.findLastIndex((field) => field.advanced);
  const before = definition.fields.slice(0, last + 1).filter((field) => !field.advanced);
  const after = definition.fields.slice(last + 1);
  const customised = advanced.some((field) => {
    const value = field.kind === "imageShade" ? (block.data?.shade || block.data?.contentPosition) : block.data?.[field.key];
    return value !== undefined && value !== null && value !== "" && value !== false && value !== "none" && value !== definition.defaults?.[field.key];
  });
  return <div className="space-y-3">
    {rows(before)}
    {advanced.length ? <details className="be-more">
      <summary><FiSliders aria-hidden="true" />تنظیمات بیشتر{customised ? <span className="be-dot" title="تنظیم شده" /> : null}<FiChevronDown className="be-chevron" aria-hidden="true" /></summary>
      <div className="mt-2 space-y-3">{rows(advanced)}</div>
    </details> : null}
    {rows(after)}
  </div>;
}

function BlockField({ field, value, onChange, align, onAlign, block, onUpdate }) {
  if (field.kind === "rich") return <RichTextField value={value} onChange={onChange} align={align} onAlign={onAlign} singleLine={field.singleLine} />;
  if (field.kind === "textarea" || field.kind === "html") return <textarea dir={field.kind === "html" ? "ltr" : "rtl"} rows={field.kind === "html" ? 9 : 4} value={value || ""} onChange={(e) => onChange(e.target.value)} className={`${inputClass} ${field.kind === "html" ? "font-mono" : "font-sans"}`} />;
  if (field.kind === "select") return <select value={value || field.options[0]} onChange={(e) => onChange(e.target.value)} className={inputClass}>{field.options.map((option) => <option key={option} value={option}>{field.labels?.[option] || option}</option>)}</select>;
  // .be-check هم‌ارتفاعِ کادرهاست، تا تیک کنارِ کادرهای همان ردیف هم‌تراز بنشیند.
  if (field.kind === "checkbox") return <label className="be-check"><input type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} className="be-select" />فعال</label>;
  // اندازه‌ی متن به پیکسل، همان بازه و همان نرمال‌سازی متنِ غنی.
  if (field.kind === "fontSize") return <div className="flex items-center gap-2" title="پیکسل — خالی = اندازه‌ی پیش‌فرضِ دکمه"><input type="number" min={8} max={96} value={value ?? ""} placeholder="پیش‌فرض" onChange={(e) => onChange(e.target.value === "" ? undefined : Number(e.target.value))} className={`${inputClass} min-w-0`} /><span className="be-unit">px</span></div>;
  if (field.kind === "image") return <ImageFieldWithSize value={value} onChange={onChange} />;
  if (field.kind === "imageList") return <ImageListEditor data={value} onChange={onChange} />;
  if (field.kind === "imageHeight") return <ImageHeightField value={value} onChange={onChange} />;
  if (field.kind === "imageShade") return <ImageShadeField block={block} onUpdate={onUpdate} />;
  if (field.kind === "iconBackground") return <ImageShadeField block={block} onUpdate={onUpdate} background />;
  if (field.kind === "entityImages") return <EntityImageGrid block={block} onUpdate={onUpdate} />;
  if (field.kind === "iconSize") return <IconSizeField block={block} onUpdate={onUpdate} />;
  // فرزندانِ بلوکِ ادغام‌شده با همین ویرایشگر ویرایش می‌شوند — ادغامِ دوباره هم داخلش کار می‌کند.
  // برچسب و رنگِ دکمه‌ی افزودن از تعریفِ فیلد می‌آید («بلوک روی تصویر»، «افزودن
  // بلوک به ترکیب»)؛ کارِ دکمه همان است. ویرایشگرِ کلِ مقاله این‌ها را نمی‌گیرد.
  if (field.kind === "mergedBlocks") return <BlockEditor value={Array.isArray(value) ? value : []} onChange={onChange} addLabel={field.addLabel} addGroup={field.addGroup} />;
  // همان ویرایشگر، ولی کتابخانه‌اش فقط بلوکِ تصویر را نشان می‌دهد و «ادغام» ندارد:
  // تصویرهای اسلایدر همه‌ی توانایی‌های همیشگیِ بلوکِ تصویر را دارند.
  if (field.kind === "imageSliderBlocks") return <BlockEditor value={Array.isArray(value) ? value : []} onChange={onChange} allow={IMAGE_SLIDER_CHILD_TYPES} itemLabel="اسلاید" addLabel="افزودن اسلاید" />;
  if (field.kind === "imageSliderSettings") return <ImageSliderSettings block={block} onUpdate={onUpdate} />;
  // برچسبِ فیلد دیگر <label>ِ دورِ آن نیست، پس نامِ کادرِ جستجو را صریح می‌گیرد.
  // scope: جستجو به مقدارِ فیلدِ دیگری از همین بلوک محدود است (سری‌ها ← ورزش)؛ تا آن
  // خالی است، جستجو غیرفعال است و scopeHint می‌گوید چرا.
  if (field.kind === "entity" || field.kind === "entities") {
    const scope = field.scope ? block.data?.[field.scope] : undefined;
    return <ArticleEntityPicker type={field.entityType} value={value} onChange={onChange} multiple={field.kind === "entities"} label={field.label}
      params={field.scope ? { [field.scope]: scope || "" } : undefined} browse={field.browse} allByDefault={field.allByDefault} autoLabel={field.autoLabel} sortable={field.sortable} disabledHint={field.scope && !scope ? field.scopeHint : undefined} />;
  }
  if (field.kind === "faq") return <FaqEditor value={value} onChange={onChange} />;
  if (field.kind === "table") return <TableEditor value={value} onChange={onChange} />;
  return <input type={field.kind === "number" ? "number" : field.kind === "url" ? "url" : "text"} value={value ?? ""} onChange={(e) => onChange(field.kind === "number" ? Number(e.target.value) : e.target.value)} className={inputClass} />;
}

// شماره‌ی بلوک هم موقعیتِ فعلی را نشان می‌دهد هم میان‌بُرِ جابه‌جایی است؛ در
// مقاله‌ی بلند، کشیدنِ بلوک از موقعیتِ ۱۰۰ به ۳ عملاً شدنی نیست.
function MoveDialog({ index, total, onMove, onClose }) {
  const [target, setTarget] = useState(String(index + 1));
  const submit = (event) => {
    event.preventDefault();
    // رویدادِ React از پورتال هم در درختِ React بالا می‌رود؛ ویرایشگر داخلِ فرمِ
    // برند/سری است و بدونِ این، «انتقال» آن فرم را هم ثبت می‌کرد.
    event.stopPropagation();
    const position = Number(target);
    if (!Number.isInteger(position) || position < 1 || position > total) return;
    // onMove همان arrayMove است: شناسه‌ها دست‌نخورده می‌مانند و فقط ترتیب عوض می‌شود.
    onMove(index, position - 1);
    onClose();
  };
  return <AdminPortal><div className="fixed inset-0 z-[100] bg-black/30 flex items-center justify-center p-4" onMouseDown={onClose}>
    <form role="dialog" aria-modal="true" aria-label="جابجایی بلوک" onSubmit={submit} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }} onMouseDown={(e) => e.stopPropagation()} className="a-card w-full max-w-xs p-4 space-y-3 shadow-xl">
      <p className="text-sm">موقعیت فعلی: <strong>{index + 1}</strong> از {total}</p>
      <label className="block text-xs font-bold text-gray-600">انتقال به موقعیت
        <input autoFocus type="number" min={1} max={total} value={target} onChange={(e) => setTarget(e.target.value)} className={`${inputClass} mt-1.5`} />
      </label>
      <div className="flex gap-2">
        <button type="submit" className="flex-1 py-2 text-xs font-bold text-white bg-[var(--color-primary)]" style={{ borderRadius: "var(--admin-radius)" }}>انتقال</button>
        <button type="button" onClick={onClose} className="flex-1 py-2 text-xs font-bold border" style={{ borderColor: "var(--admin-border)", borderRadius: "var(--admin-radius)" }}>انصراف</button>
      </div>
    </form>
  </div></AdminPortal>;
}

const BREAKPOINT_LABELS = { desktop: "دسکتاپ", mobile: "موبایل" };

/**
 * شمای کوچکِ نتیجه در عرضِ مرجعِ هر breakpoint (همان فرمولِ رندر): ستون‌هایی که
 * واقعاً در دید هستند پررنگ، بقیه (اسلایدر) کم‌رنگ. کمینه‌ی عرض در محاسبه هست —
 * «۲ ستون» با کمینه‌ی ۳۰۰px در گوشی عملاً ۱ ستون است و پیش‌نمایش همین را نشان می‌دهد.
 */
function GridPreview({ breakpoint, settings, count }) {
  const fa = (value) => Math.round(value).toLocaleString("fa-IR");
  // فاصله‌ی مرجع همان چیزی است که ادمین تنظیم کرده (rem → px)، وگرنه شِما با
  // یک فاصله‌ی ثابت حساب می‌شد و با نتیجه‌ی واقعی نمی‌خواند.
  const reference = { ...MERGED_GRID_REFERENCE[breakpoint], gap: (settings.gap || 0) * 16 };
  const { columnWidth, visible, requiredWidth } = mergedGridColumnsAt(settings, reference);
  const columns = settings.fit ? settings.columns : Math.max(settings.columns, Math.ceil(count / settings.rows));
  const rows = Math.ceil(count / columns);
  const place = breakpoint === "mobile" ? `گوشیِ ${fa(reference.viewport)}px` : `عرضِ ${fa(reference.width)}px`;
  return <div className="space-y-1.5">
    <div className="overflow-hidden">
      <div className="grid gap-0.5" style={{ gridTemplateColumns: `repeat(${columns}, 14px)` }} aria-hidden="true">
        {Array.from({ length: count }, (_, index) => <span key={index} className={`h-3.5 rounded-sm ${index % columns < visible ? "bg-[var(--color-primary)]" : "bg-[var(--color-primary)]/25"}`} />)}
      </div>
    </div>
    <p className="text-[11px] text-gray-500">{settings.fit
      ? `${fa(settings.columns)} ستون × ${fa(rows)} ردیف — بدونِ اسکرولِ افقی`
      : `در ${place}: ${fa(visible)} ستونِ کامل در دید، هر ستون ≈ ${fa(columnWidth)}px${columns > visible ? "؛ بقیه با کشیدنِ افقی" : ""}`}</p>
    {!settings.fit && visible < settings.columns ? <p role="alert" className="text-[11px] font-bold leading-5 text-amber-700">
      {`با کمینه‌ی عرضِ ${fa(settings.minWidth)}px، ${fa(settings.columns)} ستون دست‌کم ${fa(requiredWidth)}px جا می‌خواهد؛ در ${place} فقط ${fa(visible)} ستون دیده می‌شود. کمینه‌ی عرض را کم کنید یا تعدادِ ستون را ${fa(visible)} بگذارید.`}
    </p> : null}
  </div>;
}

/**
 * تنظیماتِ چیدمانِ بلوکِ ادغام‌شده (data.grid)، جدا برای دسکتاپ و موبایل. در
 * مودال است تا جای دائمی در ویرایشگر نگیرد. «چیدمانِ ردیفیِ پیش‌فرض» grid را
 * برمی‌دارد و بلوک دقیقاً مثلِ قبل (یک ردیفِ افقی) رندر می‌شود.
 */
export function MergedLayoutModal({ grid, count, onApply, onClose }) {
  const [draft, setDraft] = useState(() => sanitizeMergedGrid(grid) || defaultMergedGrid(count));
  const set = (breakpoint, key, value) => setDraft((current) => ({ ...current, [breakpoint]: { ...current[breakpoint], [key]: value } }));
  const number = (breakpoint, key, disabled) => {
    const [min, max] = MERGED_GRID_LIMITS[key];
    // فاصله به rem است و اعشار می‌گیرد؛ ستون و ردیف عددِ صحیح‌اند.
    const step = key === "gap" ? MERGED_GRID_GAP_STEP : 1;
    return <input type="number" min={min} max={max} step={step} disabled={disabled} value={draft[breakpoint][key] ?? 0} onChange={(e) => set(breakpoint, key, e.target.value === "" ? min : Number(e.target.value))} className={`${inputClass} disabled:opacity-40`} />;
  };
  const apply = () => onApply(sanitizeMergedGrid(draft));
  return <AdminPortal><div className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-black/30 p-4 pt-[8vh]" onMouseDown={onClose}>
    <div role="dialog" aria-modal="true" aria-labelledby="merged-layout-title" onMouseDown={(e) => e.stopPropagation()}
      // داخلِ فرمِ برند/سری/مقاله است: Enter در یک کادر نباید آن فرم را ثبت کند؛
      // روی دکمه‌ها Enter همان کارِ خودِ دکمه را می‌کند.
      onKeyDown={(e) => { if (e.key === "Escape") onClose(); if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); apply(); } }}
      className="a-card w-full max-w-2xl space-y-4 p-5 shadow-xl">
      <div className="flex items-center justify-between">
        <h2 id="merged-layout-title" className="flex items-center gap-2 text-sm font-black"><FiGrid className="text-[var(--color-primary)]" />چیدمانِ بلوکِ ادغام‌شده ({count.toLocaleString("fa-IR")} بلوک)</h2>
        <button type="button" onClick={onClose} aria-label="بستن" className="p-1 text-gray-400 hover:text-gray-700"><FiX /></button>
      </div>
      <p className="text-[11px] leading-6 text-gray-500">هر بلوکِ داخلی یک خانه است. «هم‌اندازه‌ی صفحه» ستون‌ها را کوچک می‌کند تا همه جا شوند (بدونِ اسکرول). بدونِ آن، چیدمان همان‌طور می‌ماند و آنچه جا نشود با کشیدنِ افقی دیده می‌شود.</p>
      <div className="grid gap-4 md:grid-cols-2">
        {Object.keys(BREAKPOINT_LABELS).map((breakpoint) => {
          const settings = draft[breakpoint];
          return <fieldset key={breakpoint} className="space-y-3 border p-3" style={{ borderColor: "var(--admin-border)", borderRadius: "var(--admin-radius)" }}>
            <legend className="px-1 text-xs font-black">{BREAKPOINT_LABELS[breakpoint]}</legend>
            <label className="flex items-center gap-2 text-xs font-bold text-gray-700"><input type="checkbox" checked={settings.fit} onChange={(e) => set(breakpoint, "fit", e.target.checked)} className="size-4 accent-[var(--color-primary)]" />هم‌اندازه‌ی صفحه (بدونِ اسکرولِ افقی)</label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block"><span className="be-label">ستون</span>{number(breakpoint, "columns", false)}</label>
              <label className="block"><span className="be-label">ردیف</span>{number(breakpoint, "rows", settings.fit)}</label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="block"><span className="be-label">فاصله بین بلوک‌ها (rem)</span>{number(breakpoint, "gap", false)}</label>
              <label className="block"><span className="be-label">کمینه‌ی عرضِ ستون (px)</span>{number(breakpoint, "minWidth", settings.fit)}</label>
            </div>
            {settings.fit ? <p className="text-[10px] text-gray-400">در این حالت تعداد ردیف‌ها خودکار است.</p> : null}
            <GridPreview breakpoint={breakpoint} settings={sanitizeMergedGrid(draft)?.[breakpoint] || settings} count={count} />
          </fieldset>;
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t pt-3" style={{ borderColor: "var(--admin-border)" }}>
        <button type="button" onClick={apply} className="px-4 py-2 text-xs font-bold text-white bg-[var(--color-primary)]" style={{ borderRadius: "var(--admin-radius)" }}>اعمال</button>
        <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-bold border" style={{ borderColor: "var(--admin-border)", borderRadius: "var(--admin-radius)" }}>انصراف</button>
        <button type="button" onClick={() => onApply(undefined)} className="mr-auto text-[11px] font-bold text-gray-500 hover:text-red-600">بازگشت به چیدمانِ ردیفیِ پیش‌فرض</button>
      </div>
    </div>
  </div></AdminPortal>;
}

// خلاصه‌ی یک‌خطیِ بلوکِ بسته‌شده، تا بلوک‌ها بدونِ باز کردن از هم تشخیص داده شوند.
const plainText = (value) => String(value ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
function blockSummary(block) {
  const data = block.data || {};
  if (isMergedBlock(block)) return `${mergedChildren(block).length.toLocaleString("fa-IR")} بلوک`;
  const onImage = imageOverlayChildren(block).length;
  if (onImage) return `${onImage.toLocaleString("fa-IR")} بلوک روی تصویر`;
  const text = plainText(data.text || data.title || data.label || data.caption || data.question || data.author || data.html);
  if (text) return text.length > 80 ? `${text.slice(0, 80)}…` : text;
  const list = Object.values(data).find((item) => Array.isArray(item) && item.length);
  if (list) return `${list.length.toLocaleString("fa-IR")} ${block.type === "image" ? "تصویر" : "مورد"}`;
  if (data.url) return data.url.split("/").pop();
  return "";
}

/**
 * منوی «بیشتر» در سربرگِ کارت. هر کلیک روی یک گزینه، پس از کارِ خودِ گزینه منو را
 * می‌بندد (کلیک از دکمه به ظرفِ منو بالا می‌رود). Escape و کلیکِ بیرون هم می‌بندند.
 */
function MoreMenu({ children }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (event) => { if (!box.current?.contains(event.target)) setOpen(false); };
    const onKey = (event) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return <div ref={box} className="relative">
    <button type="button" onClick={() => setOpen((value) => !value)} aria-haspopup="menu" aria-expanded={open} className="be-act" aria-label="کارهای بیشتر" title="کارهای بیشتر"><FiMoreHorizontal /></button>
    {open ? <div role="menu" className="be-menu" onClick={() => setOpen(false)}>{children}</div> : null}
  </div>;
}

function SortableBlock({ block, index, total, onUpdate, onStyle, onAppearance, onRemove, onDuplicate, onCopy, onMove, selectable = false, selected = false, onSelect, onUnmerge, open = true, onToggle, itemLabel = null }) {
  const [gridOpen, setGridOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const definition = ARTICLE_BLOCKS[block.type];
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: block.id });
  const Icon = definition?.icon || FiMenu;
  // شناسه‌ی DOM از id پایدارِ بلوک ساخته می‌شود نه از اندیس — اندیس با هر درج و
  // جابه‌جایی عوض می‌شود. tabIndex هم هست تا بشود بعد از ساخت، فوکوس را واقعاً
  // داخلِ بلوکِ تازه برد (نه فقط اسکرول).
  // کارت عمداً overflow-hidden ندارد: هر لایه‌ی بازشوی داخلِ بلوک (نتایجِ جستجوی
  // محصول، فهرستِ اندازه‌ی قلم) absolute است و بیرونِ کارت باز می‌شود؛ با بریدن،
  // تقریباً کاملاً نامرئی و غیرقابلِ کلیک می‌شد. آکاردئون با رندرِ شرطی است نه
  // انیمیشنِ ارتفاع، پس به بریدن نیازی ندارد و فقط گردیِ گوشه‌ها لازم بود که
  // همان را خودِ header با border-radius: inherit می‌گیرد.
  // اسلایدهای اسلایدر همه «تصویر»اند؛ «اسلاید ۲» از «تصویر» گویاتر است.
  const title = itemLabel ? `${itemLabel} ${(index + 1).toLocaleString("fa-IR")}` : definition?.label || block.type;
  const summary = open ? "" : blockSummary(block);
  // ظاهر از admin-theme.css (.a-block-card / .be-*) می‌آید؛ رنگِ گروه فقط روی کاشیِ آیکن.
  return <section ref={setNodeRef} id={blockDomId(block.id)} tabIndex={-1} style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? .55 : 1 }} className="a-block-card outline-none" data-selected={selected ? "true" : undefined} data-block-group={BLOCK_GROUP_SLUGS[definition?.group] || "content"}>
    {/* flex-wrap: در کارتِ تنگ (تودرتو یا گوشی) دکمه‌ها به خطِ دوم می‌روند، نه بیرون از کارت. */}
    <header className="be-head" data-open={open ? "true" : "false"}>
      {/* بلوکِ ادغام‌شده هم مثلِ هر بلوکِ دیگری قابلِ انتخاب و ادغامِ دوباره است. */}
      {selectable ? <input type="checkbox" checked={selected} onChange={onSelect} title="انتخاب برای ادغام" aria-label={`انتخاب بلوک ${index + 1} برای ادغام`} className="be-select be-quiet mx-1 shrink-0" /> : null}
      {/* touch-none لازم است: بدونِ آن مرورگر لمسِ روی دستگیره را برای اسکرول
          برمی‌دارد و pointercancel می‌دهد؛ dnd-kit خودش این را ست نمی‌کند و
          همین علتِ نامطمئن بودنِ کشیدن در موبایل بود. */}
      <button type="button" {...attributes} {...listeners} className="be-grip shrink-0" aria-label="جابجایی بلوک" title="بکشید تا جابه‌جا شود"><FiMenu /></button>
      <button type="button" onClick={() => setMoveOpen(true)} className="be-index shrink-0" aria-label={`بلوک ${index + 1} از ${total} — تغییر موقعیت`} title="تغییر موقعیت">{index + 1}</button>
      {/* کلِ عنوان بلوک را باز و بسته می‌کند (آکاردئون)؛ بسته که باشد، خلاصه‌اش دیده می‌شود. */}
      <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={`${blockDomId(block.id)}-body`} className="flex min-w-0 grow basis-24 items-center gap-2 self-stretch rounded-[var(--be-radius-sm)] px-1 text-start focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]">
        <span className="be-icon" aria-hidden="true"><Icon /></span>
        <strong className="be-title truncate">{title}</strong>
        {summary ? <span className="be-summary min-w-0 truncate">{summary}</span> : null}
      </button>
      <div className="mr-auto flex max-w-full flex-wrap items-center justify-end gap-0.5">
        {/* کارهای پرتکرار ولی ثانوی: روی دسکتاپ آرام (با هاورِ کارت دیده می‌شوند)،
            روی گوشی داخلِ منوی «بیشتر» تا سربرگ یک خط بماند. اولِ گروه‌اند، پس جای
            خالی‌شان کنارِ عنوان است و دسته‌ی دکمه‌های همیشه‌پیدا فشرده می‌ماند. */}
        <button type="button" onClick={() => onMove(index, index - 1)} disabled={index === 0} className="be-act be-quiet hidden sm:inline-flex" aria-label="انتقال به بالا" title="انتقال به بالا"><FiChevronUp /></button>
        <button type="button" onClick={() => onMove(index, index + 1)} disabled={index === total - 1} className="be-act be-quiet hidden sm:inline-flex" aria-label="انتقال به پایین" title="انتقال به پایین"><FiChevronDown /></button>
        <button type="button" onClick={onDuplicate} className="be-act be-quiet hidden sm:inline-flex" aria-label="تکثیر بلوک" title="تکثیر در همین سند"><FiCopy /></button>
        <BlockStylePanel type={block.type} style={block.style} layout={block.layout} onApply={onAppearance} />
        {onUnmerge ? <button type="button" onClick={() => setGridOpen(true)} className="be-act" aria-label="تنظیمات چیدمان بلوک ادغام‌شده" title="چیدمانِ دسکتاپ و موبایل"><FiGrid /><span className="hidden sm:inline">چیدمان</span></button> : null}
        {onUnmerge ? <button type="button" onClick={onUnmerge} className="be-act" aria-label="جداسازی بلوک‌های ادغام‌شده" title="جداسازی"><FiScissors /><span className="hidden sm:inline">جداسازی</span></button> : null}
        <MoreMenu>
          <button type="button" role="menuitem" onClick={() => onMove(index, index - 1)} disabled={index === 0} className="be-menu-item sm:hidden"><FiChevronUp aria-hidden="true" />انتقال به بالا</button>
          <button type="button" role="menuitem" onClick={() => onMove(index, index + 1)} disabled={index === total - 1} className="be-menu-item sm:hidden"><FiChevronDown aria-hidden="true" />انتقال به پایین</button>
          <button type="button" role="menuitem" onClick={() => setMoveOpen(true)} className="be-menu-item"><FiMove aria-hidden="true" />انتقال به موقعیتِ دلخواه…</button>
          <button type="button" role="menuitem" onClick={onDuplicate} className="be-menu-item sm:hidden"><FiCopy aria-hidden="true" />تکثیر در همین سند</button>
          {/* تکثیر، بلوک را همین‌جا دوبرابر می‌کند؛ این یکی آن را برای *سندِ دیگر*
              برمی‌دارد — مقاله، بروشور یا مینی‌مقاله. */}
          {onCopy ? <button type="button" role="menuitem" onClick={onCopy} className="be-menu-item" aria-label="کپی بلوک برای سند دیگر"><FiShare2 aria-hidden="true" />کپی برای چسباندن در سندِ دیگر</button> : null}
        </MoreMenu>
        <span className="be-sep" aria-hidden="true" />
        <button type="button" onClick={onRemove} className="be-act be-act--danger" aria-label="حذف بلوک" title="حذف بلوک"><FiTrash2 /></button>
        <button type="button" onClick={onToggle} aria-expanded={open} className="be-act" aria-label="باز و بسته کردن" title={open ? "بستن" : "باز کردن"}>{open ? <FiChevronUp /> : <FiChevronDown />}</button>
      </div>
    </header>
    {open ? <div id={`${blockDomId(block.id)}-body`} className="be-body"><BlockFields block={block} onUpdate={onUpdate} onStyle={onStyle} /></div> : null}
    {moveOpen ? <MoveDialog index={index} total={total} onMove={onMove} onClose={() => setMoveOpen(false)} /> : null}
    {gridOpen ? <MergedLayoutModal grid={block.data?.grid} count={mergedChildren(block).length} onApply={(grid) => { onUpdate({ grid }); setGridOpen(false); }} onClose={() => setGridOpen(false)} /> : null}
  </section>;
}

export function BlockLibrary({ total, onAdd, onClose, allow = null, taken = [] }) {
  const [query, setQuery] = useState("");
  // موقعیتِ بلوکِ تازه، ۱-پایه. پیش‌فرض انتهای مقاله است ولی قابلِ ویرایش، تا
  // بتوان مثلاً مستقیم بینِ بلوکِ ۴ و ۵ بلوک ساخت — نه اینکه اول در انتها
  // ساخته و بعد دستی جابه‌جا شود.
  const [position, setPosition] = useState(String(total + 1));
  // بلوکِ once فقط یک‌بار: پس از افزودن از کتابخانه برداشته می‌شود.
  const groups = useMemo(() => BLOCK_GROUPS.map((group) => ({ group, blocks: Object.entries(ARTICLE_BLOCKS).filter(([type, item]) => !item.hidden && item.group === group && (!allow || allow.includes(type)) && !(item.once && taken.includes(type)) && matchesSearch(query, item.label)) })).filter((item) => item.blocks.length), [query, allow, taken]);
  useEffect(() => {
    const onKey = (event) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return <AdminPortal><div className="fixed inset-0 z-[100] bg-black/30 flex items-start justify-center p-4 pt-[10vh]" onMouseDown={onClose}><div role="dialog" aria-modal="true" aria-labelledby="block-library-title" className="w-full max-w-2xl max-h-[76vh] overflow-hidden a-card shadow-xl" onMouseDown={(e) => e.stopPropagation()}>
    <div className="flex items-center gap-3 p-4 border-b" style={{ borderColor: "var(--admin-border)" }}><FiSearch aria-hidden="true" className="text-gray-400" /><h2 id="block-library-title" className="sr-only">Block library</h2><input aria-label="Search blocks" autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="جستجوی نوع بلوک..." className="flex-1 outline-none text-sm" /><button type="button" onClick={onClose} aria-label="Close block library" className="rounded p-1 focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]"><FiX aria-hidden="true" /></button></div>
    <label className="flex flex-wrap items-center gap-2 px-4 py-2.5 border-b text-xs font-bold text-gray-600" style={{ borderColor: "var(--admin-border)" }}>
      <span>موقعیت بلوک جدید</span>
      <input type="number" min={1} max={total + 1} value={position} onChange={(e) => setPosition(e.target.value)} className="be-input w-20" />
      <span className="text-[11px] font-normal text-gray-400">از {total + 1} — بلوک‌های بعدی یک شماره جلو می‌روند.</span>
    </label>
    <div className="p-4 overflow-y-auto max-h-[65vh] space-y-5">{groups.map(({ group, blocks }) => <section key={group}><h3 className="text-[11px] font-black text-gray-400 mb-2">{group}</h3><div className="grid grid-cols-2 sm:grid-cols-3 gap-2">{blocks.map(([type, item]) => { const Icon = item.icon; return <button key={type} type="button" onClick={() => onAdd(type, position)} data-block-group={BLOCK_GROUP_SLUGS[item.group]} className="flex items-center gap-2.5 rounded-[var(--be-radius)] border border-[var(--be-border)] p-2.5 text-right transition-colors hover:border-[var(--be-border-strong)] hover:bg-[var(--be-well)] focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]"><span className="be-icon" aria-hidden="true"><Icon /></span><span className="text-xs font-bold">{item.label}</span></button>; })}</div></section>)}</div>
  </div></div></AdminPortal>;
}

/**
 * dnd=false یعنی «DndContext را والد می‌گذارد». مینی‌مقاله دو بخش دارد (بالا و
 * پایینِ صفحه) و کشیدنِ بلوک از یکی به دیگری فقط وقتی ممکن است که هر دو در *یک*
 * DndContext باشند؛ پس آنجا والد آن را می‌سازد و جابه‌جایی را خودش انجام می‌دهد.
 * پیش‌فرض true است، پس هر استفاده‌ی موجود دقیقاً مثلِ قبل کار می‌کند.
 *
 * allow فهرستِ نوع‌های مجاز است (اسلایدرِ تصویر فقط «تصویر» می‌پذیرد). با آن،
 * کتابخانه فقط همان‌ها را نشان می‌دهد و «ادغام» خاموش می‌شود — ادغام یک بلوکِ
 * merged می‌سازد که پاک‌سازیِ سرور از داخلِ اسلایدر دور می‌ریزد.
 */
export default function BlockEditor({ value = [], onChange, libraryOpen: openProp, onLibraryOpen, allow = null, dnd = true, addLabel = "افزودن بلوک", addGroup = null, itemLabel = null }) {
  // انتخاب برای ادغام؛ فقط شناسه‌هایی که هنوز در فهرست هستند حساب می‌شوند.
  const [selection, setSelection] = useState([]);
  const selectedIds = selection.filter((id) => value.some((block) => block.id === id));
  // یک صفحه چند ویرایشگر دارد (مقاله‌ی برند، هر دسته، بلوک‌های ادغام‌شده‌ی تودرتو)؛
  // فقط یکی در هر لحظه انتخاب دارد، وگرنه چند نوارِ ثابتِ پایین روی هم می‌افتادند.
  const editorId = useId();
  useEffect(() => {
    const onOtherSelection = (event) => { if (event.detail !== editorId) setSelection([]); };
    window.addEventListener("article-block-selection", onOtherSelection);
    return () => window.removeEventListener("article-block-selection", onOtherSelection);
  }, [editorId]);
  // محتوای کلیپ‌بورد؛ با رویدادِ خودمان (همین تب) و storage (تبِ دیگر) تازه می‌شود.
  const [clipboard, setClipboard] = useState(null);
  useEffect(() => {
    const sync = () => setClipboard(readBlockClipboard());
    sync();
    window.addEventListener(BLOCK_CLIPBOARD_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(BLOCK_CLIPBOARD_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  // بلوک‌های بسته (آکاردئون). بلوکِ تازه همیشه باز است چون شناسه‌اش اینجا نیست.
  const [collapsed, setCollapsed] = useState(() => new Set());
  const toggleOpen = (id) => setCollapsed((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const allCollapsed = value.length > 0 && value.every((block) => collapsed.has(block.id));
  const toggleSelected = (id) => {
    window.dispatchEvent(new CustomEvent("article-block-selection", { detail: editorId }));
    setSelection((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  };
  // کتابخانه‌ی بلوک از نوارِ شناورِ پایینِ ویرایشگرِ مقاله هم باز می‌شود؛ اگر
  // والد آن را کنترل نکند (مثلِ مینی‌مقاله‌ی برند) همان حالتِ داخلی کار می‌کند.
  const [ownOpen, setOwnOpen] = useState(false);
  const libraryOpen = onLibraryOpen ? openProp : ownOpen;
  const setLibraryOpen = onLibraryOpen || setOwnOpen;
  // به‌روزرسانیِ دادهٔ بلوک می‌تواند نامتقارن باشد (مثلاً پس از خواندنِ ابعادِ
  // تصویر)؛ در آن لحظه `value`ی بسته‌شده در closure کهنه است. مرجعِ زیر همیشه
  // آخرین آرایه را دارد تا ویرایشِ هم‌زمانِ فیلدهای دیگر بازنویسی نشود.
  const latest = useRef(value);
  useEffect(() => { latest.current = value; });
  // محتوای قدیمی همان لحظه به جانشینش تبدیل می‌شود (گالری → تصویر، محصولاتِ دست‌دوم
  // → اسلایدرِ محصولات، اسلایدرِ برند → نوارِ برندها)، تا ادمین بلوکِ واقعی را ویرایش
  // کند. بی‌جانشین‌ها (keepRemoved) می‌مانند و پیامِ حذف را نشان می‌دهند؛ چون پس از
  // تبدیل دیگر «قابلِ تبدیل» ای نمی‌ماند، این effect دوباره اجرا نمی‌شود.
  useEffect(() => {
    if (hasConvertibleLegacyBlocks(value)) onChange(upgradeLegacyBlocks(value, { keepRemoved: true }));
  }, [value, onChange]);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  // مقدارِ خالی کلید را کاملاً حذف می‌کند (نه اینکه شیءِ خالی بگذارد) تا بلوک
  // واقعاً به حالتِ «بدونِ استایل/چیدمان» برگردد و مثل قبل رندر شود.
  const setBlockKey = (id, key, value_) => setBlockKeys(id, { [key]: value_ });
  /**
   * چند کلید با *یک* به‌روزرسانی. دو فراخوانیِ پشتِ‌سرِ‌هم کار نمی‌کند: latest
   * در یک effect پر می‌شود، یعنی تا پیش از رندرِ بعدی هنوز آرایه‌ی قبلی است و
   * فراخوانیِ دوم، تغییرِ اولی را بی‌صدا دور می‌ریزد. «ظاهر و چیدمان» دقیقاً
   * همین است: هم style را عوض می‌کند هم layout را.
   */
  const setBlockKeys = (id, patch) => onChange(latest.current.map((item) => {
    if (item.id !== id) return item;
    const next = { ...item };
    for (const [key, value_] of Object.entries(patch)) {
      if (value_) next[key] = value_; else delete next[key];
    }
    return next;
  }));
  const move = (from, to) => { if (to < 0 || to >= value.length) return; onChange(arrayMove(value, from, to)); };
  // بلوکِ تازه ممکن است وسطِ مقاله درج شود، پس باید به خودِ عنصرِ رندرشده رفت.
  // شناسه در ref می‌ماند (نه state) تا رندرِ اضافه‌ای تحمیل نشود.
  const pendingScroll = useRef(null);
  const copy = (block) => {
    const label = ARTICLE_BLOCKS[block.type]?.label || block.type;
    if (copyBlockToClipboard(block, label)) toast.success(`«${label}» کپی شد — در هر سندِ دیگری می‌توانید بچسبانید.`);
  };

  /** شناسه‌ها در چسباندن تازه می‌شوند، پس چسباندن در همین سند هم بی‌خطر است. */
  const paste = () => {
    const block = takeBlockFromClipboard();
    if (!block) return;
    if (allow && !allow.includes(block.type)) {
      toast.error("این بلوک در اینجا پذیرفته نمی‌شود.");
      return;
    }
    pendingScroll.current = block.id;
    onChange(normalizeHeaderPosition([...latest.current, block]));
  };

  const add = (type, position) => {
    const block = createArticleBlock(type);
    pendingScroll.current = block.id;
    // هدر جای انتخابی ندارد: همیشه بالاترین بلوک است، چون صفحه هم همان‌جا
    // رندرش می‌کند (بالای بردکرامب، تمام‌عرض). سرور هم همین را تثبیت می‌کند.
    onChange(normalizeHeaderPosition(insertBlockAt(value, block, ARTICLE_BLOCKS[type]?.once ? 1 : position)));
    setLibraryOpen(false);
  };
  // پس از کامیتِ رندری که بلوکِ تازه در آن آمده اجرا می‌شود. اگر والد به‌روزرسانی
  // را عقب انداخته باشد و عنصر هنوز نباشد، شناسه نگه داشته می‌شود تا رندرِ بعدی
  // دوباره تلاش کند — بدونِ تایمر و بدونِ حدسِ زمان.
  useEffect(() => {
    const id = pendingScroll.current;
    if (!id) return;
    const node = document.getElementById(blockDomId(id));
    if (!node) return;
    pendingScroll.current = null;
    // preventScroll لازم است وگرنه پرشِ آنیِ فوکوس با اسکرولِ نرم می‌جنگد.
    node.focus({ preventScroll: true });
    // center یعنی بلوک وسطِ صفحه می‌نشیند، پس نوارِ شناورِ پایین رویش نمی‌افتد.
    node.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [value]);
  // بینِ کلیک و تأیید یک await هست، پس مبنای حذف آرایه‌ی تازه است نه closure کهنه.
  const remove = async (block) => {
    const label = ARTICLE_BLOCKS[block.type]?.label || block.type;
    if (!(await confirmDelete(`حذف بلوک «${label}»؟`, "محتوای این بلوک از ویرایشگر برداشته می‌شود."))) return;
    onChange(latest.current.filter((item) => item.id !== block.id));
  };
  const merge = () => {
    const next = mergeBlocks(latest.current, selectedIds);
    if (!next) return;
    setSelection([]);
    onChange(next);
  };
  // ادغام فقط جایی که خودِ بلوکِ ادغام‌شده مجاز است (اسلایدرِ تصویر نه؛ مقاله، متنِ
  // معرفی و بخشِ «بلوک‌های مقاله» ِ صفحات اطلاع‌رسانی بله).
  const canMerge = !allow || allow.includes("merged");
  const blocker = mergeBlocker(value, selectedIds);
  const blockerText = {
    few: "دست‌کم دو بلوکِ کنارِ هم را انتخاب کنید.",
    gap: "فقط بلوک‌های پشتِ‌سرِ‌هم (بدونِ فاصله) ادغام می‌شوند.",
    many: `حداکثر ${MAX_MERGED_CHILDREN.toLocaleString("fa-IR")} بلوک در یک ادغام.`,
  };
  // فاصله‌ی بینِ کارت‌ها ۱۰px: کارتِ سفید روی زمینه‌ی خاکستری و حلقه‌ی کارتِ فعال
  // مرز را معلوم می‌کنند؛ فاصله‌ی بیشتر فقط اسکرول اضافه می‌کرد.
  // data-selecting: وقتی چیزی برای ادغام انتخاب شده، تیکِ همه‌ی کارت‌ها دیده می‌شود.
  return <div className="space-y-2.5" data-selecting={selectedIds.length ? "true" : undefined}>
    {/* نوارِ ادغام به body می‌رود و به پایینِ صفحه ثابت می‌شود: کارتِ مینی‌مقاله
        backdrop-blur دارد و position:fixed را در خودش حبس می‌کرد. روی موبایل بالاتر
        می‌نشیند تا نوارِ شناورِ ویرایشگرِ مقاله (پایین-چپ) را نپوشاند. */}
    {selectedIds.length > 0 && canMerge ? <AdminPortal><div role="toolbar" aria-label="ادغام بلوک‌ها" className="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-50 mx-auto flex w-[calc(100%-2rem)] max-w-2xl flex-wrap items-center gap-2 border bg-white p-2.5 text-xs shadow-xl md:bottom-[calc(1rem+env(safe-area-inset-bottom))]" style={{ borderColor: "var(--color-primary)", borderRadius: "var(--admin-radius)" }}>
      <span className="font-bold">{selectedIds.length.toLocaleString("fa-IR")} بلوک انتخاب شده</span>
      <button type="button" onClick={merge} disabled={Boolean(blocker)} className="inline-flex items-center gap-1.5 px-3 py-1.5 font-bold text-white bg-[var(--color-primary)] disabled:cursor-not-allowed disabled:opacity-40" style={{ borderRadius: "var(--admin-radius)" }}><FiColumns />ادغام در یک بلوک</button>
      <button type="button" onClick={() => setSelection([])} className="px-2 py-1.5 font-bold text-gray-500 hover:text-red-600">لغو انتخاب</button>
      <span className="text-[11px] text-gray-500">{blocker ? blockerText[blocker] : "چیدمانِ بلوکِ ادغام‌شده از دکمه‌ی «چیدمان» روی خودش تنظیم می‌شود."}</span>
    </div></AdminPortal> : null}
    {value.length > 1 ? <div className="-mb-1 flex justify-end">
      <button type="button" onClick={() => setCollapsed(allCollapsed ? new Set() : new Set(value.map((block) => block.id)))} className="be-act">
        {allCollapsed ? <><FiChevronDown />باز کردنِ همه</> : <><FiChevronUp />بستنِ همه</>}
      </button>
    </div> : null}
    <MaybeDndContext enabled={dnd} sensors={sensors} onDragEnd={({ active, over }) => { if (!over || active.id === over.id) return; move(value.findIndex((item) => item.id === active.id), value.findIndex((item) => item.id === over.id)); }}>
      <SortableContext items={value.map((item) => item.id)} strategy={verticalListSortingStrategy}>{value.map((block, index) => <SortableBlock key={block.id} block={block} index={index} total={value.length} onUpdate={(patch) => onChange(latest.current.map((item) => item.id === block.id ? { ...item, data: { ...item.data, ...patch } } : item))} onStyle={(style) => setBlockKey(block.id, "style", style)} onAppearance={(next) => setBlockKeys(block.id, { style: next.style, layout: next.layout })} onRemove={() => remove(block)} onDuplicate={() => onChange([...value.slice(0, index + 1), cloneWithFreshIds(block), ...value.slice(index + 1)])} onCopy={() => copy(block)} onMove={move} open={!collapsed.has(block.id)} onToggle={() => toggleOpen(block.id)} selectable={canMerge} selected={selectedIds.includes(block.id)} onSelect={() => toggleSelected(block.id)} onUnmerge={isMergedBlock(block) ? () => onChange(unmergeBlock(latest.current, block.id)) : undefined} itemLabel={itemLabel} />)}</SortableContext>
    </MaybeDndContext>
    <div className="flex flex-wrap items-stretch gap-2">
      {/* addGroup رنگِ گروهِ یک بلوک را می‌گیرد (data-block-group → admin-theme.css)؛
          متن کمی تیره‌تر از رنگِ گروه است تا روی زمینه‌ی روشن خوانا بماند. */}
      {addGroup
        ? <button type="button" onClick={() => setLibraryOpen(true)} data-block-group={addGroup} className="be-add"><FiPlus /> {addLabel}</button>
        : <button type="button" onClick={() => setLibraryOpen(true)} className="be-add"><FiPlus /> {addLabel}</button>}
      {/* فقط وقتی چیزی برای چسباندن هست — دکمه‌ی همیشه‌خاموش چیزی را روشن نمی‌کند. */}
      {clipboard && (!allow || allow.includes(clipboard.block.type)) ? (
        <button type="button" onClick={paste} title={`چسباندنِ «${clipboard.label || clipboard.block.type}»`} className="be-add grow-0 px-4">
          <FiClipboard /> چسباندنِ «{clipboard.label || clipboard.block.type}»
        </button>
      ) : null}
    </div>
    {/* در ویرایشگرِ تودرتو دکمه‌ی افزودن خودش گویاست؛ راهنما فقط برای سندِ خالی. */}
    {value.length === 0 && !addGroup && !itemLabel ? <p className="text-center text-xs text-[var(--be-faint)]">برای شروع اولین بلوک را اضافه کنید.</p> : null}
    {libraryOpen ? <BlockLibrary total={value.length} onAdd={add} onClose={() => setLibraryOpen(false)} allow={allow} taken={value.map((block) => block.type)} /> : null}
  </div>;
}
