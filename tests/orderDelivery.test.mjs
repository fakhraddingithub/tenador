import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { customerDeliveryRows, customerItems, reviewableProduct } from "../src/components/modules/orders/orderTableData.js";

const mongo = await MongoMemoryServer.create();
process.env.MONGODB_URI_WAREHOUSE = mongo.getUri("warehouse");
const { setOrderDelivery, attachOrderDelivery } = await import("../services/orderDelivery.js");
const { connectWarehouseDB, getItemTrackingModel, getUsedItemTrackingModel } = await import("../src/lib/warehouseDb.js");
test.after(async () => {
  await (await connectWarehouseDB()).close();
  await mongo.stop();
});

const order = (fulfillmentStatus, items) => ({ _id: "o", fulfillmentStatus, items });
const scan = (status, extra = {}) => ({ orderItemIndex: 0, status, ...extra });

test("scanned and manual units are counted; other statuses say nothing", () => {
  const o = order("PROCESSING", [
    { product: "a", quantity: 5, manualTracking: [{ status: "DELIVERED", quantity: 1 }, { status: "IR_WAREHOUSE", quantity: 1 }] },
    { product: "b", quantity: 2 },
  ]);
  setOrderDelivery(o, [scan("DELIVERED"), scan("IN_TRANSIT"), scan("FR_WAREHOUSE"), scan("READY_TO_SHIP", { orderItemIndex: 1 })]);
  assert.deepEqual(o.items[0].delivery, { quantity: 5, delivered: 2, inTransit: 1 });
  assert.equal(o.items[1].delivery, undefined);
});

test("flow selections and used products have their own status", () => {
  const o = order("PROCESSING", [
    { product: "a", quantity: 1, flowSelections: [
      { nodeType: "category", nodeId: "n", selectedProduct: { _id: "s" } },
      { nodeType: "service", nodeId: "x" },
    ] },
    { itemType: "used_product", usedProduct: { _id: "u" }, quantity: 1 },
  ]);
  setOrderDelivery(o, [scan("IN_TRANSIT", { flowNodeId: "n" })], [{ usedProductRef: "u", status: "DELIVERED" }]);
  assert.equal(o.items[0].delivery, undefined);
  assert.deepEqual(o.items[0].flowSelections[0].delivery, { quantity: 1, delivered: 0, inTransit: 1 });
  assert.equal(o.items[0].flowSelections[1].delivery, undefined);
  assert.deepEqual(o.items[1].delivery, { quantity: 1, delivered: 1, inTransit: 0 });
});

test("unconfirmed and cancelled orders say nothing; a delivered order is delivered without barcodes", () => {
  for (const status of ["WAITING", "CANCELED"]) {
    const o = order(status, [{ product: "a", quantity: 1 }]);
    setOrderDelivery(o, [scan("DELIVERED")]);
    assert.equal(o.items[0].delivery, undefined);
  }
  const o = order("DELIVERED", [{ product: "a", quantity: 3 }]);
  setOrderDelivery(o);
  assert.deepEqual(o.items[0].delivery, { quantity: 3, delivered: 3, inTransit: 0 });
});

test("counts never exceed the ordered quantity", () => {
  // Old barcodes without a line index match both identical lines.
  const o = order("PROCESSING", [{ product: "a", quantity: 1 }, { product: "a", quantity: 1 }]);
  setOrderDelivery(o, [{ productRef: "a", status: "DELIVERED" }, { productRef: "a", status: "IN_TRANSIT" }]);
  for (const item of o.items) assert.deepEqual(item.delivery, { quantity: 1, delivered: 1, inTransit: 0 });
});

test("statuses are read from the warehouse, each order getting only its own", async () => {
  const conn = await connectWarehouseDB();
  const id = () => new mongoose.Types.ObjectId();
  const [a, b, product, usedProduct] = [id(), id(), id(), id()];
  const record = (tenadorOrderId, status, n) => ({
    productRef: product, trackingId: `T${n}`, barcode: `B${n}`, currentWarehouse: id(),
    tenadorOrderId: String(tenadorOrderId), orderItemIndex: 0, status,
  });
  await getItemTrackingModel(conn).create([
    record(a, "DELIVERED", 1), record(a, "IN_TRANSIT", 2), record(b, "FR_WAREHOUSE", 3),
  ]);
  await getUsedItemTrackingModel(conn).create({
    usedProductRef: String(usedProduct), productSnapshot: { name: "u" }, trackingId: "U", barcode: "U", status: "IN_TRANSIT",
  });
  const orders = [
    { ...order("PROCESSING", [
      { product: { _id: product }, quantity: 3 },
      { itemType: "used_product", usedProduct: { _id: usedProduct }, quantity: 1 },
    ]), _id: a },
    { ...order("PROCESSING", [{ product: { _id: product }, quantity: 1 }]), _id: b },
  ];
  await attachOrderDelivery(orders);
  assert.deepEqual(orders[0].items[0].delivery, { quantity: 3, delivered: 1, inTransit: 1 });
  assert.deepEqual(orders[0].items[1].delivery, { quantity: 1, delivered: 0, inTransit: 1 });
  assert.equal(orders[1].items[0].delivery, undefined);
});

test("table rows split each line by delivery and always add up to the ordered quantity", () => {
  const o = order("PROCESSING", [
    { product: { _id: "a", name: "A" }, quantity: 5, variantSnapshot: [{ value: "L" }],
      flowSelections: [
        { nodeType: "category", nodeId: "n", selectedProduct: { _id: "s", name: "S" }, selectedVariantLabel: "1.25" },
        { nodeType: "service", nodeId: "x" },
      ] },
    { itemType: "used_product", usedProduct: { _id: "u" }, product: { name: "U" }, quantity: 1 },
    { product: null, quantity: 1 },
  ]);
  setOrderDelivery(o, [scan("DELIVERED"), scan("IN_TRANSIT"), scan("FR_WAREHOUSE")]);
  const rows = () => customerDeliveryRows(o).map((r) => [r.line.name, r.line.variant, r.status, r.quantity]);
  assert.deepEqual(rows(), [
    ["A", "L", "delivered", 1], ["A", "L", "inTransit", 1], ["A", "L", "pending", 3],
    ["S", "1.25", "pending", 5], ["U", "", "pending", 1], ["محصول نامشخص", "", "pending", 1],
  ]);
  o.deliveryUnavailable = true;
  assert.deepEqual(rows()[0], ["A", "L", "unavailable", 5]);
});

test("cards keep every item with its services; reviews are offered only for sent products", () => {
  const items = Array.from({ length: 7 }, (_, i) => ({ product: { _id: `p${i}`, name: `P${i}` }, quantity: 1 }));
  items[0].flowSelections = [
    { nodeType: "service", nodeLabel: "زه‌کشی", serviceConfig: [{ title: "کشش", label: "24" }], addonToman: 500 },
    { nodeType: "category", selectedProductName: "حذف‌شده", selectedProduct: null },
  ];
  const o = order("SENT", items);
  const cards = customerItems(o);
  assert.equal(cards.length, 7);
  assert.deepEqual(cards[0].selections.map((s) => [s.name, s.detail, s.addon, s.parts]), [
    ["زه‌کشی", "کشش: 24", 500, []], ["حذف‌شده", "", 0, []],
  ]);
  assert.equal(reviewableProduct(o, items[0]).reviewKey, "product:p0");
  assert.equal(reviewableProduct(o, { itemType: "used_product", product: { _id: "u" } }).reviewKey, "used:u");
  assert.equal(reviewableProduct({ ...o, fulfillmentStatus: "PROCESSING" }, items[0]), null);
  assert.equal(reviewableProduct(o, { product: null }), null);
});

test("every order status of the model has a customer label", async () => {
  const { default: Order } = await import("../models/Order.js");
  const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
  const map = read("../src/components/modules/payments/constants.js").match(/FULFILLMENT_STATUS = \{([\s\S]*?)\n\}/)[1];
  const labelled = [...map.matchAll(/^\s*([A-Z_]+):/gm)].map((m) => m[1]);
  assert.deepEqual(labelled.sort(), [...Order.schema.path("fulfillmentStatus").enumValues].sort());
  assert.match(read("../src/components/modules/orders/index.jsx"), /import \{ FULFILLMENT_STATUS \} from '@\/components\/modules\/payments\/constants'/);
});

test("undelivered items of all open orders, with their buyer", async (t) => {
  const { default: Order } = await import("../models/Order.js");
  const { undeliveredItems } = await import("../services/undeliveredItems.js");
  const any = () => new mongoose.Schema({}, { strict: false });
  const User = mongoose.model("User", any());
  const Product = mongoose.model("Product", any());
  mongoose.model("UsedProduct", any());
  await mongoose.connect(mongo.getUri("shop"));
  t.after(() => mongoose.disconnect());

  const user = await User.create({ name: "علی", lastName: "کریمی", password: "secret" });
  const product = await Product.create({ name: "راکت" });
  const place = (trackingCode, fulfillmentStatus, quantity, buyer = user._id) => Order.create({
    user: buyer, trackingCode, fulfillmentStatus, paymentMethod: "BANK_RECEIPT", subtotalPrice: 1, totalPrice: 1,
    items: [{ product: product._id, quantity, unitPrice: 1 }],
  });
  const partial = await place("1", "PROCESSING", 3);
  const complete = await place("2", "SENT", 1);
  await place("3", "DELIVERED", 1); // no barcode, still fully delivered
  await place("4", "CANCELED", 1);
  await place("5", "WAITING", 2, new mongoose.Types.ObjectId()); // buyer deleted
  const scanned = (o, status, n) => ({
    productRef: product._id, trackingId: `S${n}`, barcode: `S${n}`, currentWarehouse: new mongoose.Types.ObjectId(),
    tenadorOrderId: String(o._id), orderItemIndex: 0, status,
  });
  const conn = await connectWarehouseDB();
  await getItemTrackingModel(conn).create([
    scanned(partial, "DELIVERED", 1), scanned(partial, "IN_TRANSIT", 2), scanned(complete, "DELIVERED", 3),
  ]);

  const rows = await undeliveredItems();
  assert.deepEqual(rows.map((r) => [r.order.trackingCode, r.line.name, r.quantity, r.order.user?.lastName]), [
    ["5", "راکت", 2, undefined], ["1", "راکت", 2, "کریمی"],
  ]);
  assert.equal(rows[1].order.user.password, undefined);

  // An unreachable warehouse is an error, never an empty list.
  const find = t.mock.method(getItemTrackingModel(conn), "find", () => { throw new Error("down"); });
  t.mock.method(console, "error", () => {});
  assert.equal(await undeliveredItems(), null);
  find.mock.restore();
});

// Last: it closes the warehouse connection.
test("a warehouse failure marks open orders as unknown, not as undelivered", async () => {
  await (await connectWarehouseDB()).close();
  await mongo.stop();
  const open = order("PROCESSING", [{ product: "a", quantity: 1 }]);
  const waiting = order("WAITING", [{ product: "a", quantity: 1 }]);
  const done = order("DELIVERED", [{ product: "a", quantity: 1 }]);
  await attachOrderDelivery([open, waiting, done]);
  assert.equal(open.deliveryUnavailable, true);
  assert.equal(waiting.deliveryUnavailable, undefined);
  assert.equal(done.deliveryUnavailable, undefined);
});
