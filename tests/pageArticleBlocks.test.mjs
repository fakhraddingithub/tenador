/**
 * tests/pageArticleBlocks.test.mjs
 *
 * بخشِ «بلوک‌های مقاله» در صفحات اطلاع‌رسانی: بخش‌های پیش‌فرض دست‌نخورده می‌مانند،
 * بلوک‌های مقاله از همان اعتبارسنجِ مقاله می‌گذرند، «هدر» راه ندارد و رندرکننده و
 * ویرایشگر به همان اجزای مقاله وصل‌اند.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";

register("./aliasHooks.mjs", import.meta.url);

const { sanitizePageSections } = await import("../src/lib/pageSectionsValidation.js");
const { PAGE_ARTICLE_BLOCK_TYPES } = await import("../src/lib/pageArticleBlocks.js");
const { BLOCK_DOCUMENT_TARGETS, blockArraysOf } = await import("../src/lib/blockDocumentTargets.js");
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const hero = { id: "h1", type: "hero", title: "درباره ما", image: "", align: "center" };
const faq = { id: "f1", type: "faq", items: [{ q: "س", a: "ج" }] };

test("default sections pass through untouched", () => {
  const { sections, error } = sanitizePageSections([hero, faq]);
  assert.equal(error, null);
  assert.deepEqual(sections, [hero, faq]);
});

test("an article section is sanitized like an article, header dropped, extra keys stripped", () => {
  const { sections, error } = sanitizePageSections([
    hero,
    {
      id: "a1",
      type: "articleBlocks",
      junk: "x",
      blocks: [
        { id: "hd", type: "header", version: 1, data: { title: "H", url: "" } },
        { id: "p", type: "paragraph", version: 1, data: { text: "سلام" } },
      ],
    },
  ]);
  assert.equal(error, null);
  assert.equal(sections[0], hero);
  assert.deepEqual(Object.keys(sections[1]).sort(), ["blocks", "id", "type"]);
  assert.deepEqual(sections[1].blocks.map((block) => block.type), ["paragraph"]);
});

test("an invalid article block rejects the whole save", () => {
  const { error } = sanitizePageSections([{ id: "a1", type: "articleBlocks", blocks: [{ id: "x", type: "nope", data: {} }] }]);
  assert.ok(error);
});

test("the editor offers every article block except header, merged included", () => {
  assert.ok(!PAGE_ARTICLE_BLOCK_TYPES.includes("header"));
  assert.ok(PAGE_ARTICLE_BLOCK_TYPES.includes("merged"));
  assert.ok(PAGE_ARTICLE_BLOCK_TYPES.includes("productSlider"));
});

test("block migrations walk article sections of CMS pages", () => {
  const target = BLOCK_DOCUMENT_TARGETS.find((item) => item.collection === "pagecontents");
  const blocks = [{ id: "p", type: "paragraph" }];
  const arrays = blockArraysOf({ sections: [hero, { type: "articleBlocks", blocks }] }, target).filter(Boolean);
  assert.deepEqual(arrays, [blocks]);
});

test("wiring: save route sanitizes, renderer and editor use the article components", () => {
  assert.match(read("src/app/api/admin/pages/route.js"), /sanitizePageSections\(body\.sections\)/);
  assert.match(read("src/components/pages/SectionRenderer.jsx"), /case "articleBlocks":\s*return <ArticleBlocksSection/);
  assert.match(read("src/components/pages/ArticleBlocksSection.jsx"), /ArticleBlockRenderer/);
  const editor = read("src/components/admin/pages/PageEditor.jsx");
  assert.match(editor, /<BlockEditor/);
  assert.match(editor, /استفاده از بلوک‌های مقالات/);
});
