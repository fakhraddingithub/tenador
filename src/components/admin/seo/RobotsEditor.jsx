"use client";

import { useEffect, useState } from "react";
import { FiExternalLink, FiRotateCcw, FiSave } from "react-icons/fi";
import AdminLoader from "@/components/admin/AdminLoader";
import Button from "@/components/admin/Button";
import { useAdminPermissions } from "@/components/admin/AdminPermissionProvider";
import { validateRobotsTxt } from "@/lib/seo/robotsTxt";
import { showToast } from "@/lib/toast";
import { Card, confirmAction, requestJson, useLeaveGuard } from "./seoUi";

const API = "/api/admin/seo/robots";

export default function RobotsEditor() {
  const { can } = useAdminPermissions();
  const canEdit = can("seo.technical");
  const [state, setState] = useState(null);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");

  const load = (data) => {
    setState(data);
    setText(data.text);
  };
  useEffect(() => {
    requestJson(API).then(load).catch((err) => setLoadError(err.message));
  }, []);

  const dirty = state && text !== state.text;
  useLeaveGuard(dirty);
  if (loadError) return <Card title="خطا" hint={loadError} />;
  if (!state) return <AdminLoader />;

  const check = validateRobotsTxt(text);
  const save = async () => {
    if (check.warnings.length && !(await confirmAction("ذخیره با هشدار؟", check.warnings.join("\n"), "بله، ذخیره کن"))) return;
    setSaving(true);
    try {
      load(await requestJson(API, { method: "PUT", body: { text, version: state.version } }));
      showToast.success("robots.txt ذخیره شد");
    } catch (err) {
      showToast.error(err.message);
    } finally {
      setSaving(false);
    }
  };
  const reset = async () => {
    if (!(await confirmAction("بازگردانی robots.txt پیش‌فرض؟", "متنِ فعلی پاک و robots.txt ِ پیش‌فرضِ سایت جایگزینش می‌شود.", "بله، بازگردانی کن"))) return;
    setSaving(true);
    try {
      load(await requestJson(API, { method: "DELETE" }));
      showToast.success("robots.txt پیش‌فرض برگشت");
    } catch (err) {
      showToast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card
        title="robots.txt"
        hint={state.isDefault ? "الان robots.txt ِ پیش‌فرضِ سایت سرو می‌شود." : "الان متنِ ذخیره‌شده در این پنل سرو می‌شود."}
        actions={<a href="/robots.txt" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-black text-gray-500 hover:text-[var(--color-primary)]"><FiExternalLink /> /robots.txt</a>}
      >
        <textarea
          className="min-h-96 w-full rounded-xl border-2 border-gray-100 bg-gray-50 p-3 font-mono text-sm text-gray-800 outline-none focus:border-[var(--color-primary)] focus:bg-white [direction:ltr] text-left"
          value={text}
          onChange={(event) => setText(event.target.value)}
          disabled={!canEdit}
          spellCheck={false}
        />
        {check.errors.map((message) => <p key={message} className="text-xs font-bold text-red-600">{message}</p>)}
        {check.warnings.map((message) => <p key={message} className="text-xs font-bold text-amber-700">{message}</p>)}
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <Button icon={<FiSave />} loading={saving} disabled={!dirty || check.errors.length > 0} onClick={save}>ذخیره</Button>
            <Button variant="secondary" icon={<FiRotateCcw />} disabled={saving || state.isDefault} onClick={reset}>بازگردانی پیش‌فرض</Button>
          </div>
        )}
      </Card>
      <Card title="پیش‌نمایش" hint="متنی که پس از ذخیره سرو می‌شود (فاصله‌های اضافه‌ی آخرِ خط حذف می‌شوند).">
        <pre className="min-h-96 overflow-auto whitespace-pre-wrap rounded-xl bg-gray-900 p-3 font-mono text-xs leading-6 text-gray-100 [direction:ltr] text-left">{check.text}</pre>
      </Card>
    </div>
  );
}
