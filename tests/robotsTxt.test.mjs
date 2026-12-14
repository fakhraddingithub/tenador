import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_ROBOTS_TXT, validateRobotsTxt } from "../src/lib/seo/robotsTxt.js";

// خروجیِ src/app/robots.js پیش از این تغییر (resolveRobots ِ خودِ Next)، با SITE_URL پیش‌فرض.
const BEFORE = readFileSync(new URL("./fixtures/robots-before.txt", import.meta.url), "utf8").replace(/\r\n/g, "\n");

test("the default is byte-identical to what robots.js served", () => {
  assert.equal(DEFAULT_ROBOTS_TXT, BEFORE);
});

test("the default passes validation with no warnings", () => {
  const { errors, warnings } = validateRobotsTxt(DEFAULT_ROBOTS_TXT);
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, []);
});

test("a missing Sitemap line is an error", () => {
  const { errors } = validateRobotsTxt("User-agent: *\nDisallow: /p-admin/\n");
  assert.ok(errors.some((e) => /Sitemap/.test(e)));
});

test("a sitemap on another host is an error", () => {
  const { errors } = validateRobotsTxt("User-agent: *\nSitemap: https://evil.com/sitemap.xml\n");
  assert.ok(errors.length > 0);
});

test("an unknown directive is an error and names its line", () => {
  const { errors } = validateRobotsTxt("User-agent: *\nDisalow: /x\nSitemap: https://tenador.com/sitemap.xml\n");
  assert.ok(errors.some((e) => /2/.test(e) && /Disalow/.test(e)));
});

test("a rule before any User-agent is an error", () => {
  const { errors } = validateRobotsTxt("Disallow: /x\nUser-agent: *\nSitemap: https://tenador.com/sitemap.xml\n");
  assert.ok(errors.some((e) => /User-agent/.test(e)));
});

test("blocking the whole site for every crawler is a warning, not an error", () => {
  const { errors, warnings } = validateRobotsTxt("User-agent: *\nDisallow: /\nSitemap: https://tenador.com/sitemap.xml\n");
  assert.deepEqual(errors, []);
  assert.equal(warnings.length, 1);
});

test("CRLF and trailing spaces are normalised; comments and blank lines are kept", () => {
  const { text, errors } = validateRobotsTxt("# note\r\nUser-agent: *  \r\n\r\nAllow: /\r\nSitemap: https://tenador.com/sitemap.xml");
  assert.deepEqual(errors, []);
  assert.equal(text, "# note\nUser-agent: *\n\nAllow: /\nSitemap: https://tenador.com/sitemap.xml\n");
});

test("an empty text is an error (the default is restored by resetting, not by saving nothing)", () => {
  assert.ok(validateRobotsTxt("   ").errors.length > 0);
});
