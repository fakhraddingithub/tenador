/**
 * tests/discountSelection.test.mjs — «محصولات منتخب» in discount rules.
 *
 * The selection rules are stored on the discount and their result is written to `targets`, the only
 * field the price engine reads. Real routes, schema, resolver, price engine and MongoDB; only the
 * framework/auth/cache boundaries are stubbed.
 */
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

globalThis.__after = [];
globalThis.__tags = [];
const stubs = {
  "base/configs/db": "export default async function() {}",
  "@/lib/requireAdminPermission": "export default async function() { return {}; }",
  "next/server": "export const NextResponse = Response; export const after = (fn) => { globalThis.__after.push(fn); };",
  "next/cache": "export const unstable_cache = (fn) => fn; export const revalidateTag = (t) => { globalThis.__tags.push(t); }; export const revalidatePath = () => {};",
  "@vercel/functions": "export const dangerouslyDeleteByTag = async () => {};",
  "@/lib/Exchangerate": "export async function getCachedRate(){return 1;} export function eurToToman(v,r){return v*r;}",
};
registerHooks({
  load(url, context, nextLoad) {
    const loaded = nextLoad(url, context);
    if (url.endsWith("/models/Athlete.js")) return { ...loaded, source: String(loaded.source).replace('require("./Sport")', "") };
    if (url.includes("/models/") && String(loaded.source).includes('require("mongoose")') && String(loaded.source).includes("export default")) {
      return { ...loaded, source: String(loaded.source).replace(/const (?:mongoose|\{ default: mongoose \}) = require\("mongoose"\);/, 'import mongoose from "mongoose";') };
    }
    return loaded;
  },
  resolve(specifier, context, nextResolve) {
    if (stubs[specifier]) return { url: `data:text/javascript,${encodeURIComponent(stubs[specifier])}`, shortCircuit: true };
    if (specifier.startsWith("base/") || specifier.startsWith("@/")) {
      const relative = specifier.startsWith("base/") ? specifier.slice(5) : `src/${specifier.slice(2)}`;
      const url = new URL(`../${relative}`, import.meta.url);
      if (!existsSync(fileURLToPath(url))) url.pathname += ".js";
      return nextResolve(url.href, context);
    }
    return nextResolve(specifier, context);
  },
});

await import("../models/registerModels.js");
const { default: DiscountRule } = await import("../models/DiscountRule.js");
const { default: Product } = await import("../models/Product.js");
const collectionRoute = await import("../src/app/api/admin/discounts/route.js");
const itemRoute = await import("../src/app/api/admin/discounts/[id]/route.js");
const { syncDiscountSelections } = await import("../services/discountSelection.service.js");
const { resolveProductRuleIds } = await import("../services/eventProductResolver.js");
const { attachListingPrices, computeProductPrice } = await import("../services/priceEngine.js");
const { PRODUCT_RULES, cleanRuleValue, emptyRuleValue, sanitizeProductSelection } = await import("../src/lib/productSelectionRules.js");
const { normalizeDiscountRule } = await import("../src/lib/discountRuleInput.js");

let server;
before(async () => {
  server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri(), { dbName: "discount-selection-test", autoIndex: false });
});
after(async () => {
  await mongoose.disconnect();
  await server?.stop();
});
beforeEach(async () => {
  await Promise.all([DiscountRule.deleteMany({}), Product.collection.deleteMany({})]);
  globalThis.__after = [];
  globalThis.__tags = [];
});

const oid = () => new mongoose.Types.ObjectId();
const category = oid();
const brand = oid();
const addProduct = async (fields = {}) => {
  const doc = { _id: oid(), name: "p", isActive: true, basePrice: 1000, createdAt: new Date(), ...fields };
  await Product.collection.insertOne(doc);
  return doc;
};
const post = async (body) => {
  const res = await collectionRoute.POST({ json: async () => body });
  return { status: res.status, body: await res.json() };
};
const patch = async (id, body) => {
  const res = await itemRoute.PATCH({ json: async () => body }, { params: Promise.resolve({ id: String(id) }) });
  return { status: res.status, body: await res.json() };
};
const rule = (rules, extra = {}) => ({
  title: "تخفیف", type: "product", discount: { kind: "percent", value: 10 },
  productSelection: { rules, excludedIds: [] }, ...extra,
});
const targets = async (id) => (await DiscountRule.findById(id).lean()).targets.map(String).sort();
const sorted = (...docs) => docs.map((d) => String(d._id ?? d)).sort();

test("several rules are unioned, removed cards are left out, and only the chosen products are discounted", async () => {
  const [a, b, manual, other] = [await addProduct({ category }), await addProduct({ category }), await addProduct(), await addProduct()];
  const { status, body } = await post(rule(
    [{ type: "category", value: [String(category)] }, { type: "manual", value: [String(manual._id), String(a._id)] }],
    { productSelection: { rules: [{ type: "category", value: [String(category)] }, { type: "manual", value: [String(manual._id), String(a._id)] }], excludedIds: [String(b._id)] } },
  ));
  assert.equal(status, 201, JSON.stringify(body));
  assert.deepEqual(await targets(body._id), sorted(a, manual));
  const priced = await attachListingPrices([a, b, manual, other], 1);
  assert.deepEqual(priced.map((p) => p.finalPriceToman), [900, 1000, 900, 1000]);
  assert.equal((await computeProductPrice(a, 1)).finalPriceToman, 900);
  const stored = await DiscountRule.findById(body._id).lean();
  assert.equal(stored.productSelection.rules.length, 2);
  assert.equal("operator" in stored.productSelection.rules[0], false);
});

test("a product change refreshes the selection after the response, without touching updatedAt", async () => {
  const a = await addProduct({ category });
  const { body } = await post(rule([{ type: "category", value: [String(category)] }]));
  globalThis.__after = [];
  globalThis.__tags = [];
  const added = await addProduct({ category });
  await Product.collection.updateOne({ _id: a._id }, { $set: { category: oid() } });

  const { revalidateContent } = await import("../src/lib/revalidate.js");
  revalidateContent(["navbar"]);
  assert.equal(globalThis.__after.length, 0, "only a products change can move a selection");
  revalidateContent(["products"]);
  assert.equal(globalThis.__after.length, 1);
  await globalThis.__after[0]();
  assert.deepEqual(await targets(body._id), sorted(added));
  assert.equal((await DiscountRule.findById(body._id).lean()).updatedAt.toISOString(), body.updatedAt);
  assert.deepEqual(globalThis.__tags, ["navbar", "products", "products", "events"]);

  globalThis.__tags = [];
  await globalThis.__after[0]();
  assert.deepEqual(globalThis.__tags, [], "nothing changed → no second purge");
});

test("legacy rules keep their fixed products: toggling, syncing and old clients never rewrite them", async () => {
  const [a, b] = [await addProduct(), await addProduct()];
  const created = await post({ title: "قدیمی", type: "product", discount: { kind: "percent", value: 10 }, targets: [String(a._id)] });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.productSelection, undefined);
  assert.equal((await patch(created.body._id, { active: false })).status, 200);
  assert.equal(await syncDiscountSelections(), 0);
  assert.deepEqual(await targets(created.body._id), sorted(a));

  // ذخیره از صفحه‌ی تازه
  assert.equal((await patch(created.body._id, { productSelection: { rules: [{ type: "manual", value: [String(b._id)] }] } })).status, 200);
  assert.deepEqual(await targets(created.body._id), sorted(b));
  // targetsِ تنها = فهرستِ ثابت؛ قوانینِ قبلی نباید بعداً آن را بازنویسی کنند
  assert.equal((await patch(created.body._id, { targets: [String(a._id)] })).status, 200);
  assert.equal(await syncDiscountSelections(), 0);
  assert.deepEqual(await targets(created.body._id), sorted(a));
});

test("toggling a selection rule keeps its products; changing the type clears what no longer applies", async () => {
  const a = await addProduct({ category });
  const { body } = await post(rule([{ type: "category", value: [String(category)] }]));
  assert.equal((await patch(body._id, { active: false })).status, 200);
  assert.deepEqual(await targets(body._id), sorted(a));

  assert.equal((await patch(body._id, { type: "category", targets: [String(category)], targetBrands: [String(brand)] })).status, 200);
  let stored = await DiscountRule.findById(body._id).lean();
  assert.equal(stored.productSelection, undefined);
  assert.deepEqual(stored.targetBrands.map(String), [String(brand)]);
  assert.equal((await patch(body._id, { type: "brand" })).status, 400, "a category id is not a brand");
  assert.equal((await patch(body._id, { type: "global" })).status, 200);
  stored = await DiscountRule.findById(body._id).lean();
  assert.deepEqual([stored.targets, stored.targetBrands], [[], []]);
});

test("a selection can follow another discount, including its brand filter, but never a chain", async () => {
  const wilson = await addProduct({ category, brand });
  await addProduct({ category, brand: oid() });
  const base = (await post({ title: "پایه", type: "category", targets: [String(category)], targetBrands: [String(brand)], discount: { kind: "percent", value: 5 } })).body;
  const follow = (value) => [{ type: "discountRule", value: [String(value)] }];
  const child = await post(rule(follow(base._id)));
  assert.equal(child.status, 201, JSON.stringify(child.body));
  assert.deepEqual(await targets(child.body._id), sorted(wilson));

  assert.equal((await patch(child.body._id, { productSelection: { rules: follow(child.body._id) } })).status, 400, "itself");
  assert.equal((await post(rule(follow(child.body._id)))).status, 400, "a rule that follows another");
  const other = (await post(rule([{ type: "manual", value: [String(wilson._id)] }]))).body;
  const third = (await post(rule(follow(other._id)))).body;
  assert.equal((await patch(other._id, { productSelection: { rules: follow(base._id) } })).status, 400, `followed by ${third._id}`);
  const role = (await post({ title: "نقش", type: "userRole", targetRoles: ["coach"], discount: { kind: "percent", value: 5 } })).body;
  assert.equal((await post(rule(follow(role._id)))).status, 400, "no products of its own");
  assert.equal((await post(rule(follow(oid())))).status, 400, "deleted");

  // قانونِ مرجع عوض شود، قانونِ وابسته هم در همان یک بار به‌روز می‌شود
  const extra = await addProduct({ category, brand });
  assert.equal(await syncDiscountSelections(), 1);
  assert.deepEqual(await targets(child.body._id), sorted(wilson, extra));
});

test("a save that lands during a sync wins", async () => {
  await addProduct({ category });
  const { body } = await post(rule([{ type: "category", value: [String(category)] }]));
  await addProduct({ category });
  const real = DiscountRule.collection.updateOne;
  DiscountRule.collection.updateOne = async function (...args) {
    await this.findOneAndUpdate({ _id: args[0]._id }, { $set: { updatedAt: new Date(0), targets: [] } });
    return real.apply(this, args);
  };
  try { assert.equal(await syncDiscountSelections(), 0); } finally { DiscountRule.collection.updateOne = real; }
  assert.deepEqual(await targets(body._id), []);
});

test("bad input is refused with a field error and writes nothing", async () => {
  const id = String(oid());
  const ok = { title: "t", type: "global", discount: { kind: "percent", value: 10 } };
  for (const [body, field] of [
    [{ ...ok, title: "  " }, "title"],
    [{ ...ok, type: "constructor" }, "type"],
    [{ ...ok, discount: { kind: "percent", value: 101 } }, "discount"],
    [{ ...ok, discount: { kind: "percent", value: "" } }, "discount"],
    [{ ...ok, discount: { kind: "amount", value: -1 } }, "discount"],
    [{ ...ok, type: "brand", targets: [] }, "targets"],
    [{ ...ok, type: "userRole", targetRoles: ["seller"] }, "targetRoles"],
    [{ ...ok, type: "userLevel" }, "targetLevels"],
    [{ ...ok, usageLimit: 1.5 }, "usageLimit"],
    [{ ...ok, type: "product" }, "productSelection"],
    [rule([]), "productSelection"],
    [rule([{ type: "brand", value: [] }]), "productSelection"],
    [rule([{ type: "manual", value: ["not-an-id"] }]), "productSelection"],
    [rule([{ type: "manual", value: [id] }, { type: "color", value: { hex: "red" } }]), "productSelection"],
    [rule([{ type: "__proto__", value: [id] }]), "productSelection"],
    [{}, "title"],
  ]) {
    const res = await post(body);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.ok(res.body.fieldErrors[field], `${field}: ${JSON.stringify(res.body)}`);
  }
  assert.equal(await DiscountRule.countDocuments(), 0);
  assert.equal((await patch("nope", { active: true })).status, 404);

  // شمارنده‌ی استفاده از بدنه نمی‌آید
  const { body } = await post({ ...ok, usedCount: 7, source: "vendor", discount: { kind: "percent", value: 10, maxAmount: 0 } });
  assert.deepEqual([body.usedCount, body.source, body.discount.maxAmount], [0, "platform", null]);
});

test("every rule type the form offers has an empty value, a validator and a resolver branch", async () => {
  const p = await addProduct({ category, brand, serie: oid(), label: "hot", tag: ["t"], color: "#ff0080", score: 5, attributes: { Weight: "300" } });
  const values = {
    manual: [String(p._id)], category: [String(category)], brand: [String(brand)], serie: [String(p.serie)],
    bestseller: "1", new: "", color: { hex: "#FF0080" }, attribute: { filters: { Weight: ["300"] } }, tag: [" t "], featured: "",
  };
  for (const type of Object.keys(PRODUCT_RULES)) {
    const empty = cleanRuleValue({ type, value: emptyRuleValue(type) });
    const complete = ["none", "number", "color"].includes(PRODUCT_RULES[type].input);
    assert.equal(empty !== null, complete, type);
    if (!(type in values)) continue; // sport needs visibility data, discountRule has its own test
    const { selection, error } = sanitizeProductSelection({ rules: [{ type, value: values[type] }] });
    assert.equal(error, undefined, type);
    assert.deepEqual(await resolveProductRuleIds(selection.rules), [String(p._id)], type);
  }
});

test("a partial edit only touches the fields it sends", () => {
  const current = { type: "product", targets: [oid()], title: "t" };
  assert.deepEqual(normalizeDiscountRule({ active: true }, current), { data: { active: true }, fieldErrors: {} });
  assert.deepEqual(Object.keys(normalizeDiscountRule({ endAt: "" }, current).data), ["endAt"]);
});

test("a coach credit rule can be edited and deleted (route params are a promise)", async () => {
  const { default: CoachCredit } = await import("../models/CoachCredit.js");
  const { PATCH, DELETE } = await import("../src/app/api/admin/coach-credits/[id]/route.js");
  const { _id } = await CoachCredit.create({ title: "c", scope: "all_coaches", targetType: "all", credit: { kind: "percent", value: 5 } });
  const params = Promise.resolve({ id: String(_id) });
  assert.equal((await PATCH({ json: async () => ({ active: false }) }, { params })).status, 200);
  assert.equal((await CoachCredit.findById(_id).lean()).active, false);
  assert.equal((await DELETE({}, { params })).status, 200);
  assert.equal(await CoachCredit.countDocuments(), 0);
});
