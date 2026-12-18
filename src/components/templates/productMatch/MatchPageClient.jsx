'use client';

import CategoryGrid from '@/components/templates/productMatch/CategoryGrid';
import PageH1 from '@/components/common/PageH1';

export default function MatchPageClient({ categories, h1 = 'محصولی را پیدا کنید که مناسب شماست', h1Hidden = false }) {
  return (
    <div className="min-h-screen bg-[var(--color-background)] font-sans text-[var(--color-text)]">
      <div className="max-w-5xl lg:max-w-7xl mx-auto px-4 py-10 sm:px-6 sm:py-16">
        <div className="text-center mb-10 space-y-3">
          <PageH1 hidden={h1Hidden} className="text-2xl leading-relaxed sm:text-4xl sm:leading-normal font-bold text-[var(--color-primary)]">{h1}</PageH1>
          <p className="text-neutral-500 max-w-2xl mx-auto leading-7">
            دسته‌بندی مورد نظرتان را انتخاب کنید، محصول فعلی خود را مشخص کنید و با تنظیم شاخص‌های
            فنی، نزدیک‌ترین محصولات به سلیقه خودتان را به‌صورت زنده پیدا کنید.
          </p>
        </div>

        {categories.length > 0 ? (
          <CategoryGrid categories={categories} />
        ) : (
          <div className="text-center py-16 text-neutral-500">
            در حال حاضر دسته‌بندی‌ای با شاخص‌های فنی کافی وجود ندارد.
          </div>
        )}
      </div>
    </div>
  );
}
