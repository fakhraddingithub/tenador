// هر مسیری که سفارش را «پرداخت‌شده» می‌کند باید کالای دست دومش را هم «فروخته‌شده» کند.
// باگ: رسید ناقص تأیید شد، بعد «تخفیف مدیریت» سفارش را PAID کرد و کالا رزرو ماند.
// روت‌ها و مدل‌های واقعی روی replica set.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";

const ADMIN = "64b000000000000000000001";
const stubs = {
  "base/configs/db": "export default async function() {}",
  "@/lib/requireAdminPermission": `export default async function() { return { actor: { userId: '${ADMIN}' }, ctx: { userId: '${ADMIN}', can: () => true } }; }`,
  "@/lib/revalidate": "export function revalidateContent() {} export async function purgeSportPagesCdn() {}",
  "next/server": "export const NextResponse = Response; export function after() {}",
  "next/headers": "export async function cookies() { return { get: () => null }; }",
  "next/cache": "export const unstable_cache = (fn) => fn; export function revalidatePath() {}",
  "@/lib/Exchangerate": "export async function getCachedRate(){return 1000;} export function eurToToman(v,r){return v*r;}",
  "@/lib/emailService": "export async function sendInstallmentCheckClearedEmail() {} export async function sendInstallmentCompletedEmail() {}",
  "@/lib/warehouseDb": "export async function connectWarehouseDB() {} export function getItemTrackingModel() {} export function getUsedItemTrackingModel() {}",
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
const { Order, Payment, Installment, UsedProduct, User } = mongoose.models;
const discountRoute = await import("../src/app/api/admin/orders/[orderId]/discount/route.js");
const itemsRoute = await import("../src/app/api/admin/orders/[orderId]/items/route.js");
const rejectRoute = await import("../src/app/api/admin/payments/[id]/reject/route.js");
const checkRoute = await import("../src/app/api/installments/checks/[checkId]/status/route.js");

let server;
before(async () => {
  server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(server.getUri(), { dbName: "used-product-sold-test", autoIndex: false });
  await Promise.all(Object.values(mongoose.models).map((model) => model.createCollection()));
}, { timeout: 180000 });
after(async () => { await mongoose.disconnect(); await server?.stop(); });
beforeEach(() => Promise.all([Order, Payment, Installment, UsedProduct, User].map((m) => m.collection.deleteMany({}))));

const oid = () => new mongoose.Types.ObjectId();
const call = (handler, params, body = {}) => handler({ json: async () => body }, { params: Promise.resolve(params) });
const statusOf = async (used) => (await UsedProduct.findById(used).lean()).status;

/** سفارشی با یک کالای دست دومِ رزروشده؛ extra = قیمتِ یک قلمِ نو با تعداد ۲ */
async function seed({ price = 54, extra = 0, paid = 50, ...fields } = {}) {
  const user = oid(), order = oid(), used = oid();
  await User.collection.insertOne({ _id: user, name: "b", role: "user" });
  await UsedProduct.collection.insertOne({ _id: used, name: "racket", slug: "racket", baseProduct: oid(), price: 1, status: "reserved", order });
  const total = price + extra * 2;
  const payment = await Payment.create({ order, method: "BANK_RECEIPT", amount: paid, status: "PAID" });
  const line = (l) => ({ _id: oid(), unitDiscount: 0, flowSelections: [], quantity: 1, ...l });
  const items = [line({ itemType: "used_product", usedProduct: used, unitPrice: price, basePriceToman: price })];
  if (extra) items.push(line({ itemType: "product", product: oid(), quantity: 2, unitPrice: extra, basePriceToman: extra }));
  await Order.create({ _id: order, user, items, subtotalPrice: total, totalPrice: total, paymentMethod: "BANK_RECEIPT", paymentStatus: "PARTIALLY_PAID", payments: [payment._id], ...fields });
  return { order: String(order), used, items, payment };
}
const expectPaid = async (order) => assert.equal((await Order.findById(order).lean()).paymentStatus, "PAID");

test("a management discount that completes the payment sells the used item", async () => {
  const { order, used } = await seed();
  assert.equal((await call(discountRoute.POST, { orderId: order }, { amount: 4 })).status, 200);
  await expectPaid(order);
  assert.equal(await statusOf(used), "sold");
});

test("a discount that leaves a balance keeps the used item reserved", async () => {
  const { order, used } = await seed();
  assert.equal((await call(discountRoute.POST, { orderId: order }, { amount: 3 })).status, 200);
  assert.equal(await statusOf(used), "reserved");
});

test("removing another line that completes the payment sells the used item", async () => {
  const { order, used, items } = await seed({ price: 50, extra: 10 });
  assert.equal((await call(itemsRoute.DELETE, { orderId: order }, { itemId: String(items[1]._id) })).status, 200);
  await expectPaid(order);
  assert.equal(await statusOf(used), "sold");
});

test("lowering a quantity that completes the payment sells the used item", async () => {
  const { order, used, items } = await seed({ price: 40, extra: 10 });
  assert.equal((await call(itemsRoute.PATCH, { orderId: order }, { itemId: String(items[1]._id), quantity: 1 })).status, 200);
  await expectPaid(order);
  assert.equal(await statusOf(used), "sold");
});

test("rejecting an extra receipt of a covered order sells the used item", async () => {
  const { order, used } = await seed({ price: 50 });
  const extra = await Payment.create({ order, method: "BANK_RECEIPT", amount: 5, status: "PENDING" });
  assert.equal((await call(rejectRoute.POST, { id: String(extra._id) })).status, 200);
  await expectPaid(order);
  assert.equal(await statusOf(used), "sold");
});

test("clearing the last installment check sells the used item, clearing an earlier one does not", async () => {
  const { order, used, payment } = await seed({ price: 54, paid: 14, paymentMethod: "INSTALLMENT" });
  const inst = await Installment.create({
    order, downPayment: payment._id, totalAmount: 54, numberOfChecks: 2,
    checks: [{ amount: 20, dueDate: new Date("2026-12-01") }, { amount: 20, dueDate: new Date("2027-01-01") }],
  });
  const [first, last] = inst.checks.map((c) => String(c._id));
  assert.equal((await call(checkRoute.PATCH, { checkId: first }, { status: "CLEARED" })).status, 200);
  assert.equal(await statusOf(used), "reserved");
  assert.equal((await call(checkRoute.PATCH, { checkId: last }, { status: "CLEARED" })).status, 200);
  await expectPaid(order);
  assert.equal(await statusOf(used), "sold");
});
