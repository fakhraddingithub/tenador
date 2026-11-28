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

test("an open order without a barcode reserves units; scanned and elsewhere-tracked units do not", () => {
  const units = [unit(P, L2), unit(P, L2), unit(P, L2), unit(PLAIN, null)];
  const orders = [
    { _id: "o1", items: [{ product: P, variant: L2, quantity: 3 }] }, // 1 scanned → 2 reserved
    { _id: "o2", items: [{ product: P, variant: L2, quantity: 2, manualTracking: [{ status: "IN_TRANSIT", quantity: 2 }] }] },
    { _id: "o3", items: [{ itemType: "used_product", usedProduct: "u", quantity: 1 }, { product: PLAIN, quantity: 5 }] },
  ];
  const orderTrackings = [{ tenadorOrderId: "o1", productRef: P, variantRef: L2, orderItemIndex: 0, flowNodeId: null }];
  const s = computeIranStock({ units, variants, orders, orderTrackings });
  assert.deepEqual(counts(s.get(P)), { [L2]: 1 });
  assert.equal(s.has(PLAIN), false, "never negative, product dropped");
});

test("manual IR_WAREHOUSE rows still reserve (no barcode, may be the same unit)", () => {
  const orders = [{ _id: "o", items: [{ product: P, variant: L2, quantity: 1, manualTracking: [{ status: "IR_WAREHOUSE", quantity: 1 }] }] }];
  assert.equal(computeIranStock({ units: [unit(P, L2)], variants, orders }).has(P), false);
});

test("flow selections reserve their own product", () => {
  const orders = [{ _id: "o", items: [{ product: "other", quantity: 2, flowSelections: [{ nodeType: "category", nodeId: "n", selectedProduct: P, selectedVariant: L3 }] }] }];
  const s = computeIranStock({ units: [unit(P, L3), unit(P, L3), unit(P, L2)], variants, orders });
  assert.deepEqual(counts(s.get(P)), { [L2]: 1 });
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

test("an order whose variant no longer exists reserves from every variant", () => {
  const orders = [{ _id: "o", items: [{ product: P, variant: "deleted", quantity: 1 }] }];
  const s = computeIranStock({ units: [unit(P, L2), unit(P, L2), unit(P, L3)], variants, orders });
  assert.deepEqual(counts(s.get(P)), { [L2]: 1 });
});
