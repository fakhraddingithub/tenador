// The product display status «ناموجود»: status mapping, list order, and that every
// storefront list and card still goes through the shared rule.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DISPLAY_STATUS_OPTIONS, displayStatusFields, displayStatusOf, outOfStockLast } from "../src/lib/outOfStock.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("each status round-trips; «ناموجود» stays visible on the site", () => {
  for (const { value } of DISPLAY_STATUS_OPTIONS) assert.equal(displayStatusOf(displayStatusFields(value)), value);
  assert.deepEqual(displayStatusFields("outOfStock"), { isActive: true, outOfStock: true });
  assert.equal(displayStatusOf({ isActive: true }), "active"); // products saved before the field
  assert.equal(displayStatusOf({ isActive: false, outOfStock: true }), "inactive");
});

test("outOfStockLast keeps the order inside both halves", () => {
  const list = [{ id: 1, outOfStock: true }, { id: 2 }, { id: 3, outOfStock: true }, { id: 4 }];
  assert.deepEqual(outOfStockLast(list).map((p) => p.id), [2, 4, 1, 3]);
  assert.deepEqual(outOfStockLast([]), []);
});

test("every storefront list uses the shared order", () => {
  for (const path of ["services/productListing.service.js", "services/brandGrouped.service.js", "services/serieGrouped.service.js", "src/app/api/product/route.js"]) {
    assert.match(read(path), /LISTING_SORT/, path);
  }
  for (const path of [
    "services/product.service.js", "services/relatedProducts.service.js", "services/iranStock.service.js",
    "services/eventProductResolver.js", "src/app/api/wishlist/route.js", "src/app/api/compare/search/route.js",
    "src/components/templates/products/ProductListClient.jsx", "src/components/features/articles/ArticleBlockRenderer.jsx",
  ]) assert.match(read(path), /outOfStockLast\(/, path);
  assert.match(read("services/productListing.service.js"), /"outOfStock"/); // the cards read it
});

test("both purchase buttons and the cart know the status", () => {
  for (const path of ["src/components/templates/product/ProductInfo.jsx", "src/components/modules/cart/QuickViewModal.jsx"]) {
    assert.match(read(path), /outOfStock=\{product\??\.outOfStock\}/, path);
  }
  assert.match(read("src/app/api/cart/products/route.js"), /inStock = !p\.outOfStock/);
});

test("only an out-of-stock product page gets «پیشنهادهای مشابه», right above the tabs", () => {
  assert.match(
    read("src/components/templates/product/ProductTemplate.jsx"),
    /<ProductClientSection[\s\S]*product\.outOfStock \? \([\s\S]*<SimilarSuggestions[^>]*\/>[\s\S]*\) : null\}[\s\S]*<ProductTabs/,
  );
});
