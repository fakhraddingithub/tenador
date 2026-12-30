// شرط‌های قانونِ تخفیف (حداکثر استفاده، حداقل سبد، اولین سفارش، واریانت) از لیست تا
// سبد، ثبتِ سفارش، لغو و حذف — مدل‌ها، موتورِ قیمت و مسیرهای واقعی روی replica set.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";

const stubs = {
  "base/configs/db": "export default async function() {}",
  "@/lib/requireAdminPermission": "export default async function() { return { actor: { userId: '64b000000000000000000001' } }; }",
  "@/lib/revalidate": "export function revalidateContent(tags) { globalThis.__purged.push(tags); } export async function purgeSportPagesCdn() {}",
  "next/server": "export const NextResponse = Response; export function after() {}",
  "next/headers": "export async function cookies() { return { get: () => globalThis.__user && { value: 't' } }; }",
  "next/cache": "export const unstable_cache = (fn) => fn; export function revalidatePath() {}",
  "base/utils/auth": "export function verifyToken() { return globalThis.__user; }",
  "@/lib/Exchangerate": "export async function getCachedRate(){return 1000;} export function eurToToman(v,r){return v*r;}",
  "@/lib/emailService": "export async function sendOrderConfirmationEmail() {}",
  "@/lib/usedTrackingAuto": "export async function autoAssignUsedProductTracking() {}",
  "@/lib/trackingReservation": "export async function usedProductsReservationError() { return null; }",
  "@/lib/warehouseDb": "export async function connectWarehouseDB() {} export function getItemTrackingModel() {} export function getUsedItemTrackingModel() {}",
  "base/services/notificationService": "export async function notifyNewOrder() {} export async function notifyCoachStudentOrder() {}",
};
registerHooks({
  load(url, context, nextLoad) {
    const loaded = nextLoad(url, context);
    if (!url.includes("/models/")) return loaded;
    let source = String(loaded.source);
    if (url.endsWith("/models/Athlete.js")) source = source.replace('require("./Sport")', "");
    if (source.includes("export default")) source = source.replace(/const (?:mongoose|\{ default: mongoose \}) = require\("mongoose"\);/, 'import mongoose from "mongoose";');
    return { ...loaded, source };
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
const { DiscountRule, Product, Variant, Order, Payment, Address, User } = mongoose.models;
const { attachListingPrices, computeCartPrice } = await import("../services/priceEngine.js");
const { getProductDisplayPrice } = await import("../services/productDisplayPrice.service.js");
const { placeOrder } = await import("../services/placeOrder.js");
const { updateOrderWithWallet } = await import("../services/walletOrder.service.js");
const { deleteOrderPermanently } = await import("../services/orderDeletion.js");
const cartRoute = await import("../src/app/api/cart/products/route.js");
const itemsRoute = await import("../src/app/api/admin/orders/[orderId]/items/route.js");

let server;
before(async () => {
  server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(server.getUri(), { dbName: "discount-conditions-test", autoIndex: false });
  await Promise.all(Object.values(mongoose.models).map((model) => model.createCollection()));
}, { timeout: 180000 });
after(async () => { await mongoose.disconnect(); await server?.stop(); });
beforeEach(async () => {
  globalThis.__purged = [];
  globalThis.__user = null;
  await Promise.all([DiscountRule, Product, Variant, Order, Payment, Address, User].map((model) => model.collection.deleteMany({})));
});

const oid = () => new mongoose.Types.ObjectId();
const rule = (fields) => DiscountRule.create({ title: "ten", type: "global", discount: { kind: "percent", value: 10 }, ...fields });
const used = async (doc) => (await DiscountRule.findById(doc._id).lean()).usedCount;

async function product(basePrice = 100, variantPrices = []) {
  const _id = oid();
  const variants = variantPrices.map((price) => ({ _id: oid(), productId: _id, price, attributes: {} }));
  if (variants.length) await Variant.collection.insertMany(variants);
  await Product.collection.insertOne({ _id, name: "p", basePrice, brand: oid(), category: oid(), variants: variants.map((v) => v._id) });
  return { _id, variants, doc: { ...(await Product.findById(_id).lean()), variants } };
}
async function buyer(walletBalance = 0) {
  const _id = oid();
  await User.collection.insertOne({ _id, name: "b", role: "user", walletBalance });
  const address = await Address.create({ user: _id, fullName: "نام کامل", phone: "09120000000", province: "تهران", city: "تهران", addressLine: "خیابان ولیعصر پلاک ۱", postalCode: "1234567890" });
  return { userId: String(_id), role: "user", address };
}
const line = (p, quantity = 1, variant = null) => ({ productId: String(p._id), variantId: variant && String(variant._id), quantity, itemType: "product" });
const place = async (user, items, extra = {}) => {
  const response = await placeOrder(user, { items, addressId: String(user.address._id), paymentMethod: "BANK_RECEIPT", receiptImageUrls: ["https://x/r.png"], ...extra });
  return { status: response.status, ...(await response.json()) };
};
/** مبلغی که سبد نشان می‌دهد؛ باید همیشه همان مبلغِ ثبتِ سفارش باشد */
const cart = async (user, items) => {
  globalThis.__user = user;
  const response = await cartRoute.POST({ json: async () => ({ items }) });
  assert.equal(response.status, 200);
  return response.json();
};

test("usage limit: one use per order, then the discount disappears everywhere", async () => {
  const p = await product();
  const limited = await rule({ usageLimit: 2 });
  const [a, b, c] = [await buyer(), await buyer(), await buyer()];
  const { updatedAt } = await DiscountRule.findById(limited._id).lean();

  assert.equal((await place(a, [line(p, 3)])).totalPrice, 270000);
  assert.equal(await used(limited), 1, "three units are still one use");
  assert.equal((await place(b, [line(p)])).totalPrice, 90000);
  assert.equal(await used(limited), 2);
  assert.ok(globalThis.__purged.some((tags) => tags.includes("products")), "cached listing prices are purged");
  assert.deepEqual((await DiscountRule.findById(limited._id).lean()).updatedAt, updatedAt);

  assert.equal((await attachListingPrices([p.doc], 1000))[0].finalPriceToman, 100000);
  assert.equal((await getProductDisplayPrice(p.doc, 1000, c)).finalPriceToman, 100000);
  assert.equal((await cart(c, [line(p)])).grandTotalToman, 100000);
  assert.equal((await place(c, [line(p)])).totalPrice, 100000);
  assert.equal(await used(limited), 2);
});

test("the last use cannot be spent twice, and a refused order leaves nothing behind", async () => {
  const p = await product();
  const limited = await rule({ usageLimit: 1 });
  const buyers = await Promise.all(Array.from({ length: 5 }, () => buyer()));
  const results = await Promise.all(buyers.map((user) => place(user, [line(p)], { expectedTotal: 90000 })));
  assert.equal(results.filter((r) => r.status === 201).length, 1, JSON.stringify(results));
  assert.ok(results.every((r) => r.status === 201 || r.status === 409));
  assert.equal(await used(limited), 1);
  assert.equal(await Order.countDocuments(), 1);
  assert.equal(await Payment.countDocuments({ order: { $nin: await Order.distinct("_id") } }), 0);
});

test("canceling, restoring and deleting an order moves the counter", async () => {
  const p = await product();
  const limited = await rule({ usageLimit: 1 });
  const { orderId } = await place(await buyer(), [line(p)]);
  await updateOrderWithWallet(orderId, { fulfillmentStatus: "CANCELED" });
  assert.equal(await used(limited), 0);
  await updateOrderWithWallet(orderId, { fulfillmentStatus: "CANCELED" });
  assert.equal(await used(limited), 0, "canceling twice frees one use");
  await updateOrderWithWallet(orderId, { fulfillmentStatus: "PROCESSING" });
  assert.equal(await used(limited), 1);
  await deleteOrderPermanently(orderId, async () => ({}));
  assert.equal(await used(limited), 0);
});

test("wallet orders are counted inside their transaction", async () => {
  const p = await product();
  const limited = await rule({ usageLimit: 1 });
  const buyers = [await buyer(500000), await buyer(500000)];
  const results = await Promise.all(buyers.map((user, i) =>
    place(user, [line(p)], { walletAmount: 90000, expectedTotal: 90000, checkoutKey: `checkout-key-0000${i}`, receiptImageUrls: [] })));
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409], JSON.stringify(results));
  assert.equal(await used(limited), 1);
  const balances = (await User.find().lean()).map((u) => u.walletBalance).sort();
  assert.deepEqual(balances, [410000, 500000], "the refused buyer keeps the money");
});

test("minimum cart applies to every rule type, in the cart and at checkout only", async () => {
  const p = await product();
  await rule({ type: "product", targets: [p._id], conditions: { minCartValue: 200000 } });
  const user = await buyer();
  assert.equal((await attachListingPrices([p.doc], 1000))[0].finalPriceToman, 100000);
  assert.equal((await getProductDisplayPrice(p.doc, 1000, user)).finalPriceToman, 100000);
  assert.equal((await cart(user, [line(p)])).grandTotalToman, 100000);
  assert.equal((await cart(user, [line(p, 2)])).grandTotalToman, 180000);
  assert.equal((await place(user, [line(p, 2)])).totalPrice, 180000);
});

test("first order: known buyers without another live order, once", async () => {
  const p = await product();
  await rule({ conditions: { onlyFirstOrders: true } });
  const user = await buyer();
  assert.equal((await attachListingPrices([p.doc], 1000))[0].finalPriceToman, 100000);
  assert.equal((await cart(null, [line(p)])).grandTotalToman, 100000, "a guest is not known to be new");
  assert.equal((await getProductDisplayPrice(p.doc, 1000, user)).finalPriceToman, 90000);
  assert.equal((await cart(user, [line(p)])).grandTotalToman, 90000);

  const first = await place(user, [line(p)]);
  assert.equal(first.totalPrice, 90000);
  assert.equal((await cart(user, [line(p)])).grandTotalToman, 100000);
  await updateOrderWithWallet(first.orderId, { fulfillmentStatus: "CANCELED" });
  assert.equal((await cart(user, [line(p)])).grandTotalToman, 90000, "a canceled order does not count");

  const racing = await Promise.all([1, 2, 3].map(() => place(user, [line(p)], { expectedTotal: 90000 })));
  assert.ok(racing.filter((r) => r.status === 201).length <= 1, JSON.stringify(racing));
});

test("variant rule: same price on the product page, in the cart and on the order", async () => {
  const p = await product(100, [100, 200, 0]);
  const [plain, target, unpriced] = p.variants;
  const user = await buyer();
  const amount = await rule({ type: "variant", targets: [target._id, unpriced._id], discount: { kind: "amount", value: 30 } });

  const shown = (await getProductDisplayPrice(p.doc, 1000, user)).variants.map((v) => v.finalPriceToman);
  assert.deepEqual(shown, [100000, 170000, 70000]);
  const items = [line(p, 1, plain), line(p, 2, target), line(p, 1, unpriced)];
  const total = 100000 + 2 * 170000 + 70000;
  assert.equal((await cart(user, items)).grandTotalToman, total);
  assert.equal((await computeCartPrice(items, user)).finalTotalToman, total);
  assert.equal((await place(user, items)).totalPrice, total);
  assert.equal(await used(amount), 1);

  // اولویت و ترکیب مثلِ بقیه‌ی قوانین: قانونِ جلوتر، قانونِ واریانتِ غیرقابلِ‌ترکیب را کنار می‌زند
  await rule({ priority: 1 });
  assert.equal((await cart(user, [line(p, 1, target)])).grandTotalToman, 180000);
  await DiscountRule.updateOne({ _id: amount._id }, { combinable: true });
  assert.equal((await cart(user, [line(p, 1, target)])).grandTotalToman, 150000);
});

test("adding a line to an existing order judges the conditions against that order", async () => {
  const p = await product();
  const first = await rule({ usageLimit: 1, conditions: { onlyFirstOrders: true, minCartValue: 200000 } });
  const other = await product(50);
  const extra = await rule({ type: "product", targets: [other._id], priority: 1 });
  const { orderId } = await place(await buyer(), [line(p, 2)]);
  const add = async (target) => {
    const response = await itemsRoute.POST(
      { json: async () => ({ productId: String(target._id), quantity: 1 }) },
      { params: Promise.resolve({ orderId: String(orderId) }) },
    );
    assert.equal(response.status, 200, await response.clone().text());
  };
  await add(p);
  await add(other);
  const order = await Order.findById(orderId).lean();
  assert.deepEqual(order.items.map((i) => i.unitPrice), [90000, 90000, 45000]);
  assert.equal(await used(first), 1, "the order already holds this use");
  assert.equal(await used(extra), 1);
  assert.deepEqual(order.discountRules.map(String).sort(), [first, extra].map((r) => String(r._id)).sort());
});
