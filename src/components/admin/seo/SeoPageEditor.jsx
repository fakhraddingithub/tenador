"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FiAlertTriangle, FiEdit3, FiExternalLink, FiRefreshCcw, FiSave, FiSearch } from "react-icons/fi";
import AdminLoader from "@/components/admin/AdminLoader";
import Button from "@/components/admin/Button";
import BlockEditor from "@/components/admin/articles/BlockEditor";
import { useAdminPermissions } from "@/components/admin/AdminPermissionProvider";
import { ARTICLE_BLOCK_TYPES } from "@/lib/articleBlockTypes";
import { SEO_LIMITS } from "@/lib/seo/seoFields";
import { showToast } from "@/lib/toast";
import { Card, FieldError, inputClass, ltrInputClass, requestJson, useLeaveGuard } from "./seoUi";

// بلوکِ «هدر» یک H1 است؛ صفحه H1 ِ خودش را دارد.
const INTRO_BLOCK_TYPES = ARTICLE_BLOCK_TYPES.filter((type) => type !== "header");
const FIELDS = ["title", "description", "h1", "h1Hidden", "focusKeyword", "canonical", "introBlocks", "imageAlts"];
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const fileName = (url) => {
  try {
    return decodeURIComponent(new URL(url, window.location.origin).pathname.split("/").pop() || "");
  } catch {
    return "";
  }
};

/** خروجیِ فعلیِ صفحه، از خودِ صفحه‌ی زنده (همان چیزی که گوگل می‌بیند). */
async function readLivePage(path, images) {
  const res = await fetch(path, { cache: "no-store", credentials: "omit" });
  const doc = new DOMParser().parseFromString(await res.text(), "text/html");
  const meta = (selector, attr = "content") => doc.querySelector(selector)?.getAttribute(attr)?.trim() || "";
  const imgs = [...doc.querySelectorAll("img")];
  const alts = {};
  for (const image of images) {
    const name = fileName(image.url);
    const hit = name && imgs.find((img) => `${img.getAttribute("src") || ""} ${img.getAttribute("srcset") || ""}`.includes(name));
    if (hit) alts[image.url] = hit.getAttribute("alt") ?? "";
  }
  return {
    status: res.status,
    title: doc.querySelector("title")?.textContent?.trim() || "",
    description: meta('meta[name="description"]'),
    canonical: meta('link[rel="canonical"]', "href"),
    robots: meta('meta[name="robots"]'),
    h1s: [...doc.querySelectorAll("h1")].map((h) => h.textContent.replace(/\s+/g, " ").trim()),
    alts,
  };
}

function Counter({ value, max }) {
  const length = (value || "").length;
  return <span className={`text-[11px] font-bold ${length > max ? "text-red-600" : "text-gray-400"}`}>{length.toLocaleString("fa-IR")} / {max.toLocaleString("fa-IR")}</span>;
}

function TextField({ label, hint, field, value, onChange, placeholder, error, disabled, multiline, ltr }) {
  const Tag = multiline ? "textarea" : "input";
  return (
    <label className="block">
      <span className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-gray-500">{label}</span>
        <Counter value={value} max={SEO_LIMITS[field]} />
      </span>
      <Tag
        className={`${ltr ? ltrInputClass : inputClass} ${multiline ? "min-h-24 resize-y" : ""}`}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
      {hint && <span className="mt-1 block text-[11px] font-bold leading-5 text-gray-400">{hint}</span>}
      <FieldError message={error} />
    </label>
  );
}

function GooglePreview({ title, url, description }) {
  const cut = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
  return (
    <div className="rounded-xl border border-gray-100 bg-gray-50 p-4">
      <p className="text-[11px] font-bold text-gray-400 [direction:ltr] text-left">{url}</p>
      <p className="mt-1 text-lg leading-7 text-[#1a0dab] [unicode-bidi:plaintext]">{cut(title || "—", 65)}</p>
      <p className="mt-1 text-sm leading-6 text-gray-600 [unicode-bidi:plaintext]">{cut(description || "—", 165)}</p>
    </div>
  );
}

function UrlSearch({ initial = "" }) {
  const router = useRouter();
  const [value, setValue] = useState(initial);
  return (
    <form
      className="flex flex-wrap gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (value.trim()) router.push(`/p-admin/seo/page?url=${encodeURIComponent(value.trim())}`);
      }}
    >
      <input className={`${ltrInputClass} flex-1 min-w-64`} value={value} onChange={(event) => setValue(event.target.value)} placeholder="https://tenador.com/tennis/racket" />
      <Button type="submit" icon={<FiSearch />}>جست‌وجوی صفحه</Button>
    </form>
  );
}

export { UrlSearch };

/** با key={url} سوار می‌شود: آدرسِ تازه = وضعیتِ تازه. */
export default function SeoPageEditor({ url }) {
  const { can } = useAdminPermissions();
  const canEdit = can("seo.edit");
  const [state, setState] = useState(null); // { page, seo, version }
  const [form, setForm] = useState(null);
  const [live, setLive] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [errors, setErrors] = useState({});
  const [stale, setStale] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const changed = form && state ? FIELDS.filter((field) => !same(form[field], state.seo[field])) : [];
  const dirty = changed.length > 0;
  useLeaveGuard(dirty);

  useEffect(() => {
    if (!url) return undefined;
    let cancelled = false;
    requestJson(`/api/admin/seo/resolve?url=${encodeURIComponent(url)}`)
      .then((data) => {
        if (cancelled) return;
        setState(data);
        setForm(data.seo);
        setErrors({});
        setStale(false);
        readLivePage(data.page.path, data.page.images).then((result) => !cancelled && setLive(result)).catch(() => !cancelled && setLive({ failed: true }));
      })
      .catch((err) => !cancelled && setLoadError(err.message));
    return () => {
      cancelled = true;
    };
  }, [url, reloadKey]);

  if (!url) return <Card title="جست‌وجوی صفحه" hint="آدرسِ هر صفحه‌ی سایت را وارد کنید (کامل یا فقط مسیر)."><UrlSearch /></Card>;
  if (loadError) {
    return (
      <Card title="این صفحه پیدا نشد" hint={loadError}>
        <UrlSearch initial={url} />
      </Card>
    );
  }
  if (!state || !form) return <AdminLoader />;

  const { page } = state;
  const set = (field) => (value) => setForm((prev) => ({ ...prev, [field]: value }));
  const liveTitle = live?.title || "";
  const liveDescription = live?.description || "";
  const altFor = (imageUrl) => form.imageAlts.find((item) => item.url === imageUrl);
  const setAlt = (imageUrl, patch) =>
    setForm((prev) => {
      const rest = prev.imageAlts.filter((item) => item.url !== imageUrl);
      const next = { url: imageUrl, alt: "", decorative: false, ...altFor(imageUrl), ...patch };
      if (next.decorative) next.alt = "";
      return { ...prev, imageAlts: next.alt || next.decorative ? [...rest, next] : rest };
    });

  const save = async () => {
    setSaving(true);
    setErrors({});
    try {
      const seo = Object.fromEntries(changed.map((field) => [field, form[field]]));
      const data = await requestJson("/api/admin/seo/page", { method: "PUT", body: { url: page.path, version: state.version, seo } });
      setState(data);
      setForm(data.seo);
      showToast.success("تنظیمات سئو ذخیره شد");
      readLivePage(data.page.path, data.page.images).then(setLive).catch(() => {});
    } catch (err) {
      if (err.status === 409) setStale(true);
      if (err.data?.errors) setErrors(err.data.errors);
      showToast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const h1Count = live?.h1s?.length ?? null;
  const pageHref = page.path;

  return (
    <div className="space-y-5 pb-24">
      <Card
        title={page.label || page.path}
        hint={`${page.kindLabel} · ${page.path}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <a href={pageHref} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-xl border border-gray-200 px-3 py-2 text-xs font-black text-gray-600 hover:text-[var(--color-primary)]">
              <FiExternalLink /> باز کردن صفحه
            </a>
            {page.editHref && (
              <Link href={page.editHref} className="inline-flex items-center gap-1 rounded-xl border border-gray-200 px-3 py-2 text-xs font-black text-gray-600 hover:text-[var(--color-primary)]">
                <FiEdit3 /> ویرایش {page.kindLabel}
              </Link>
            )}
          </div>
        }
      >
        <UrlSearch initial={page.url} />
        {stale && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 p-3 text-sm font-bold text-amber-800">
            <span><FiAlertTriangle className="inline" /> این صفحه از وقتی باز کردید جای دیگری تغییر کرده است. برای جلوگیری از پاک شدنِ آن تغییر، دوباره بارگذاری کنید.</span>
            <Button variant="secondary" icon={<FiRefreshCcw />} onClick={() => { setState(null); setLive(null); setReloadKey((key) => key + 1); }}>بارگذاری دوباره</Button>
          </div>
        )}
        {live && !live.failed && live.robots.includes("noindex") && (
          <p className="rounded-xl bg-amber-50 p-3 text-xs font-bold text-amber-800">این صفحه در حال حاضر noindex است و در گوگل نمایش داده نمی‌شود.</p>
        )}
      </Card>

      <Card title="پیش‌نمایش در نتایج گوگل" hint="خانه‌ی خالی یعنی همان خروجیِ فعلیِ صفحه (متنِ کم‌رنگ در هر فیلد).">
        <GooglePreview title={form.title || liveTitle} url={page.url} description={form.description || liveDescription} />
      </Card>

      <Card title="عنوان، توضیحات و H1">
        <TextField label="عنوان سئو (Title)" field="title" value={form.title} onChange={set("title")} placeholder={liveTitle} error={errors.title} disabled={!canEdit} hint="دقیقاً همان‌طور که نوشته می‌شود در تگ title می‌نشیند. خالی = عنوانِ فعلیِ صفحه." />
        <TextField label="توضیحات متا (Meta Description)" field="description" value={form.description} onChange={set("description")} placeholder={liveDescription} error={errors.description} disabled={!canEdit} multiline hint="خالی = خلاصه‌ی فعلیِ صفحه؛ توضیحات هیچ‌وقت خالی نمی‌ماند." />
        <TextField label="H1" field="h1" value={form.h1} onChange={set("h1")} placeholder={live?.h1s?.[0] || ""} error={errors.h1} disabled={!canEdit} hint="تیترِ اصلیِ صفحه. خالی = تیترِ فعلی." />
        <label className="flex items-start gap-2 rounded-xl border border-gray-100 bg-gray-50 p-3 text-sm font-bold text-gray-700">
          <input type="checkbox" className="mt-1" checked={form.h1Hidden === true} disabled={!canEdit} onChange={(event) => set("h1Hidden")(event.target.checked)} />
          <span>
            H1 فقط در کدِ صفحه باشد (در ظاهرِ صفحه دیده نشود)
            <span className="mt-1 block text-xs font-medium leading-6 text-gray-500">
              تیترِ این صفحه از ظاهرِ آن برداشته می‌شود ولی H1 در HTML برای موتورهای جست‌وجو می‌ماند. فقط برای موارد خاص (مثل صفحه‌ی اصلی)؛ متنِ H1 ِ پنهان باید همان موضوعِ صفحه باشد، وگرنه گوگل ممکن است آن را متنِ پنهانِ گمراه‌کننده حساب کند.
            </span>
          </span>
        </label>
        <FieldError message={errors.h1Hidden} />
        {h1Count !== null && h1Count !== 1 && !live.failed && (
          <p className="text-xs font-bold text-amber-700"><FiAlertTriangle className="inline" /> این صفحه الان {h1Count.toLocaleString("fa-IR")} تیترِ H1 دارد{h1Count === 0 ? "؛ H1 ِ این نوع صفحه از محتوای خودش ساخته می‌شود (مثلاً بلوکِ هیرو در صفحه‌های محتوایی)." : "."}</p>
        )}
        <TextField label="کلمه‌ی کلیدی هدف (Focus Keyword)" field="focusKeyword" value={form.focusKeyword} onChange={set("focusKeyword")} error={errors.focusKeyword} disabled={!canEdit} hint="فقط برای پیگیریِ شما ذخیره می‌شود و در صفحه یا کدِ HTML نمایش داده نمی‌شود." />
      </Card>

      <Card title="کنونیکال" hint="اختیاری. یک آدرسِ کامل https از همین سایت که صفحه‌ای عمومی، بدون noindex و بدون ریدایرکت باشد.">
        <TextField label="آدرس کنونیکال" field="canonical" value={form.canonical} onChange={set("canonical")} placeholder={live?.canonical || ""} error={errors.canonical} disabled={!canEdit} ltr />
      </Card>

      {page.images.length > 0 && (
        <Card title="متن جایگزینِ تصاویر (alt)" hint="خالی = alt ِ فعلی. تصویرِ «تزئینی» alt ِ خالی می‌گیرد تا صفحه‌خوان‌ها از آن بگذرند.">
          <div className="divide-y divide-gray-100">
            {page.images.map((image) => {
              const entry = altFor(image.url);
              return (
                <div key={image.url} className="flex flex-wrap items-center gap-3 py-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={image.url} alt="" className="h-16 w-16 shrink-0 rounded-lg bg-gray-50 object-contain" />
                  <div className="min-w-56 flex-1">
                    <span className="mb-1 block text-xs font-bold text-gray-500">{image.label}</span>
                    <input
                      className={inputClass}
                      value={entry?.alt || ""}
                      placeholder={entry?.decorative ? "تزئینی (alt خالی)" : live?.alts?.[image.url] ?? ""}
                      maxLength={SEO_LIMITS.alt}
                      disabled={!canEdit || entry?.decorative}
                      onChange={(event) => setAlt(image.url, { alt: event.target.value })}
                    />
                  </div>
                  {page.store.type !== "article" && (
                    <label className="flex items-center gap-2 text-xs font-bold text-gray-600">
                      <input type="checkbox" checked={Boolean(entry?.decorative)} disabled={!canEdit} onChange={(event) => setAlt(image.url, { decorative: event.target.checked })} />
                      تزئینی
                    </label>
                  )}
                </div>
              );
            })}
          </div>
          <FieldError message={errors.imageAlts} />
        </Card>
      )}

      {page.hasIntro && (
        <Card title="متن معرفیِ صفحه" hint="زیرِ فهرستِ محصولات نمایش داده می‌شود. برای تیترها از بلوکِ «تیتر» (H2/H3) و برای لینک از ویرایشگرِ متن استفاده کنید.">
          {canEdit ? (
            <BlockEditor value={form.introBlocks} onChange={set("introBlocks")} allow={INTRO_BLOCK_TYPES} />
          ) : (
            <p className="text-xs font-bold text-gray-400">{form.introBlocks.length ? `${form.introBlocks.length.toLocaleString("fa-IR")} بلوک` : "متن معرفی ندارد."}</p>
          )}
          <FieldError message={errors.introBlocks} />
        </Card>
      )}

      {canEdit && (
        // پایین‌چپ، کنارِ دکمه‌ی دستیار (۵۶px در left-4)، نه زیرِ آن و نه زیرِ سایدبارِ سمتِ راست.
        <div className="fixed bottom-4 left-24 z-40 flex items-center gap-3 rounded-2xl border border-gray-200 bg-white px-4 py-3 shadow-lg" style={{ marginBottom: "env(safe-area-inset-bottom)" }}>
          <span className="text-xs font-bold text-gray-500">{dirty ? `${changed.length.toLocaleString("fa-IR")} تغییرِ ذخیره‌نشده` : "بدون تغییر"}</span>
          <Button icon={<FiSave />} loading={saving} disabled={!dirty || stale} onClick={save}>ذخیره</Button>
        </div>
      )}
    </div>
  );
}
