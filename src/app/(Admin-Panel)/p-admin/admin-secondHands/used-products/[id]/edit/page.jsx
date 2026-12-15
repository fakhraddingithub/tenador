'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import UsedProductForm from '@/components/admin/UsedProductForm';
import AdminLoader from '@/components/admin/AdminLoader';
import SeoSettingsButton from "@/components/admin/seo/SeoSettingsButton";

export default function EditUsedProductPage() {
  const { id } = useParams();
  const [item, setItem] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/admin/used-products/${id}`)
      .then(r => r.json())
      .then(d => setItem(d.item))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <AdminLoader fullScreen />;
  if (!item) return <div className="flex items-center justify-center min-h-screen text-red-400">یافت نشد</div>;

  return (
    <>
      <div className="mx-auto mb-3 flex w-full max-w-4xl justify-end px-4 pt-4">
        <SeoSettingsButton type="usedProduct" id={id} />
      </div>
      <UsedProductForm initialData={item} />
    </>
  );
}