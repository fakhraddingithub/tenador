// فیلترهای /products و /ready-to-ship ↔ URL، و قاعده‌ی فیلترِ «مخاطب هدف».
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { register } from "node:module";
register("./aliasHooks.mjs", import.meta.url);
register("./listingFiltersHooks.mjs", import.meta.url);

const { readListingFilters, sortByDiscount, writeListingFilters } = await import("@/lib/listingUrlFilters");
const { targetAudienceListMatches } = await import("base/utils/targetAudience");

const filters = {
  sports: ["s1", "s2"], audiences: ["زنانه", "بچگانه"], categories: ["c1"], brands: ["b1"],
  series: ["r1"], conditions: ["used"], sort: "discount-desc", minPrice: 1000, maxPrice: 5000,
};

test("every filter survives a copied link", () => {
  const url = new URL("https://x.test/products?utm=a&page=3&sport=old");
  url.search = writeListingFilters(url.searchParams, filters, "blade 98").toString();
  const copied = new URL(url.href).searchParams;
  assert.deepEqual(readListingFilters(copied), filters);
  assert.equal(copied.get("q"), "blade 98");
  assert.equal(copied.get("utm"), "a"); // پارامترِ نامربوط دست نمی‌خورد
  assert.equal(copied.get("page"), null); // فیلترِ تازه = صفحه‌ی اول
});

test("clearing the filters clears the URL", () => {
  const params = writeListingFilters(new URLSearchParams("Color=قرمز"), filters, "x");
  writeListingFilters(params, { minPrice: 0, maxPrice: 0 }, "  ");
  assert.equal(params.toString(), new URLSearchParams("Color=قرمز").toString());
});

test("a hand-edited link never hides everything behind an invisible option", () => {
  const read = readListingFilters(new URLSearchParams(
    "targetAudience=یونی سکس&targetAudience=مردانه&targetAudience=مردانه&condition=broken&sort=price&minPrice=9&maxPrice=5&sport="));
  assert.deepEqual(read.audiences, ["مردانه"]);
  assert.deepEqual(read.conditions, []);
  assert.deepEqual(read.sports, []);
  assert.equal(read.sort, "");
  assert.deepEqual([read.minPrice, read.maxPrice], [5, 9]);
});

test("discount sort: by the card's percent, ties keep their order, sold-out products stay last", () => {
  const list = [["a", 10], ["b", 50], ["c", 10], ["d", 90, true], ["e", 30]].map(([id, discountPercent, outOfStock]) => ({ id, discountPercent, outOfStock }));
  const ids = (sort) => sortByDiscount(list, sort).map((p) => p.id).join("");
  assert.equal(ids("discount-desc"), "beacd");
  assert.equal(ids("discount-asc"), "acebd");
  assert.equal(sortByDiscount(list, ""), list);
});

test("unisex products match men and women, never kids; unset audience matches none", () => {
  const match = (stored) => ["مردانه", "زنانه", "بچگانه"].filter((a) => targetAudienceListMatches([stored], a));
  assert.deepEqual(match("یونی سکس"), ["مردانه", "زنانه"]);
  assert.deepEqual(match("همه"), ["مردانه", "زنانه"]);
  assert.deepEqual(match("بچگانه"), ["بچگانه"]);
  assert.deepEqual(match(undefined), []);
});

test("the default listing has no kids products, so the page must hand their count to the client", async () => {
  const page = await readFile(new URL("../src/app/(Site)/products/page.jsx", import.meta.url), "utf8");
  assert.match(page, /kidsTotal=\{kidsTotal\}/);
  const used = await readFile(new URL("../services/iranStock.service.js", import.meta.url), "utf8");
  assert.match(used, /targetAudience: base\.targetAudience/);
});
