// Hooks for the SEO suites: aliases, a pass-through next/cache, and an empty
// model registry.
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { resolve as resolveAlias } from "./aliasHooks.mjs";

const MONGOOSE_URL = pathToFileURL(createRequire(import.meta.url).resolve("mongoose")).href;

export async function resolve(specifier, context, next) {
  if (specifier === "next/cache") return { url: "test:next-cache", shortCircuit: true };
  if (specifier === "next/navigation") return { url: "test:next-navigation", shortCircuit: true };
  // models/Athlete.js is CommonJS; services that import it only need the model name.
  if (specifier === "base/models/Athlete") return { url: "test:athlete-model", shortCircuit: true };
  // middleware imports next/server without an extension, which bare ESM cannot resolve.
  if (specifier === "next/server") return next("next/server.js", context);
  // utils/auth pulls jsonwebtoken (CommonJS named exports); the SEO suites never verify tokens.
  if (specifier === "base/utils/auth") return { url: "test:auth", shortCircuit: true };
  // Admin-route suites drive the permission gate and record revalidation through globals.
  if (specifier === "@/lib/requireAdminPermission") return { url: "test:gate", shortCircuit: true };
  if (specifier === "@/lib/revalidate") return { url: "test:revalidate", shortCircuit: true };
  return resolveAlias(specifier, context, next);
}

export async function load(url, context, next) {
  if (url === "test:next-cache") {
    return {
      format: "module", shortCircuit: true,
      source: "export const unstable_cache = (fn) => fn; export const revalidateTag = () => {}; export const revalidatePath = () => {};",
    };
  }
  if (url === "test:next-navigation") {
    return { format: "module", shortCircuit: true, source: "export const notFound = () => { throw new Error('NEXT_NOT_FOUND'); }; export const permanentRedirect = () => {}; export const redirect = () => {};" };
  }
  if (url === "test:gate") {
    return {
      format: "module", shortCircuit: true,
      source: `export default async function requireAdminPermission(key) {
        const granted = globalThis.__seoGranted || [];
        globalThis.__seoGateCalls?.push(key);
        if (!granted.includes(key)) return { actor: null, denied: new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }) };
        return { actor: { _id: "000000000000000000000001" }, ctx: {}, denied: null };
      }`,
    };
  }
  if (url === "test:revalidate") {
    return {
      format: "module", shortCircuit: true,
      source: "export function revalidateContent(tags) { (globalThis.__seoRevalidated ||= []).push(...(tags || [])); } export async function purgeSportPagesCdn() { globalThis.__seoCdnPurged = (globalThis.__seoCdnPurged || 0) + 1; }",
    };
  }
  if (url === "test:auth") {
    return { format: "module", shortCircuit: true, source: "export const verifyToken = () => null;" };
  }
  if (url === "test:athlete-model") {
    return {
      format: "module", shortCircuit: true,
      source: `import mongoose from ${JSON.stringify(MONGOOSE_URL)}; export default mongoose.models.Athlete || mongoose.model("Athlete", new mongoose.Schema({ name: String, title: String, slug: String, photo: String }, { strict: false }));`,
    };
  }
  // Each suite imports the real schemas it seeds; the production registry also
  // pulls legacy CommonJS models that bare Node cannot evaluate.
  if (url.endsWith("/models/registerModels.js")) {
    return { format: "module", shortCircuit: true, source: "export {};" };
  }
  return next(url, context);
}
