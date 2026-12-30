"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FiEdit3, FiExternalLink, FiEye, FiSave } from "react-icons/fi";
import AdminLoader from "@/components/admin/AdminLoader";
import Button from "@/components/admin/Button";
import ImageUpload from "@/components/admin/ImageUpload";
import { useAdminPermissions } from "@/components/admin/AdminPermissionProvider";
import { getApiErrorMessage } from "@/lib/apiClientError";
import { DISCOUNTS_PAGE_DEFAULT_TITLE, DISCOUNTS_PAGE_TITLE_MAX } from "@/lib/discountsPage";
import { showToast } from "@/lib/toast";

const API_URL = "/api/admin/discounts-page";
const MINI_ARTICLE_URL = "/p-admin/admin-pages/discounts/mini-article";
const count = (blocks) => (blocks.length ? `${blocks.length.toLocaleString("fa-IR")} بلوک` : "خالی");

/** تنظیماتِ /discounts: تصویر و عنوانِ هدر اینجا؛ مینی‌مقاله‌ها در ویرایشگرِ خودشان. */
export default function DiscountsPageManager() {
  const { can } = useAdminPermissions();
  const canEdit = can("discountsPage.edit");
  const [saved, setSaved] = useState(null);
  const [form, setForm] = useState({ title: "", image: "" });
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch(API_URL)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(getApiErrorMessage(data, "بارگذاری تنظیمات انجام نشد"));
        if (cancelled) return;
        setForm({ title: data.title, image: data.image });
        setSaved(data);
      })
      .catch((error) => !cancelled && setLoadError(error.message));
    return () => { cancelled = true; };
  }, []);

  // فرمِ خالی بعد از خطای بارگذاری نشان داده نمی‌شود: ذخیره‌اش تنظیماتِ موجود را پاک می‌کرد.
  if (loadError) return <p className="a-card max-w-3xl p-12 text-center text-sm font-bold text-red-500">{loadError}</p>;
  if (!saved) return <AdminLoader />;

  const dirty = form.title !== saved.title || form.image !== saved.image;

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const res = await fetch(API_URL, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(getApiErrorMessage(data, "ذخیره انجام نشد"));
      setForm({ title: data.title, image: data.image });
      setSaved(data);
      showToast.success("تنظیمات صفحه تخفیف‌ها ذخیره شد");
    } catch (error) {
      showToast.error(error.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-5" dir="rtl">
      <form onSubmit={handleSubmit} className="a-card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold">هدر صفحه</h2>
          <a href="/discounts" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--color-primary)]">
            <FiExternalLink aria-hidden="true" /> مشاهده صفحه
          </a>
        </div>
        <fieldset disabled={!canEdit || saving} className="space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-xs font-bold text-gray-500">عنوان</span>
            <input
              className="w-full rounded-[var(--admin-radius)] border bg-white px-3 py-2 text-sm outline-none focus:border-[var(--color-primary)]"
              style={{ borderColor: "var(--admin-border)" }}
              maxLength={DISCOUNTS_PAGE_TITLE_MAX}
              placeholder={DISCOUNTS_PAGE_DEFAULT_TITLE}
              value={form.title}
              onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
            />
            <span className="mt-1 block text-[11px] text-gray-400">
              خالی = «{DISCOUNTS_PAGE_DEFAULT_TITLE}». اگر در پنل سئو برای این صفحه H1 نوشته باشید، همان نمایش داده می‌شود.
            </span>
          </label>
          <ImageUpload
            label="تصویر هدر (خالی = تصویر اولین ورزش)"
            compact
            folder="discounts"
            value={form.image}
            onChange={(url) => setForm((prev) => ({ ...prev, image: url }))}
            onUploadingChange={setUploading}
          />
        </fieldset>
        {canEdit ? <Button type="submit" className="mt-4" loading={saving} disabled={!dirty || uploading} icon={<FiSave />}>ذخیره هدر</Button> : null}
      </form>

      <section className="a-card flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <h2 className="text-sm font-bold">مینی‌مقاله‌ها</h2>
          <p className="mt-1 text-xs text-gray-400">بالای محصولات: {count(saved.blocks)} · پایین محصولات: {count(saved.blocksBottom)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`${MINI_ARTICLE_URL}/preview`}><Button variant="secondary" icon={<FiEye />}>پیش‌نمایش</Button></Link>
          {canEdit ? <Link href={MINI_ARTICLE_URL}><Button icon={<FiEdit3 />}>ویرایش مینی‌مقاله‌ها</Button></Link> : null}
        </div>
      </section>
    </div>
  );
}
