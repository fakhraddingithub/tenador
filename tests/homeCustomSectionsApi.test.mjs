// Home custom sections: the real admin routes → the real schema (ArticleBlockSchema) on an
// in-memory mongo, then the public read's query. Run: npm run test:home-custom-sections
import test, { before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { register } from "node:module";
import vm from "node:vm";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

register("./aliasHooks.mjs", import.meta.url);
const { default: HomeCustomSection } = await import("../models/HomeCustomSection.js");
const homeLib = await import("../src/lib/homeCustomSections.js");
const articleValidation = await import("../src/lib/articleValidation.js");

let server, list, one, service, permissions, revalidated;

async function load(path, deps) {
  const context = vm.createContext({ console: { ...console, error() {}, warn() {} }, Date, URL, process, JSON });
  const modules = new Map();
  const dependency = async (name) => {
    if (modules.has(name)) return modules.get(name);
    if (!deps[name]) throw new Error(`Missing dependency: ${name}`);
    const m = new vm.SyntheticModule(Object.keys(deps[name]), function () {
      for (const [key, value] of Object.entries(deps[name])) this.setExport(key, value);
    }, { context });
    modules.set(name, m);
    await m.link(() => {});
    await m.evaluate();
    return m;
  };
  const source = new vm.SourceTextModule(await readFile(new URL(path, import.meta.url), "utf8"), { context, importModuleDynamically: dependency });
  await source.link(dependency);
  await source.evaluate();
  return source.namespace;
}

const apiError = (message, status = 400, extra) => ({ body: { message, ...extra }, status });

before(async () => {
  server = await MongoMemoryServer.create();
  await mongoose.connect(server.getUri(), { dbName: "home-custom-sections" });
  const deps = {
    mongoose: { isValidObjectId: mongoose.isValidObjectId },
    "next/server": { NextResponse: { json: (body, options = {}) => ({ body: JSON.parse(JSON.stringify(body)), status: options.status || 200 }) } },
    "base/configs/db": { default: async () => {} },
    "base/models/HomeCustomSection": { default: HomeCustomSection },
    "@/lib/requireAdminPermission": { default: async (key) => { permissions.push(key); return { denied: null }; } },
    "@/lib/apiError": { apiError, handleApiError: (error) => { throw error; } },
    "@/lib/articleValidation": articleValidation,
    "@/lib/homeCustomSections": homeLib,
    "@/lib/homeCustomSectionsRevalidate": { revalidateHomeCustomSections: () => { revalidated += 1; } },
  };
  list = await load("../src/app/api/admin/home-custom-sections/route.js", deps);
  one = await load("../src/app/api/admin/home-custom-sections/[id]/route.js", deps);
  service = await load("../services/homeCustomSections.service.js", { ...deps, "next/cache": { unstable_cache: (fn) => fn } });
}, { timeout: 180000 });

beforeEach(async () => {
  permissions = [];
  revalidated = 0;
  await HomeCustomSection.deleteMany({});
});
after(async () => { await mongoose.disconnect(); await server?.stop(); });

const req = (body) => ({ json: async () => body });
const ctx = (id) => ({ params: Promise.resolve({ id: String(id) }) });
const paragraph = (id, text = "سلام") => ({ id, type: "paragraph", version: 1, data: { text } });

test("create → starts disabled, empty, at the end of its slot", async () => {
  const a = await list.POST(req({ name: "اول", position: "afterHero" }));
  const b = await list.POST(req({ name: "دوم", position: "afterHero" }));
  assert.equal(a.status, 201);
  assert.deepEqual([a.body.section.order, b.body.section.order], [0, 1]);
  assert.equal(a.body.section.enabled, false);
  assert.equal((await list.POST(req({ name: "", position: "afterHero" }))).status, 400);
  assert.equal((await list.POST(req({ name: "x", position: "nowhere" }))).status, 400);
  assert.deepEqual(permissions, Array(4).fill("homeCustomSections.edit"));
});

test("blocks save through the article validator; header dropped; meta untouched", async () => {
  const { body } = await list.POST(req({ name: "س", position: "top" }));
  const id = body.section._id;
  const saved = await one.PUT(req({ blocks: [{ id: "h", type: "header", version: 1, data: { title: "H", url: "" } }, paragraph("p")] }), ctx(id));
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.body.blocks.map((block) => block.type), ["paragraph"]);
  const stored = await HomeCustomSection.findById(id).lean();
  assert.equal(stored.blocks[0].data.text, "سلام");
  assert.equal(stored.name, "س");
  assert.equal(stored.position, "top");
  assert.equal(revalidated, 1);

  const bad = await one.PUT(req({ blocks: [{ id: "x", type: "nope", data: {} }] }), ctx(id));
  assert.equal(bad.status, 400);
  assert.equal((await HomeCustomSection.findById(id).lean()).blocks.length, 1, "a rejected save wrote nothing");
});

test("meta edit keeps blocks; moving slot puts it last there", async () => {
  await list.POST(req({ name: "قدیمی", position: "bottom" }));
  const { body } = await list.POST(req({ name: "س", position: "top" }));
  const id = body.section._id;
  await one.PUT(req({ blocks: [paragraph("p")] }), ctx(id));
  const moved = await one.PUT(req({ position: "bottom", enabled: true, name: "تازه" }), ctx(id));
  assert.equal(moved.status, 200);
  const stored = await HomeCustomSection.findById(id).lean();
  assert.deepEqual([stored.position, stored.order, stored.enabled, stored.name, stored.blocks.length], ["bottom", 1, true, "تازه", 1]);
});

test("reorder within a slot, GET, delete, unknown id", async () => {
  const a = (await list.POST(req({ name: "a", position: "top" }))).body.section._id;
  const b = (await list.POST(req({ name: "b", position: "top" }))).body.section._id;
  assert.equal((await list.PATCH(req({ ids: [b, a] }))).status, 200);
  const listed = await list.GET();
  assert.deepEqual(listed.body.sections.map((s) => s.name), ["b", "a"]);
  assert.equal(listed.body.sections[0].blockCount, 0);
  assert.equal((await list.PATCH(req({ ids: [a, a] }))).status, 400);

  const got = await one.GET(req(), ctx(a));
  assert.deepEqual(got.body.blocks, []);
  assert.equal(got.body.section.name, "a");
  assert.equal((await one.DELETE(req(), ctx(a))).status, 200);
  assert.equal((await one.GET(req(), ctx(a))).status, 404);
  assert.equal((await one.GET(req(), ctx("not-an-id"))).status, 404);
});

test("the homepage read returns what the page renders: enabled, non-empty, in order", async () => {
  const make = async (name, position, enabled, blocks) => {
    const id = (await list.POST(req({ name, position }))).body.section._id;
    await one.PUT(req({ enabled, blocks }), ctx(id));
    return id;
  };
  const shown = await make("نمایش", "afterHero", true, [paragraph("p")]);
  await make("پیش‌نویس", "afterHero", false, [paragraph("p")]);
  await make("خالی", "afterHero", true, []);

  const grouped = homeLib.groupHomeCustomSections(await service.getHomeCustomSections());
  assert.deepEqual(Object.keys(grouped), ["afterHero"]);
  assert.deepEqual(grouped.afterHero.map((section) => String(section._id)), [shown]);
  assert.equal(grouped.afterHero[0].blocks[0].data.text, "سلام");
});
