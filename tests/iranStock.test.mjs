import { register } from "node:module";
import test from "node:test";
import assert from "node:assert/strict";

register("./aliasHooks.mjs", import.meta.url);
const { computeIranStock } = await import("../src/lib/iranStock.js");

const P = "p1", L2 = "v-l2", L3 = "v-l3", PLAIN = "p2";
const variants = [
  { _id: L2, productId: P, attributes: { grip: "L2" } },
  { _id: L3, productId: P, attributes: { grip: "L3" } },
];
const unit = (productRef, variantRef, extra = {}) => ({ productRef, variantRef, ...extra });
const counts = (s) => Object.fromEntries(s.variants.map((v) => [v.variantId, v.count]));

test("free units are counted per variant", () => {
  const s = computeIranStock({ units: [unit(P, L2), unit(P, L2), unit(P, L3), unit(PLAIN, null)], variants });
  assert.deepEqual(counts(s.get(P)), { [L2]: 2, [L3]: 1 });
  assert.equal(s.get(P).total, 3);
  assert.equal(s.get(PLAIN).total, 1);
});

test("only a barcode scanned onto an order leaves stock", () => {
  const s = computeIranStock({
    units: [
      unit(P, L2, { tenadorOrderId: "o1" }),
      unit(P, L2, { relatedOrder: "o2" }),
      unit(P, L2, { tenadorOrderId: null, relatedOrder: null }),
      unit(PLAIN, null, { tenadorOrderId: "o3" }),
    ],
    variants,
  });
  assert.deepEqual(counts(s.get(P)), { [L2]: 1 });
  assert.equal(s.has(PLAIN), false, "a product whose every unit is scanned onto orders is not listed");
});

test("a deleted variantRef is re-matched by the warehouse's variantKey, an ambiguous one is not guessed", () => {
  const two = [...variants, { _id: "v-l2-red", productId: P, attributes: { grip: "L2", color: "red" } }];
  const s = computeIranStock({
    units: [
      unit(P, "gone", { variantKey: "grip=l3" }),
      unit(P, "gone", { variantKey: "gripsize=l2" }), // attribute renamed: values still match one variant
      unit(P, null, { variantKey: "color=blue" }),
      unit(P, "gone", { variantKey: "size=9", variantText: "Size: 9" }),
    ],
    variants: two,
  });
  assert.deepEqual(counts(s.get(P)), { [L3]: 1, [L2]: 1 });
  assert.deepEqual(s.get(P).unresolved, [{ text: "color: blue", count: 1 }, { text: "Size: 9", count: 1 }]);
  assert.equal(s.get(P).total, 4);
});

const { freeUsedProductIds, mergeUsedAfterBase } = await import("../src/lib/iranStock.js");

test("a used item is in stock until its tracking is scanned onto an order", () => {
  assert.deepEqual(
    freeUsedProductIds([
      { usedProductRef: "u1" },
      { usedProductRef: "u1" },
      { usedProductRef: "u2", tenadorOrderId: "o1" },
      { usedProductRef: "u3", tenadorOrderId: "" },
      { usedProductRef: null },
    ]),
    ["u1", "u3"],
  );
});

test("used items follow their base product; orphans go last", () => {
  const list = mergeUsedAfterBase(
    [{ _id: "a" }, { _id: "b" }],
    [{ _id: "u1", baseProduct: "b" }, { _id: "u2", baseProduct: "x" }, { _id: "u3", baseProduct: "a" }, { _id: "u4", baseProduct: "b" }],
  );
  assert.deepEqual(list.map((p) => p._id), ["a", "u3", "b", "u1", "u4", "u2"]);
});
