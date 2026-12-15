import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

register("./seoHooks.mjs", import.meta.url);
process.env.NEXT_PUBLIC_SITE_URL = "https://tenador.com";

const { validateRedirect } = await import("../src/lib/seo/redirects.js");

const r = (source, destination, extra = {}) => ({ _id: extra._id || new mongoose.Types.ObjectId().toString(), source, destination, type: 301, active: true, ...extra });

// ─── validation ───
test("a valid redirect is normalised", () => {
  const { redirect, errors } = validateRedirect({ source: "https://www.tenador.com/%D8%B1%D8%A7%DA%A9%D8%AA/?x=1", destination: "/tennis/racket", type: 302 }, []);
  assert.deepEqual(errors, {});
  assert.deepEqual(redirect, { source: "/راکت", destination: "/tennis/racket", type: 302, active: true, note: "" });
});

test("type defaults to 301 and only 301/302 are accepted", () => {
  assert.equal(validateRedirect({ source: "/a", destination: "/b" }, []).redirect.type, 301);
  assert.ok(validateRedirect({ source: "/a", destination: "/b", type: 307 }, []).errors.type);
});

test("duplicate, self, loop and chain are rejected", () => {
  const existing = [r("/a", "/b"), r("/c", "/d")];
  assert.ok(validateRedirect({ source: "/a", destination: "/x" }, existing).errors.source, "duplicate");
  assert.ok(validateRedirect({ source: "/s", destination: "https://tenador.com/s/" }, existing).errors.destination, "self");
  assert.match(validateRedirect({ source: "/b", destination: "/a" }, existing).errors.destination, /حلقه/, "loop A→B, B→A");
  assert.ok(validateRedirect({ source: "/x", destination: "/c" }, existing).errors.destination, "chain: destination is itself redirected");
  assert.ok(validateRedirect({ source: "/d", destination: "/y" }, existing).errors.source, "chain: something already redirects to this source");
});

test("editing a redirect does not collide with itself", () => {
  const self = r("/a", "/b");
  assert.deepEqual(validateRedirect({ _id: self._id, source: "/a", destination: "/z" }, [self]).errors, {});
});

test("inactive redirects do not form chains, but still reserve their source", () => {
  const off = r("/c", "/d", { active: false });
  assert.deepEqual(validateRedirect({ source: "/x", destination: "/c" }, [off]).errors, {});
  assert.ok(validateRedirect({ source: "/c", destination: "/y" }, [off]).errors.source);
});

test("protected and unusable sources are rejected", () => {
  for (const source of ["/api/x", "/p-admin", "/p-admin/seo", "/p-user/orders", "/_next/static/x", "/", "/file.pdf", "https://evil.com/a", ""]) {
    assert.ok(validateRedirect({ source, destination: "/b" }, []).errors.source, source);
  }
});

test("destination: a relative path or absolute https; never javascript: or protocol-relative", () => {
  assert.deepEqual(validateRedirect({ source: "/a", destination: "https://example.com/x" }, []).errors, {});
  assert.deepEqual(validateRedirect({ source: "/a", destination: "/b?x=1" }, []).errors, {});
  for (const destination of ["http://example.com", "//evil.com", "javascript:alert(1)", "b", ""]) {
    assert.ok(validateRedirect({ source: "/a", destination }, []).errors.destination, destination);
  }
});

// ─── map loader + middleware ───
let db;
let SeoRedirect;
let loader;
let middleware;
let NextRequest;

before(async () => {
  db = await MongoMemoryServer.create();
  process.env.MONGODB_URI_TENADOR = db.getUri();
  await mongoose.connect(db.getUri());
  global._mongooseCache = { conn: mongoose, promise: Promise.resolve(mongoose) };
  SeoRedirect = (await import("../models/SeoRedirect.js")).default;
  await SeoRedirect.create([
    { source: "/راکت-قدیمی", destination: "/tennis/racket", type: 301 },
    { source: "/old-sale", destination: "/collection/summer?utm=a", type: 302 },
    { source: "/off", destination: "/x", type: 301, active: false },
  ]);
  loader = await import("../src/lib/seo/redirectMap.js");
  ({ middleware } = await import("../src/middleware.js"));
  ({ NextRequest } = await import("next/server"));
}, { timeout: 180000 });
after(async () => { await mongoose.disconnect(); await db?.stop(); });

const request = (path) => new NextRequest(new URL(path, "https://tenador.com"));

test("the map holds active redirects only", async () => {
  loader.clearRedirectMapCache();
  const map = await loader.getRedirectMap();
  assert.deepEqual([...map.keys()].sort(), ["/old-sale", "/راکت-قدیمی"]);
});

test("middleware: 301 with the query preserved, Persian source matched from an encoded URL", async () => {
  loader.clearRedirectMapCache();
  const res = await middleware(request(`/${encodeURIComponent("راکت-قدیمی")}/?page=2`));
  assert.equal(res.status, 301);
  assert.equal(res.headers.get("location"), "https://tenador.com/tennis/racket?page=2");
});

test("middleware: 302, destination query kept and request query appended", async () => {
  const res = await middleware(request("/old-sale?ref=x"));
  assert.equal(res.status, 302);
  assert.equal(res.headers.get("location"), "https://tenador.com/collection/summer?utm=a&ref=x");
});

test("middleware: a page without a redirect passes through", async () => {
  const res = await middleware(request("/tennis"));
  assert.equal(res.headers.get("x-middleware-next"), "1");
  assert.equal((await middleware(request("/off"))).headers.get("x-middleware-next"), "1");
});

test("middleware: admin and user areas keep their login gate", async () => {
  for (const path of ["/p-admin/seo", "/p-user/orders"]) {
    const res = await middleware(request(path));
    assert.equal(res.status, 307);
    assert.match(res.headers.get("location"), /\/login-register\?callbackUrl=/);
  }
});

test("middleware: a database that never answers does not hold the request", async () => {
  loader.clearRedirectMapCache();
  const cache = global._mongooseCache;
  Object.assign(cache, { conn: null, promise: new Promise(() => {}) });
  const started = Date.now();
  const res = await middleware(request("/old-sale"));
  assert.equal(res.headers.get("x-middleware-next"), "1");
  assert.ok(Date.now() - started < 1000, `waited ${Date.now() - started}ms`);
  // a second request while that load is still pending must not wait either
  const again = Date.now();
  await middleware(request("/tennis"));
  assert.ok(Date.now() - again < 1000);
  Object.assign(cache, { conn: mongoose, promise: Promise.resolve(mongoose) });
  loader.clearRedirectMapCache();
});

test("middleware: database down → the page is served, never an error", async () => {
  // configs/db.js نگه‌داشتِ همین شیء را دارد؛ پس ویژگی‌هایش عوض می‌شود، نه خودِ شیء.
  loader.clearRedirectMapCache();
  const cache = global._mongooseCache;
  const down = Promise.reject(new Error("db down"));
  down.catch(() => {});
  Object.assign(cache, { conn: null, promise: down });
  const res = await middleware(request("/old-sale"));
  assert.equal(res.headers.get("x-middleware-next"), "1");
  Object.assign(cache, { conn: mongoose, promise: Promise.resolve(mongoose) });
});

test("the middleware matcher covers public pages and skips assets and the API", async () => {
  const { config } = await import("../src/middleware.js");
  assert.deepEqual(config.matcher, ["/p-user/:path*", "/p-admin/:path*", "/((?!_next/|api/|.*\\.[a-zA-Z0-9]+$).*)"]);
  assert.equal(config.runtime, "nodejs");
});

test("SeoRedirect is registered, so ensure:indexes builds its unique source index", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../models/registerModels.js", import.meta.url), "utf8");
  assert.match(source, /import "base\/models\/SeoRedirect";/);
});
