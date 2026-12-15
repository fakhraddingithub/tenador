"use client";

import { useEffect, useState } from "react";
import { FiEdit3, FiPlus, FiSave, FiTrash2, FiX } from "react-icons/fi";
import AdminLoader from "@/components/admin/AdminLoader";
import Button from "@/components/admin/Button";
import { useAdminPermissions } from "@/components/admin/AdminPermissionProvider";
import { confirmDelete } from "@/lib/swal";
import { showToast } from "@/lib/toast";
import { Card, FieldError, inputClass, ltrInputClass, requestJson } from "./seoUi";

const API = "/api/admin/seo/redirects";
const EMPTY = { source: "", destination: "", type: 301, active: true, note: "" };

export default function RedirectsManager() {
  const { can } = useAdminPermissions();
  const canEdit = can("seo.technical");
  const [rows, setRows] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [editingId, setEditingId] = useState(null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [filter, setFilter] = useState("");

  const reload = () => requestJson(API).then((data) => setRows(data.redirects)).catch((err) => setLoadError(err.message));
  useEffect(() => {
    reload();
  }, []);

  if (loadError) return <Card title="خطا" hint={loadError} />;
  if (!rows) return <AdminLoader />;

  const reset = () => {
    setForm(EMPTY);
    setEditingId(null);
    setErrors({});
  };
  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setErrors({});
    try {
      await requestJson(editingId ? `${API}/${editingId}` : API, { method: editingId ? "PATCH" : "POST", body: { ...form, type: Number(form.type) } });
      showToast.success(editingId ? "ریدایرکت ویرایش شد" : "ریدایرکت اضافه شد");
      reset();
      await reload();
    } catch (err) {
      setErrors(err.data?.errors || {});
      showToast.error(err.message);
    } finally {
      setSaving(false);
    }
  };
  const toggle = async (row) => {
    try {
      await requestJson(`${API}/${row._id}`, { method: "PATCH", body: { active: !row.active } });
      await reload();
    } catch (err) {
      showToast.error(err.message);
    }
  };
  const remove = async (row) => {
    if (!(await confirmDelete("حذف ریدایرکت؟", `${row.source} ← ${row.destination}`))) return;
    try {
      await requestJson(`${API}/${row._id}`, { method: "DELETE" });
      if (editingId === row._id) reset();
      await reload();
    } catch (err) {
      showToast.error(err.message);
    }
  };
  const shown = rows.filter((row) => !filter || `${row.source} ${row.destination}`.includes(filter));

  return (
    <div className="space-y-5">
      {canEdit && (
        <Card title={editingId ? "ویرایش ریدایرکت" : "ریدایرکت جدید"} hint="مبدأ یک مسیرِ همین سایت است؛ مقصد یک مسیر یا آدرسِ کاملِ https. ریدایرکتِ تکراری، به خودش، حلقه و زنجیره پذیرفته نمی‌شود. تغییرات حداکثر تا یک دقیقه روی سایت اعمال می‌شود.">
          <form className="grid gap-3 md:grid-cols-2" onSubmit={submit}>
            <label className="block">
              <span className="mb-1.5 block text-xs font-bold text-gray-500">از (مبدأ)</span>
              <input className={ltrInputClass} value={form.source} onChange={(event) => setForm({ ...form, source: event.target.value })} placeholder="/old-page" />
              <FieldError message={errors.source} />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-bold text-gray-500">به (مقصد)</span>
              <input className={ltrInputClass} value={form.destination} onChange={(event) => setForm({ ...form, destination: event.target.value })} placeholder="/new-page" />
              <FieldError message={errors.destination} />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-bold text-gray-500">نوع</span>
              <select className={inputClass} value={form.type} onChange={(event) => setForm({ ...form, type: Number(event.target.value) })}>
                <option value={301}>۳۰۱ — دائمی</option>
                <option value={302}>۳۰۲ — موقت</option>
              </select>
              <FieldError message={errors.type} />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-bold text-gray-500">یادداشت (اختیاری)</span>
              <input className={inputClass} value={form.note} maxLength={300} onChange={(event) => setForm({ ...form, note: event.target.value })} />
            </label>
            <label className="flex items-center gap-2 text-sm font-bold text-gray-700">
              <input type="checkbox" checked={form.active} onChange={(event) => setForm({ ...form, active: event.target.checked })} /> فعال
            </label>
            <div className="flex flex-wrap justify-end gap-2">
              {editingId && <Button type="button" variant="secondary" icon={<FiX />} onClick={reset}>انصراف</Button>}
              <Button type="submit" icon={editingId ? <FiSave /> : <FiPlus />} loading={saving}>{editingId ? "ذخیره" : "افزودن"}</Button>
            </div>
          </form>
        </Card>
      )}

      <Card title={`ریدایرکت‌ها (${rows.length.toLocaleString("fa-IR")})`}>
        <input className={inputClass} value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="جست‌وجو در مبدأ و مقصد" />
        {shown.length === 0 ? (
          <p className="py-6 text-center text-sm font-bold text-gray-400">ریدایرکتی نیست.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-right text-xs text-gray-400">
                  <th className="p-2">مبدأ</th><th className="p-2">مقصد</th><th className="p-2">نوع</th><th className="p-2">وضعیت</th><th className="p-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {shown.map((row) => (
                  <tr key={row._id} className={row.active ? "" : "opacity-50"}>
                    <td className="p-2 font-bold [direction:ltr] text-left" title={row.note}>{row.source}</td>
                    <td className="p-2 [direction:ltr] text-left">{row.destination}</td>
                    <td className="p-2 font-black">{row.type}</td>
                    <td className="p-2">
                      <label className="flex items-center gap-1 text-xs font-bold">
                        <input type="checkbox" checked={row.active} disabled={!canEdit} onChange={() => toggle(row)} /> {row.active ? "فعال" : "غیرفعال"}
                      </label>
                    </td>
                    <td className="p-2">
                      {canEdit && (
                        <span className="flex justify-end gap-1">
                          <button type="button" aria-label="ویرایش" className="rounded-lg p-2 text-gray-500 hover:text-[var(--color-primary)]" onClick={() => { setEditingId(row._id); setForm({ source: row.source, destination: row.destination, type: row.type, active: row.active, note: row.note }); setErrors({}); window.scrollTo({ top: 0, behavior: "smooth" }); }}><FiEdit3 /></button>
                          <button type="button" aria-label="حذف" className="rounded-lg p-2 text-gray-500 hover:text-red-600" onClick={() => remove(row)}><FiTrash2 /></button>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
