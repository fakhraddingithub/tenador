/** زیر نامِ خطی از سبد که دیگر خریدنی نیست (`inStock: false` از api/cart/products) */
export default function UnavailableNote({ item }) {
  if (item.inStock !== false) return null;
  const flowProduct = item.flowSelections?.find((sel) => sel.outOfStock);
  return (
    <p className="mb-2 inline-block rounded-md bg-red-50 px-2 py-1 text-xs font-bold text-red-600">
      {flowProduct ? `ناموجود: ${flowProduct.selectedProductName}` : "ناموجود"} — برای ادامه حذفش کنید
    </p>
  );
}
