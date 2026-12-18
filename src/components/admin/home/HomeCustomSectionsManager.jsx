"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FiArrowDown, FiArrowRight, FiArrowUp, FiEdit3, FiEye, FiLayers, FiPlus, FiTrash2 } from "react-icons/fi";
import Button from "@/components/admin/Button";
import PageHeader from "@/components/admin/PageHeader";
import AdminLoader from "@/components/admin/AdminLoader";
import { useAdminPermissions } from "@/components/admin/AdminPermissionProvider";
import { showToast } from "@/lib/toast";
import { confirmDelete } from "@/lib/swal";
import { getApiErrorMessage } from "@/lib/apiClientError";
import { DEFAULT_HOME_CUSTOM_SECTION_SLOT, HOME_CUSTOM_SECTION_SLOTS } from "@/lib/homeCustomSections";

const API = "/api/admin/home-custom-sections";
const BASE = "/p-admin/admin-home/custom-sections";

async function request(url, options) {
  const response = await fetch(url, options && { ...options, headers: { "Content-Type": "application/json" } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(getApiErrorMessage(data, "عملیات انجام نشد"));
  return data;
}

const inputClass = "w-full border px-3 py-2 text-sm outline-none focus:border-[var(--color-primary)]";
const inputStyle = { borderColor: "var(--admin-border)", borderRadius: "var(--admin-radius)", background: "var(--admin-card)" };

function SlotSelect({ value, onChange, disabled }) {
  return (
    <select className={inputClass} style={inputStyle} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
      {HOME_CUSTOM_SECTION_SLOTS.map((slot) => <option key={slot.key} value={slot.key}>{slot.label}</option>)}
    </select>
  );
}

/** ردیفِ یک بخشِ ثابتِ صفحه اصلی در نقشه‌ی صفحه — فقط برای جهت‌یابی. */
function FixedRow({ name }) {
  return (
    <div className="border border-dashed px-4 py-2.5 text-xs font-bold" style={{ borderColor: "var(--admin-border)", borderRadius: "var(--admin-radius)", color: "var(--admin-text-muted)", background: "var(--admin-bg)" }}>
      {name} <span className="font-normal">(بخش ثابت)</span>
    </div>
  );
}

function SectionRow({ section, index, count, canEdit, busy, onPatch, onMove, onDelete }) {
  const [name, setName] = useState(section.name);
  const saveName = () => {
    const next = name.trim();
    if (next && next !== section.name) onPatch(section, { name: next });
    else setName(section.name);
  };

  return (
    <div className="border p-3 space-y-3" style={{ borderColor: "var(--color-primary)", borderRadius: "var(--admin-radius)", background: "var(--admin-card)" }}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex h-7 w-7 items-center justify-center text-[var(--color-primary)]" style={{ background: "var(--color-primary-soft)", borderRadius: "var(--admin-radius)" }}><FiLayers size={14} /></span>
        <input
          className={`${inputClass} max-w-xs font-bold`}
          style={inputStyle}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={saveName}
          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
          disabled={!canEdit || busy}
          aria-label="نام سکشن"
        />
        <span className="text-[11px]" style={{ color: "var(--admin-text-muted)" }}>
          {section.blockCount.toLocaleString("fa-IR")} بلوک
          {section.blockCount === 0 ? " — خالی است و روی سایت دیده نمی‌شود" : ""}
        </span>
        <span
          className="mr-auto text-[11px] font-bold px-2 py-0.5"
          style={{ borderRadius: 999, background: section.enabled ? "var(--color-primary-soft)" : "var(--admin-bg)", color: section.enabled ? "var(--color-primary)" : "var(--admin-text-muted)" }}
        >
          {section.enabled ? "نمایش در سایت" : "غیرفعال (پیش‌نویس)"}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="w-full sm:w-72">
          <SlotSelect value={section.position} onChange={(position) => onPatch(section, { position })} disabled={!canEdit || busy} />
        </div>
        <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
          <input type="checkbox" checked={section.enabled} onChange={(e) => onPatch(section, { enabled: e.target.checked })} disabled={!canEdit || busy} />
          نمایش در سایت
        </label>
        <div className="mr-auto flex flex-wrap items-center gap-1.5">
          {canEdit && count > 1 ? <>
            <Button size="sm" variant="ghost" icon={<FiArrowUp />} disabled={busy || index === 0} onClick={() => onMove(section, -1)} aria-label="بالاتر" />
            <Button size="sm" variant="ghost" icon={<FiArrowDown />} disabled={busy || index === count - 1} onClick={() => onMove(section, 1)} aria-label="پایین‌تر" />
          </> : null}
          <a href={`${BASE}/${section._id}/preview`} target="_blank" rel="noopener noreferrer"><Button size="sm" variant="secondary" icon={<FiEye />}>پیش‌نمایش</Button></a>
          {canEdit ? <Link href={`${BASE}/${section._id}`}><Button size="sm" icon={<FiEdit3 />}>ویرایش بلوک‌ها</Button></Link> : null}
          {canEdit ? <Button size="sm" variant="danger" icon={<FiTrash2 />} disabled={busy} onClick={() => onDelete(section)} aria-label="حذف" /> : null}
        </div>
      </div>
    </div>
  );
}

/**
 * سکشن‌های کاستومِ صفحه اصلی — نقشه‌ی صفحه: بخش‌های ثابت به ترتیبِ واقعی، و هر
 * سکشن کاستوم در جایگاهی که انتخاب شده. محتوا در صفحه‌ی ویرایشگرِ خودش ساخته می‌شود.
 */
export default function HomeCustomSectionsManager() {
  const { can } = useAdminPermissions();
  const canEdit = can("homeCustomSections.edit");
  const [sections, setSections] = useState(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState({ name: "", position: DEFAULT_HOME_CUSTOM_SECTION_SLOT });

  const load = () => request(API).then((data) => setSections(data.sections)).catch((error) => {
    showToast.error(error.message);
    setSections([]);
  });
  useEffect(() => { load(); }, []);

  const run = async (task, message) => {
    setBusy(true);
    try {
      await task();
      if (message) showToast.success(message);
    } catch (error) {
      showToast.error(error.message);
    } finally {
      await load();
      setBusy(false);
    }
  };

  const create = (event) => {
    event.preventDefault();
    run(async () => {
      await request(API, { method: "POST", body: JSON.stringify(draft) });
      setDraft((current) => ({ ...current, name: "" }));
    }, "سکشن ساخته شد؛ حالا بلوک‌هایش را اضافه کنید");
  };

  const patch = (section, body) => run(
    () => request(`${API}/${section._id}`, { method: "PUT", body: JSON.stringify(body) }),
    "ذخیره شد",
  );

  const remove = async (section) => {
    if (!(await confirmDelete(`حذف «${section.name}»؟`, "سکشن و همه‌ی بلوک‌هایش حذف می‌شوند و قابل بازگشت نیست."))) return;
    run(() => request(`${API}/${section._id}`, { method: "DELETE" }), "سکشن حذف شد");
  };

  const move = (section, step) => {
    const list = sections.filter((item) => item.position === section.position);
    const from = list.findIndex((item) => item._id === section._id);
    const ids = list.map((item) => item._id);
    [ids[from], ids[from + step]] = [ids[from + step], ids[from]];
    run(() => request(API, { method: "PATCH", body: JSON.stringify({ ids }) }));
  };

  if (!sections) return <AdminLoader />;

  return (
    <div dir="rtl" className="max-w-4xl">
      <PageHeader
        title="سکشن‌های کاستوم صفحه اصلی"
        subtitle="سکشن‌هایی که با بلوک‌های مقاله می‌سازید و در هر جای صفحه اصلی می‌نشانید."
        icon={<FiLayers />}
        actions={<Link href="/p-admin/admin-pages?tab=home"><Button variant="secondary" icon={<FiArrowRight />}>بازگشت</Button></Link>}
      />

      {canEdit ? (
        <form onSubmit={create} className="a-card mb-6 flex flex-wrap items-end gap-3 p-4">
          <label className="min-w-48 flex-1 space-y-1 text-xs font-bold">
            <span>نام سکشن (فقط در پنل دیده می‌شود)</span>
            <input className={inputClass} style={inputStyle} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="مثلاً: معرفی کالکشن تابستانه" maxLength={120} />
          </label>
          <label className="w-full space-y-1 text-xs font-bold sm:w-72">
            <span>جایگاه در صفحه اصلی</span>
            <SlotSelect value={draft.position} onChange={(position) => setDraft({ ...draft, position })} />
          </label>
          <Button type="submit" icon={<FiPlus />} loading={busy} disabled={!draft.name.trim()}>ساخت سکشن</Button>
        </form>
      ) : null}

      <p className="mb-3 text-xs" style={{ color: "var(--admin-text-muted)" }}>
        ترتیبِ صفحه اصلی از بالا به پایین. سکشنِ تازه غیرفعال ساخته می‌شود؛ پس از افزودنِ بلوک‌ها «نمایش در سایت» را روشن کنید.
      </p>
      <div className="space-y-2">
        {HOME_CUSTOM_SECTION_SLOTS.map((slot) => {
          const list = sections.filter((section) => section.position === slot.key);
          return <div key={slot.key} className="space-y-2">
            {slot.after ? <FixedRow name={slot.after} /> : null}
            {list.map((section, index) => <SectionRow
              // نامِ ذخیره‌شده در key: بعد از ذخیره/بارگذاری ردیف با نامِ تازه از نو ساخته می‌شود.
              key={`${section._id}:${section.name}`}
              section={section}
              index={index}
              count={list.length}
              canEdit={canEdit}
              busy={busy}
              onPatch={patch}
              onMove={move}
              onDelete={remove}
            />)}
          </div>;
        })}
      </div>
    </div>
  );
}
