"use client";

import { useEffect, useState } from "react";
import { FiExternalLink, FiSave } from "react-icons/fi";
import AdminLoader from "@/components/admin/AdminLoader";
import Button from "@/components/admin/Button";
import { useAdminPermissions } from "@/components/admin/AdminPermissionProvider";
import { normalizeSitemapSettings } from "@/lib/seo/sitemapSettings";
import { showToast } from "@/lib/toast";
import { Card, requestJson, useLeaveGuard } from "./seoUi";

const API = "/api/admin/seo/sitemap";
const linesOf = (text) => text.split("\n").map((line) => line.trim()).filter(Boolean);

export default function SitemapSettings() {
  const { can } = useAdminPermissions();
  const canEdit = can("seo.technical");
  const [state, setState] = useState(null);
  const [disabled, setDisabled] = useState([]);
  const [excluded, setExcluded] = useState("");
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");

  const load = (data) => {
    setState(data);
    setDisabled(data.settings.disabledTypes);
    setExcluded(data.settings.excludedUrls.join("\n"));
  };
  useEffect(() => {
    requestJson(API).then(load).catch((err) => setLoadError(err.message));
  }, []);

  const draft = { disabledTypes: disabled, excludedUrls: linesOf(excluded) };
  const dirty = state && JSON.stringify(normalizeSitemapSettings(draft)) !== JSON.stringify(state.settings);
  useLeaveGuard(dirty);
  if (loadError) return <Card title="خطا" hint={loadError} />;
  if (!state) return <AdminLoader />;

  const dropped = draft.excludedUrls.length - normalizeSitemapSettings(draft).excludedUrls.length;
  const save = async () => {
    setSaving(true);
    try {
      load(await requestJson(API, { method: "PUT", body: { settings: draft, version: state.version } }));
      showToast.success("تنظیمات نقشه‌ی سایت ذخیره شد");
    } catch (err) {
      showToast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <Card
        title="نوع صفحه‌ها در نقشه‌ی سایت"
        hint="فقط صفحه‌های کنونیکال، قابلِ ایندکس و بدونِ ریدایرکت در sitemap.xml می‌آیند؛ اینجا می‌توانید یک نوع را کامل بردارید."
        actions={<a href="/sitemap.xml" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-black text-gray-500 hover:text-[var(--color-primary)]"><FiExternalLink /> /sitemap.xml</a>}
      >
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {state.types.map((type) => (
            <label key={type.key} className="flex items-center gap-2 rounded-xl border border-gray-100 px-3 py-2 text-sm font-bold text-gray-700">
              <input
                type="checkbox"
                checked={!disabled.includes(type.key)}
                disabled={!canEdit}
                onChange={(event) => setDisabled((prev) => (event.target.checked ? prev.filter((key) => key !== type.key) : [...prev, type.key]))}
              />
              {type.label}
            </label>
          ))}
        </div>
      </Card>
      <Card title="آدرس‌های حذف‌شده از نقشه‌ی سایت" hint="هر خط یک آدرس (کامل یا فقط مسیر). این صفحه‌ها سر جایشان می‌مانند؛ فقط در sitemap.xml نمی‌آیند.">
        <textarea
          className="min-h-48 w-full rounded-xl border-2 border-gray-100 bg-gray-50 p-3 font-mono text-sm text-gray-800 outline-none focus:border-[var(--color-primary)] focus:bg-white [direction:ltr] text-left"
          value={excluded}
          onChange={(event) => setExcluded(event.target.value)}
          disabled={!canEdit}
          spellCheck={false}
        />
        {dropped > 0 && <p className="text-xs font-bold text-amber-700">{dropped.toLocaleString("fa-IR")} خط آدرسِ این سایت نیست یا تکراری است و ذخیره نمی‌شود.</p>}
      </Card>
      {canEdit && <Button icon={<FiSave />} loading={saving} disabled={!dirty} onClick={save}>ذخیره</Button>}
    </div>
  );
}
