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
