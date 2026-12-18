/**
 * tests/homeCustomSections.test.mjs
 *
 * سکشن‌های کاستومِ صفحه اصلی: هر جایگاه در page.js واقعاً رندر می‌شود، فیلدها با
 * قاعده‌ی undefined ≠ مقدار سنجیده می‌شوند، «هدر» راه ندارد، کلیدها در رجیستری و
 * نگاشتِ API هستند، و مهاجرت‌های بلوک این کالکشن را هم می‌پیمایند.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";

register("./aliasHooks.mjs", import.meta.url);

const lib = await import("../src/lib/homeCustomSections.js");
const { BLOCK_DOCUMENT_TARGETS } = await import("../src/lib/blockDocumentTargets.js");
const { PERMISSION_MODULES, ADMIN_ROUTE_PERMISSIONS } = await import("../src/lib/permissions.js");
const { ADMIN_API_PERMISSIONS } = await import("../src/lib/apiPermissions.js");
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("every slot is rendered on the homepage, in the declared order", () => {
  const page = read("src/app/(Site)/page.js");
  const positions = lib.HOME_CUSTOM_SECTION_SLOT_KEYS.map((key) => page.indexOf(`slot("${key}")`));
  assert.ok(positions.every((at) => at > 0), "a slot key is missing from page.js");
  assert.deepEqual([...positions].sort((a, b) => a - b), positions, "slots out of order in page.js");
});

test("meta: undefined leaves a key alone, bad values are refused", () => {
  assert.deepEqual(lib.sanitizeHomeCustomSectionMeta({}), { meta: {}, error: null });
  assert.deepEqual(lib.sanitizeHomeCustomSectionMeta({ name: "  الف ", position: "afterHero", enabled: true }).meta, { name: "الف", position: "afterHero", enabled: true });
  assert.ok(lib.sanitizeHomeCustomSectionMeta({}, { requireName: true }).error);
  assert.ok(lib.sanitizeHomeCustomSectionMeta({ name: "  " }).error);
  assert.ok(lib.sanitizeHomeCustomSectionMeta({ position: "nowhere" }).error);
  assert.ok(lib.sanitizeHomeCustomSectionMeta({ enabled: "yes" }).error);
  assert.ok(lib.sanitizeHomeCustomSectionMeta({ order: -1 }).error);
});

test("grouping keeps only enabled, non-empty sections in a known slot, in order", () => {
  const p = [{ id: "p", type: "paragraph", data: {} }];
  const grouped = lib.groupHomeCustomSections([
    { _id: 1, position: "top", enabled: true, blocks: p },
    { _id: 2, position: "top", enabled: true, blocks: p },
    { _id: 3, position: "top", enabled: false, blocks: p },
    { _id: 4, position: "afterHero", enabled: true, blocks: [] },
    { _id: 5, position: "gone", enabled: true, blocks: p },
  ]);
  assert.deepEqual(Object.keys(grouped), ["top"]);
  assert.deepEqual(grouped.top.map((s) => s._id), [1, 2]);
});

test("header is not offered, and the API drops it", () => {
  assert.ok(!lib.HOME_CUSTOM_SECTION_BLOCK_TYPES.includes("header"));
  assert.ok(lib.HOME_CUSTOM_SECTION_BLOCK_TYPES.includes("productSlider"));
  assert.match(read("src/app/api/admin/home-custom-sections/[id]/route.js"), /block\.type !== "header"/);
});

test("permission keys exist and every handler is mapped", () => {
  const module = PERMISSION_MODULES.find((item) => item.key === "homeCustomSections");
  assert.ok(module, "module missing from the registry");
  assert.deepEqual(ADMIN_ROUTE_PERMISSIONS["/p-admin/admin-home/custom-sections"], ["homeCustomSections.view"]);
  assert.equal(ADMIN_API_PERMISSIONS["/admin/home-custom-sections"].POST, "homeCustomSections.edit");
  assert.equal(ADMIN_API_PERMISSIONS["/admin/home-custom-sections/[id]"].PUT, "homeCustomSections.edit");
});

test("block migrations walk custom sections", () => {
  const target = BLOCK_DOCUMENT_TARGETS.find((item) => item.collection === "homecustomsections");
  assert.deepEqual(target?.paths, ["blocks"]);
});
