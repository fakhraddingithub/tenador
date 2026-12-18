"use client";

import { FiEye, FiEyeOff, FiLayers } from "react-icons/fi";
import Button from "@/components/admin/Button";
import BlockDocumentEditor from "@/components/admin/articles/BlockDocumentEditor";
import { HOME_CUSTOM_SECTION_BLOCK_TYPES, HOME_CUSTOM_SECTION_SLOTS } from "@/lib/homeCustomSections";

const BASE = "/p-admin/admin-home/custom-sections";
const slotLabel = (key) => HOME_CUSTOM_SECTION_SLOTS.find((slot) => slot.key === key)?.label || "";

/**
 * بلوک‌های یک سکشن کاستوم — همان BlockDocumentEditor ِ بروشور و مینی‌مقاله (همان
 * ویرایشگر، همان پیش‌نمایشِ قابلِ ویرایش). نام و جایگاه در فهرستِ سکشن‌ها عوض
 * می‌شوند؛ اینجا فقط بلوک‌ها و «نمایش در سایت».
 */
export default function HomeCustomSectionEditor({ id }) {
  return (
    <BlockDocumentEditor
      endpoint={`/api/admin/home-custom-sections/${id}`}
      title="سکشن کاستوم صفحه اصلی"
      subtitle="بلوک‌های این سکشن، در جایگاهی که در فهرستِ سکشن‌ها انتخاب کرده‌اید."
      icon={<FiLayers />}
      backHref={BASE}
      backLabel="بازگشت به سکشن‌ها"
      previewHref={`${BASE}/${id}/preview`}
      allow={HOME_CUSTOM_SECTION_BLOCK_TYPES}
      parse={(data) => ({ blocks: { blocks: Array.isArray(data?.blocks) ? data.blocks : [] }, meta: data?.section || null })}
      toBody={(blocks, meta) => ({ blocks: blocks.blocks, enabled: Boolean(meta?.enabled) })}
      actions={({ meta, save, saving }) => meta ? <>
        <span className="text-[11px] text-gray-500">«{meta.name}» · {slotLabel(meta.position)}</span>
        <Button
          variant="secondary"
          loading={saving}
          icon={meta.enabled ? <FiEyeOff /> : <FiEye />}
          onClick={() => save({ ...meta, enabled: !meta.enabled })}
        >{meta.enabled ? "غیرفعال کردن و ذخیره" : "ذخیره و نمایش در سایت"}</Button>
      </> : null}
      missingMessage="بارگذاری سکشن انجام نشد"
    />
  );
}
