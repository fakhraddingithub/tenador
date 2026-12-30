# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev          # Start Next.js dev server
npm run build        # Production build
npm run lint         # ESLint (next/core-web-vitals)
npm test             # Jest test suite (node env; tests/setup.js spins up mongodb-memory-server)
npm run test:product-creation                # Product create + edit end to end (needs a replica set)
npm test -- tests/paymentWorkflow.test.js   # Run a single test file
npm test -- -t "name of test"                # Run tests matching a name
npm run test:sender-address                  # Sender-address validation (print flow)
npm run test:comment-photos-replies          # Comment photos + replies (real mongo, real Comment schema)
npm run test:db      # Test MongoDB connection
npm run check:mongodb # Inspect MongoDB collections/state

# Database migrations (run when needed)
npm run migrate:used-products
npm run migrate:coach-codes
npm run migrate:category-sport   # Drops global slug unique indexes, adds per-sport compound indexes (required in prod)
npm run check:tracking-variant-refs        # Dry-run: warehouse barcodes whose variantRef points at a deleted variant
npm run repair:tracking-variant-refs       # Repoint them at the current variant (matched via the warehouse's variantKey snapshot)
npm run check:order-variant-snapshots      # Dry-run: order lines showing a blank variant (deleted variant, no snapshot)
npm run backfill:order-variant-snapshots   # Fill variantSnapshot where another order line proves the attributes
npm run check:article-image-dimensions    # Dry-run: report article/brand image blocks missing width+height
npm run migrate:article-image-dimensions  # Backfill those dimensions (idempotent); revalidate the `articles` tag afterwards
npm run check:remove-seller-role          # Dry-run: data still referencing the removed `seller` role
npm run migrate:remove-seller-role        # Move those references to `store` (users, discount rules, broadcasts, review-credit config)
npm run check:remove-tab-item-prompts     # Dry-run: custom-tab items still holding the removed per-item AI prompt
npm run migrate:remove-tab-item-prompts   # $unset them (idempotent)
npm run check:legacy-blocks               # Dry-run: removed article/brochure block types and what each becomes
npm run migrate:legacy-blocks             # Convert them (run right after deploying — see «Block consolidation»)

# Background workers (must run separately from the web process)
npm run worker:prices
npm run worker:discounts
npm run worker:installment-reminders   # Sends installment due-date reminders
npm run worker:review-followup         # Sends "did your order arrive?" follow-up 3 days after delivery
```

`installment-reminders` and `review-followup` are periodic scans (not BullMQ), designed to be triggered by an external scheduler rather than run continuously. In production they run via **Vercel Cron** (`vercel.json`), which calls `GET /api/cron/installment-reminders` and `GET /api/cron/review-followup` — both check an `Authorization: Bearer $CRON_SECRET` header (Vercel sets this automatically when `CRON_SECRET` is configured as a project env var) and 401 otherwise. The `npm run worker:*` scripts remain for local/manual runs. `GET /api/cron/product-images` (same auth) deletes ImageKit files that product MCP jobs imported but no product uses (`src/lib/productJobs/imageCleanup.js`); it has no worker script. `GET /api/cron/discount-selections` (same auth) is described in «Discount rules».

## Architecture

### Route Groups

Three route groups under `src/app/`:

- `(Site)/` — Public storefront (sports, products, articles, athletes, auth, second-hand)
- `(Admin-Panel)/p-admin/` — Admin dashboard, protected by role check in each route
- `(User-Dashboard)/p-user/` — User account pages, protected by `middleware.js`

`middleware.js` only guards `/p-user/*` — it redirects to `/login-register` if the `accessToken` cookie is absent. Admin routes validate the admin session inside their own API handlers.

### Authentication

Custom JWT, **not next-auth**. Flow:

1. Login/register via `/api/auth/*` routes (phone+password or Google OAuth)
2. Server sets `accessToken` + `refreshToken` as httpOnly cookies (15-day expiry)
3. Client reads current user via `GET /api/auth/profile`
4. `UserProvider` (client component in `src/components/auth/`) wraps the app; provides `useUser()` hook
5. Optimistic hydration from localStorage prevents flash of logged-out state

Token utilities live in `utils/auth.js` (bcryptjs for passwords, jsonwebtoken for tokens).

**Admin authorization:** API handlers gate admin access by calling `requireAdmin()` from `src/lib/requireAdmin.js`. It re-checks `user.role === "admin"` via a fresh DB lookup — the JWT alone is **not** trusted for role. `src/lib/permissions.js` is the single source of truth for the fine-grained permission registry (keys like `products.edit`), stored on `AdminRole` as an array of string keys; adding a module/permission means editing only that file (no schema change). Note enforcement of these per-permission keys is staged and may not be applied on every route yet — confirm before relying on it.

### Database

Mongoose v9 connecting to MongoDB. Connection is cached in `global._mongooseCache` (module-level) to survive hot-reload in dev and prevent connection exhaustion in serverless. Config is in `configs/db.js` with pool size tuned for Vercel (`maxPoolSize: 5`).

All models are in `models/`. **Always import `models/registerModels.js` before using any model** — it registers all schemas as side-effects to prevent tree-shaking from dropping model definitions at build time.

Three separate MongoDB URIs: `MONGODB_URI_TENADOR` (primary), `MONGODB_URI_LOCAL` (dev), `MONGODB_URI_WAREHOUSE` (separate warehouse DB).

### Caching Strategy

Server data is cached with Next.js `unstable_cache` in `services/` and `src/lib/*Service.js` files:

| Layer | TTL | Tags |
|---|---|---|
| Navbar | 600s | `navbar` |
| Banners | 3600s | `banners` |
| Product by slug | 300s | `products` |
| Page data by slug | 300s | `products,sports,categories,brands` |
| Series | 300s | `products,series,sports` |

After any admin mutation, call `revalidateContent(tags)` from `src/lib/revalidate.js` to purge relevant cache tags immediately.

**Persian URLs need Next 16.3.1 or newer.** Next sends a page's path as a cache tag in an HTTP header. Before 16.3.1
the tag kept the decoded Persian slug, which a header cannot carry, so on Vercel every Data Cache read and write of
that page failed silently: nearly all product pages rebuilt the navbar, product and exchange rate from the database on
every view (about 900ms for the navbar alone), while `/api/navbar` and a local build looked fine. Local builds use the
file-system cache and cannot reproduce this, so check it on a deployment. `revalidatePath` encodes the same way, so
Persian paths still match.

**Whatever `getProductBySlug` populates must purge `products`.** It caches the brand, serie, limited edition, sport,
athlete and category inside the product for hours, so saving any of them has to include the `products` tag.
`tests/productPageLoading.test.mjs` fails if one of those routes drops it.

**The root brand and sport page read through the cache too.** `resolvePageContext` (is this slug a sport, a brand…)
is cached across requests under every tag it resolves, but only when it finds something: a miss is thrown inside the
cache and turned into `notFound` outside it, so arbitrary root URLs never leave an entry. Published brochures are
cached under `brands` / `sports`, which the brochure routes purge, and the products, articles and reviews inside
blocks come from `getCachedBlockEntities` (300s, the same tags as an article). Admin previews keep calling
`resolveArticleEntities` directly, so they always show live data. `npm run test:page-context-cache`.

`tsconfig.json` sets `ignoreDeprecations: "6.0"` because TypeScript 6 reports `baseUrl` as an error during the build.
Removing `baseUrl` instead could break imports that resolve from the repo root.

**Do not use `fetch()` inside server components to call your own API routes.** Call service functions or DB queries directly — this avoids a double round-trip (HTTP + DB) and was a deliberate performance fix.

### Pricing

`services/priceEngine.js` computes prices server-side (base price in Toman, discount rules, exchange rate conversion from USD). Results are precomputed and stored in `PriceCache` model. BullMQ workers (`workers/priceWorker.js`, `workers/discountWorker.js`) handle async recalculation when products or discount rules change.

### Discount rules: several product-selection rules, one `targets` list

A discount rule is created and edited on its own page (`/p-admin/discounts/rules/new`, `…/rules/[ruleId]`,
`DiscountRuleEditor`); the other three tabs of `/p-admin/discounts` keep modal forms. All four lists render `DiscountRow`.

For `type: "product"` the admin writes rules exactly like a collection's (`ProductRulesEditor`, shared with `EventForm`,
without include/exclude) and sees every matched product as a card. Stored as `productSelection: { rules, excludedIds }`.
**The price engine never reads it**: the server resolves it and writes the result to `targets`.

| file | role |
|---|---|
| `src/lib/productSelectionRules.js` | pure: rule types, empty value, `cleanRuleValue`, `sanitizeProductSelection` |
| `src/lib/discountRuleInput.js` | pure: `normalizeDiscountRule(body, current)`, run by both the page and the API; whitelisted fields only |
| `services/discountSelection.service.js` | `prepareDiscountRule` (validate, resolve), `syncDiscountSelections` |

- **`targets` is kept fresh by `revalidateContent`**: any purge of `products` re-resolves the selections after the response
  (`after()`), and purges prices again only if something changed. `GET /api/cron/discount-selections` does it nightly for
  rules that move on their own (new, bestseller). A new product write path must purge `products`, as before.
- The sync writes with `{ _id, updatedAt }` in the filter and never bumps `updatedAt`, so an admin's save always wins.
- A rule with `targets` and no `productSelection` is an older fixed list. It keeps working, is never synced, and opens on the
  page as one «محصولات مشخص» rule. No migration.
- A selection may follow another discount («بر اساس قانون تخفیف»), but not itself and not a rule that follows another.
- `undefined ≠ null` in PATCH: an unsent field is untouched, `{ active }` alone is a valid edit.
- **`discount.kind: "amount"` is in EUR** (the engine converts it), `maxAmount` is in Toman.

**Conditions.** `ruleConditionsPass` (`utils/discountMatch.js`) checks the usage limit and the minimum cart for every rule type;
"first order only" needs a query and is checked in `loadActiveRules`.

| condition | where it applies |
|---|---|
| `usageLimit` | everywhere; a full rule is skipped and the next one takes its place |
| `conditions.minCartValue` | cart and checkout only (there is no cart on a product page or a list) |
| `conditions.onlyFirstOrders` | product page, cart and checkout of a signed-in user with no other non-canceled order; never in the cached lists or for a guest |
| type `variant` | product page (`variants[]`), cart and checkout. A variant with its own rule is priced on its own base; every other variant still takes the product's `discountPercent` |

- **`/api/cart/products` prices through `computeCartPrice`**, the function checkout uses. It had its own calculation, so the cart
  could show a price the order did not get. Never price a cart anywhere else.
- **One order is one use of a rule**, whatever its quantity. `order.discountRules` holds the ids and
  `services/discountUsage.service.js` moves `usedCount`: `claimDiscountUses` when an order is placed (atomic, after the order is
  written; a full rule or a second "first order" is a 409 that leaves nothing behind), `adjustDiscountUses` on cancel, restore and
  delete. Orders older than this field count for nothing.
- A line an admin adds to an existing order is judged against that order (`computeCartPrice(…, order)`), not as a one-line cart.
- `conditions.maxUsagePerUser` is stored but has no form field and is not applied.
- `EventForm`'s preview endpoint is shared, so it accepts `collections.view` or `discounts.view`.

```bash
npm run test:discount-selection
npm run test:discount-conditions   # limits, first order, min cart, variant: list → cart → order → cancel, real replica set
```

### Variant identity

**A variant's `_id` is a stable, externally-referenced identity — never regenerate it.** It is referenced from
`order.items[].variant`, from `itemtrackings.variantRef` in the separate warehouse DB, and from
`flowSelections[].selectedVariant`.

The product PUT route (`src/app/api/product/[productId]/route.js`) used to `deleteMany` every variant and recreate
them on each save. Because the admin edit form always sends `variantOptions` ("so backend can sync"), *any* product
edit — even changing only the description — minted fresh `_id`s for identical attribute combinations and silently
broke every external reference: order lines rendered their variant as "unspecified", and scanning a barcode onto an
order failed with «این بارکد متعلق به واریانت دیگری از این محصول است» even though barcode and order line were the
same variant.

`src/lib/variantReconcile.js` now reconciles instead. The **attribute combination is the identity**, keyed with the
shared `makeComboKey` from `src/lib/variantKey.js` (order-independent, collision-free, used by the client too):

| state | action |
|---|---|
| combination exists and is still wanted | update in place — `_id` **and** `sku` preserved |
| wanted but missing | create |
| exists but no longer wanted | delete (an explicit admin action) |

Gotchas baked into the implementation:

- **Writes happen before `product.save()`, deletes strictly after.** A mid-request failure can then never leave the
  product without variants.
- **Changed variants are written via `doc.save()`, not `updateOne`.** `updateOne` skips the `pre("validate")` hook on
  `models/Variant.js` that checks attributes against the category's `variantAttributes`; the old create-everything
  path always ran it, so bypassing it would silently persist invalid data.
- **Existing variants are read with `Variant.find({ productId })`, not from `product.variants`.** This re-adopts any
  variant orphaned by earlier bugs instead of leaking it forever.
- **`variantOptions` absent ≠ `{}`.** Absent means "this request isn't about variants" and leaves them untouched;
  `{}` means "no variants". Previously both blanked `product.variants` while leaving the documents orphaned.
- A payload with no `category` never nulls a kept variant's required `categoryId`.

Tests: `npm run test:variant-reconcile` (pure planner) and `npm run test:variant-identity` (real mongoose + schema
constraints, asserts `_id`s survive an edit). Both must stay green — they are the regression guard for this bug.

Note that a *deliberate* combination removal still deletes the variant and so still dangles old references; that is
why `order.items[].variantSnapshot` exists (written at checkout since 2026-06-25, read by `VariantSummary` with a
fallback to `variant.attributes`). Orders placed before that date have no snapshot and display blank if their variant
was deleted — see the two `*variant*` scripts above.

### Product create/edit: one validator, one transaction

`POST /api/product/create` and `PUT /api/product/[productId]` must agree. They did not: **the edit route
validated nothing**, so every guard on create could be walked past by saving an existing product instead —
an edit could store a category id that does not exist, an attribute the category never defined, a negative
price, a 5000-out-of-100 radar stat, and (the bad one) it would delete **every** variant of a product whose
category requires them and answer `200`, dangling exactly the order and warehouse references
`variantReconcile.js` exists to protect.

Both routes now go through the same two functions in **`src/lib/productVariantValidation.js`**:

| function | checks |
|---|---|
| `validateProductVariants` | variant keys exist on the category, values are non-empty strings/numbers, no leading/trailing spaces, required dimensions have a value, at least one combination is selected |
| `validateProductFields` | `basePrice` ≥ 0 and numeric, `attributes` ⊆ `category.attributes` with required ones non-blank, `technicalStats` ⊆ `category.technicalStats` and inside each stat's `min`/`max` |

Rules baked in, each of them a bug that actually shipped:

- **`undefined` ≠ `{}` for every field, not just `variantOptions`.** PUT used to be an unconditional full
  replace: any key missing from the payload (`tag`, `gallery`, `color`, `attributes`, `customTabItems`,
  `variantMeta`) was silently blanked. `const sent = (key) => body[key] !== undefined` now gates each
  assignment. `validateProductFields` follows the same contract — an `undefined` value is skipped, `{}` is
  validated.
- **The whole write is one transaction.** Variant writes intentionally happen *before* `product.save()` and
  deletes *after*, so the product is never momentarily variant-less. But without a transaction a failing
  `save()` left the newly created variants in the database — not in `product.variants`, not deleted, and
  visible on the product's variants page. `applyVariantWrites`/`removePlannedVariants` take a `session`;
  `keep.doc.$session(session)` is set **before** `save()` because the `pre("validate")` hook reads the
  category through `this.$session()`.
- **`allowEmpty` is the difference between "delete the last variant" and "never had one".** Enforcing the
  required-variant rule on every save would lock the admin out of legacy products created before that
  validation existed. PUT passes `allowEmpty: (await Variant.countDocuments({productId})) === 0` — counted
  from the Variant documents, not `product.variants`, which can lag.
- **Padded variant values are rejected, never trimmed.** Trimming would change the combination key, and the
  key *is* the variant's identity — the existing variant would be deleted and rebuilt with a fresh `_id`.
- The effective **category** and **basePrice** come from the product when the payload omits them; passing the
  raw payload value used to zero every variant price on a request without `basePrice`.

Both admin forms run the same `validateProductVariants` client-side and now render the server's `fieldErrors`
on the fields themselves (the edit page opens every collapsed section when one arrives, otherwise the message
points at a field nobody can see). Submitting is blocked while an `ImageUpload` is still uploading.

`POST /api/product/[productId]/variants` (the standalone "add variant" screen) validated against
`category.attributes` — the *fixed product* attributes — while `models/Variant.js` validates against
`variantAttributes`, so every save was rejected by the model and returned as a generic `500`. Both the route
and the page read `variantAttributes` now, duplicate combinations are refused with a `409`, and the route
reports through `handleApiError` like everything else.

```bash
npm run test:product-creation   # create + edit, real replica set, real schemas and hooks
```

### Product display status: فعال / ناموجود / غیرفعال

«ناموجود» is `isActive: true` + `outOfStock: true` (`src/lib/outOfStock.js`), so every `isActive: true` filter is untouched. The
product stays on the site with the sold second-hand card's look, its button (page and quick view) is a disabled «ناموجود»,
and it is **last in every storefront list**.

- **Only `true` is ever stored** (setter in `models/Product.js` unsets anything else). Mongo sorts missing < false < true, so a
  stored `false` would sort products saved after this feature behind the older ones.
- A list ordered by the database sorts with `LISTING_SORT`; one ordered in memory (curated ids, wishlist, search rank) goes through
  `outOfStockLast()`, **before** any slice. A new list must do one of the two, and select `outOfStock` for its cards. Panel lists
  keep the manual order.
- The match tools (`/match`) leave these products out: they recommend only a few items.
- Buying is refused on the server: `/api/cart/products` returns `inStock: false` (also when a flow-selected product is out of
  stock), every cart view blocks checkout, and `placeOrder` answers 409. Admin-created orders (`{ admin: true }`) are allowed.
- **«پیشنهادهای مشابه»** (`SimilarSuggestions.jsx`) sits right above the tabs of an out-of-stock product only: the ≤3 *similar*
  products of the «محصولات مرتبط» slider (`getSimilarProducts`, never its complementary ones), then this product's own available
  second-hand listings (`services/usedListings.service.js`, uncached: an order changes a listing without purging any tag).
- The five listing indexes carry `outOfStock`; run `npm run ensure:indexes` after deploying.

```bash
npm run test:out-of-stock       # mapping, order, list wiring, second-hand suggestions
npm run test:product-creation   # stored by create/edit, sort against real mongo
npm run test:admin-order-create # customer refused, admin allowed
```

### Public product payload

Whatever a storefront service returns is serialized into the page's HTML, so a bare `.populate("category")` or
`.populate("brand")` there costs page weight and publishes the admin's AI prompts (`prompts`, `technicalStatsPrompt`,
`*.prompt`). `src/lib/publicProductFields.js` holds the field lists: `CARD_*` for product cards and quick view (home
sliders, related products, article blocks, wishlist), `LISTING_CATEGORY_FIELDS` for `POPULATES`, and `WITHOUT_AI_PROMPTS`
where the whole document is wanted minus its prompts (`getProductBySlug`, `getPageDataBySlug`, `query.service`). A field a
card starts reading must be added to `CARD_*` first, and a new `AttributeSchema` key to `ATTRIBUTE_KEYS` (a test fails otherwise).

**Admin-side reads keep their prompts and must never use this file:** the edit forms and the AI prompt builder read
`/api/categories`, `/api/brands/[brandId]`, `/api/product/[productId]`, `/api/query` and their own `Category` queries.
Those GETs are still ungated, so the prompts remain reachable through them; closing that means gating them, not trimming them.

```bash
npm run test:public-product-fields   # real schema + real mongo: no prompt leaves, every read field survives, admin reads untouched
```

### Product regeneration (AI re-write of an existing product)

«بازتولید محصول» on the edit page → `/p-admin/admin-products/[productId]/regenerate`. Two ways to get a
JSON, then one shared path — the same two stages as product creation:

| stage | what happens |
|---|---|
| 1a. automatic | raw text → `POST …/regenerate/generate` (`ai.productDraft`): builds the prompt, calls the configured AI provider, returns `{ json, check, ai }`. **Writes nothing.** |
| 1b. manual | raw text → `POST /api/ai/product-draft` → copy prompt → external AI → paste JSON |
| 2. confirm JSON | `checkRegenerationDraft` (same function in the browser and in the generate route): **structure and format only** — wrong types, or a JSON built for another category/sport. Missing or empty required fields and unknown references **never** block here |
| 3. edit form | the draft goes to `sessionStorage` (`saveRegenerationDraft`) and the normal edit page opens with `?regenerate=1`. `draftToFormPatch` overlays it with the page's own load mapping (`normalizeInitialAttributes`, now in `productSectionJson.js`); only keys present in the JSON change, references not in the site's data are left out with a warning |
| 4. save | the edit form posts `pickRegeneratedFields(payload)` + the `updatedAt` it loaded to `POST /api/product/[productId]/regenerate` (`products.edit`). The planner runs `validateProductFields` (the creation validators) and returns `fieldErrors` keyed like the form, so the form highlights the fields and nothing is written until they pass. 409 if the product changed since the form loaded |

In regeneration mode the edit page locks images and variants (rendered as notes, never sent), and
disables category, sport and visibility, which regeneration does not write. A legacy non-hex `color`
that the admin left untouched does not block the save; only a *new* colour must be hex.

AI output has no write path of its own. Layers: `src/lib/productRegeneration.js` (pure: check, form patch,
field rules, storage handoff), `src/lib/productRegenerationService.js` (refs, preview, atomic apply), and
**`src/lib/productDraftPrompt.js`** — the one prompt builder used by product creation and both modes,
so prompt-settings edits in the panel reach all three. It sends athletes of the category's sport only.
The route still accepts `dryRun: true` (diff preview); the UI no longer uses it. Unmappable model output
is a 422 that returns the raw JSON, and the page can hand it to manual mode for repair. Automatic mode
has its own quota bucket (`consumeAssistantQuota(…, { scope: "product:" })`).

**AI provider layer — `src/lib/ai/`.** `generate()` / `generateJson()` in `index.js` are the only way
code talks to a model; the provider is picked by `AI_PROVIDER` (`gemini` default, `openai`). Each
provider (`gemini.js`, `openai.js`) normalizes to `{ text, finishReason: stop|length|filtered|other,
tokens }` and throws `AiError` with a safe Persian message and a code (`AI_TIMEOUT`, `AI_INCOMPLETE`,
`GEMINI_QUOTA`, …) — provider messages are never forwarded. A non-`stop` finish is an error, never data.
`schema` is plain JSON Schema; each provider maps it to its own form. The admin assistant uses this
layer too (`src/lib/assistant/gemini.js` is a thin adapter keeping its own messages), so the Gemini
key/model/proxy config exists once. Adding a provider = one file + one entry in `PROVIDERS`.

- **Images and variants are never written.** `mainImage`, `gallery`, `variantOptions`, `variantMeta`
  in the JSON are reported as preserved and dropped; the route never imports `Variant`, and aborts
  the transaction if any of `PROTECTED_PRODUCT_PATHS` is modified on the document before `save()`.
- `undefined ≠ empty`, like PUT: a key missing from the JSON is left alone (that is how an admin
  keeps a real price); `""`/`[]`/`{}` clears. All-or-nothing — any field error rejects everything.
- The JSON must belong to the product's own category/sport. Serie/limited edition must belong to
  the effective brand (a brand change with no `serie` key is refused, not silently kept). An
  attribute scoped out for the new audience keeps its stored value, same as the edit form.
- A name change changes the slug (pre-save hook); a colliding slug is a 409 at preview time.

```bash
npm run test:product-regeneration   # both modes, real replica set, fake provider transport
npm run test:ai-providers           # provider abstraction: wire formats, normalization, errors
```

### Target audience: the category prompt, and audience-scoped fixed attributes

`utils/targetAudience.js` is the single source of truth for the four values
(`مردانه`/`زنانه`/`بچگانه`/`یونی سکس`) and for the one rule everything reuses:
**«یونی سکس» means adults — it matches men and women, and never children.**

Two things hang off it here.

**1. `targetAudience` is a prompt-able field like any other.**
`buildProductTemplate.js` always read the category's `targetAudience` prompt; what was missing
was the field in the `productFields` list of both category admin pages, so no admin could ever
fill it. It is there now (its default rules live in the base prompt — see «Product prompt
settings»), and `tests/categoryFormCopy.test.mjs` keeps the two lists in sync with the copy helper.

**2. A fixed attribute can be scoped to target audiences.**
`Category.attributes[].targetAudiences` (an array on the shared `AttributeSchema`) says which
audiences an attribute means anything for — e.g. بالانس only on an adult racket.

| value | meaning |
|---|---|
| `[]` / absent (default) | no restriction — every pre-existing attribute keeps its old behaviour with **no migration** |
| `["یونی سکس"]` | applies to مردانه, زنانه and یونی سکس products; never بچگانه |
| `["بچگانه"]` | applies only to بچگانه products |

`attributeAppliesToAudience()` decides, built on the same `getTargetAudienceStorageMatches()`
the filters use, so the unisex rule cannot drift between the two. It answers **"applies"** in
exactly two cases, and both are about the *attribute's configuration*, never about the product:
an empty list (no restriction), and a list with no valid value in it (an unreadable restriction
is a broken category, and a broken category must not erase the attribute from every product).

**A product whose `targetAudience` is blank or unrecognised satisfies no restriction, so a
scoped attribute does not apply to it.** "Unspecified" means unspecified, not "everything" —
and a stored value never overrides the rule, so a legacy kids racket that still has a «بالانس»
value in the database does not show it. Only unscoped attributes survive an unset audience.

Where it takes effect:

| layer | behaviour |
|---|---|
| AI prompt (`buildProductTemplate.js`) | a scoped attribute carries `Applies ONLY when targetAudience is one of: [...]` — the **expanded** list, so the model never has to infer the unisex rule — plus one rule under `attributes:` telling it to omit the key outright |
| both admin product forms | the field is not rendered when it doesn't apply; the target-audience dropdown shows/hides it live. With no audience picked yet, scoped fields stay hidden until one is — the select sits directly above them |
| `validateProductFields` | only ever **relaxes** the required check, using the *effective* audience (payload value, else the stored one — same fallback as category/basePrice) |
| `product.service.js` + second-hand page | filter **before** merging the stored value in, so a scoped-out attribute never reaches the browser at all — the filtering is server-side, not a render-time decision |

**The radar chart is the one audience-dependent thing left in a component.**
`ProductAttributesTable` (shared by the new and second-hand product pages) hides
`ProductComparisonGraph` for a kids product and leaves its grid column empty — the column
itself stays, so the spec list keeps exactly the width it has for every other audience. The
decision goes through `isKidsAudience()` rather than a `"بچگانه"` literal in the component, and
`tests/productPageAudience.test.mjs` fails if the `targetAudience` prop is dropped anywhere on
the way from either template to the table. The same column is also left empty when the product
has no non-zero value for any of the category's `technicalStats` (`hasChartableStats` in
`src/lib/technicalStatsChart.mjs`, which reads the stats exactly the way the chart does), so an
all-zero radar is never drawn.

Note `ProductAttributesTable` still returns `null` when there are no attributes to show, which
predates this feature: a product whose attributes are *all* scoped out has an empty specs tab,
chart included, exactly as a category with no fixed attributes always has.

Rules that are load-bearing:

- **The payload loop stays over the full `categoryAttributes`, only rendering is filtered.**
  A hidden attribute's stored value is re-sent untouched, so changing a product's audience —
  or the category rule — never silently deletes data. PUT is a full replace of `attributes`;
  filtering the loop instead would have made an unrelated edit destructive.
- **`validateProductFields` never rejects a value for a scoped-out attribute**, only skips its
  required check. It has to, precisely because the form keeps re-sending stored values —
  rejecting them would turn every such save into a 400.
- **Both category routes normalize before the model sees the value.** The schema `enum` rejects
  the legacy `همه`, which the rest of the system reads as `یونی سکس`;
  `src/lib/categoryAttributeAudience.js` canonicalizes first and turns a genuinely unknown value
  into a Persian message instead of a raw mongoose `ValidationError`. `undefined` there means
  "this request isn't about audiences" and leaves the attribute alone.
- `variantAttributes` share `AttributeSchema` and therefore carry the field, but **no path reads
  it for variants** — variant scoping is not a feature.

```bash
npm run test:target-audience       # the helper's truth table + route normalization
npm run test:product-page-audience # product-page wiring: server-side filter, radar rule, props
npm run test:ai-product-draft      # the category prompt and the per-attribute rule in the draft
npm run test:product-creation      # required-check relaxation, through the real create/edit routes
```

### Product prompt settings: the admin writes the prompt, the app owns the data

`/p-admin/admin-sports/prompt-settings` («تنظیمات پرامپت» on the sports page) controls the AI product
prompt. **No prompt wording lives in application code**: every heading, rule and data-line format is data.
The code orders what the admin wrote, picks the rules that apply to a category and inserts the data itself.
`tests/productPromptConfig.test.mjs` scans the prompt modules and fails if wording creeps back in. (The one
deliberate exception is the fixed `SYSTEM` message in `regenerate/generate/route.js`. It mentions the «RAW
PRODUCT CONTENT» section by name, so renaming that heading makes the message stale.)

| file | role |
|---|---|
| `src/lib/productPromptConfig.js` | pure, no prompt text: field keys, data-section keys, placeholders, `TEMPLATE_DEFS`, `validatePromptConfig`, `resolveFieldRules`, `expandTokens`. Imported by the builder, the API and the pages alike |
| `src/lib/productPromptSeed.json` | the starting text, as data. Used until the first save and by «بازگردانی پیش‌فرض» |
| `src/lib/productPromptResolve.js` | stored document → full config; upgrades both earlier stored shapes |
| `src/lib/buildProductTemplate.js` | `composeProductPrompt` (the model) + `renderProductPrompt` (the string) |
| `models/ProductPromptConfig.js` | one document, `key: "product"`, behind `GET/PUT /api/admin/product-prompts` (`productPrompts.view/edit`) |

The configuration:

| part | shape | meaning |
|---|---|---|
| `document` | `[{key, kind, name, heading, rules: [text]}]` | the prompt's sections, in order. `name` is only the panel label. `kind`: `text` (rules; can be added and deleted), `fields` (where the field rules go; exactly one, movable), `data` (below) |
| `fieldRules` | `[{field, heading, rules: [text]}]` | each fixed product field: its complete heading and its base rules |
| `templates` | `{key: text}` (stored as `[{key, text}]`) | wording of text the app builds from data. See `TEMPLATE_DEFS` |
| `groups` | `[{title, categories, rules: [{field, text, categories}], sections: [{key, name, heading, rules: [{text, categories}]}]}]` | `rules` per field or Base section (`section:<key>`); `sections` are the group's own |

| page | what it does |
|---|---|
| `…/prompt-settings` | overview: Base Prompt card, the groups (reorder / delete save immediately), «ایجاد گروه جدید», link to the preview |
| `…/prompt-settings/base` | a tab per rule section, per data section, per fixed field, plus «ترتیب بخش‌ها» and «قالب‌های داده»; «نمایش همه‌ی قواعد» stacks sections and fields; `#section:<key>` / `#field:<key>` / `#__templates` open a tab |
| `…/prompt-settings/groups/[groupId]` | one group (`new` creates): a tab per Base rule section, per own section and per offered fixed field; `#section:<key>` / `#own:<key>` / `#<field>` open a tab |
| `…/prompt-settings/preview?category=…` | the prompt of one category, section by section, colour-coded by source; click a rule → its exact source, edit it in place |

Shared client pieces (config load/save with the 409 handling, tabs, rule card, `HeadingAccordion`, placeholder
reference, category picker, unsaved-changes guard) are in `src/components/admin/productPrompts/promptSettingsUi.jsx`.

**A heading is one textarea, printed exactly as written.** Sections, data sections, group sections and product
fields all use `HeadingAccordion`, collapsed by default (it opens itself on a validation error, otherwise the
message would hide behind it). Separators, titles, descriptions and blank lines are just part of the text. The
code adds nothing except the single line break that starts the next piece: **a blank line above a section exists
only if the admin wrote one**, which is why seed headings start with `\n`. Rules also print verbatim, one per line,
with no numbers, bullets, prefixes or trims.

**Data sections belong to the app** (`DATA_SECTION_KEYS`): `category_info`, `attributes`, `variant_attributes`,
`variant_metadata`, `technical_stats`, `custom_tab`, `brands`, `athletes`, `series`, `limited_editions`,
`source_text`, `output_structure`. The key *is* the data source. The admin edits the heading and the position, and
that is all: they cannot be deleted (validator → 400; the resolver restores any missing from an old document),
take no rules, and have **no placeholder**. `custom_tab` is omitted with its heading when the category has no
active tab. The line formats of the category-derived ones are in «قالب‌های داده».

**Placeholders are only names and IDs** (`PROMPT_TOKENS`): `{{category_title}}`, `{{category_id}}`, `{{sport_name}}`,
`{{sport_title}}`, `{{sport_id}}`, `{{custom_tab_name}}`, usable in Base and category text, never in a group's. `{{brands}}` and friends do
not exist: such text prints literally and the page flags it. Expansion is **one pass**, so a substituted value is
never rescanned. Templates have their own tokens; `required` ones (`{{rules}}`, `{{items}}`, the IDs in
`output_structure`…) cannot be removed, otherwise the data or the rules would silently fall out of the prompt.

**Locked lines are inserted by the app**, and only their wording is editable, in templates: the sport and category ID
locks before those fields' rules, the audience-scope rule after `attributes`, the multi-unit rule after
`variantMeta`, and the `customTabItems` line inside `output_structure`. They appear in the preview as
`system` rules (grey, not editable, link to the template).

**A product field's identifier stays.** A field heading must contain the field's key as a whole word
(`headingHasFieldKey`, case-sensitive; `rename` does not count as `name`), because it is the model's output key.
The rest of the heading is free text.

**The preview and the prompt are one model.** `composeProductPrompt({ category, promptConfig })` returns every rule
as `{ text, display, source }`; `buildProductTemplate` renders the string from it and
`GET /api/admin/product-prompts/preview` returns it minus `values` and `bodies` (data sections show their heading
only). `text` is as stored, `display` has placeholders expanded. Never add text to the render step — add it to the
configuration, or the preview stops matching what the AI gets. Source kinds: `section {sectionKey,index}`,
`baseField {field,index}`, `group {groupId,field,index,targets}`, `groupSection {groupId,sectionKey,index,targets}`,
`categoryField {field}`, `technicalStats`, `attribute`/`variantAttribute {name}`, `customTab`,
`customTabTitle`, `customTabDescription` (each `{tabName}`), `system {what}`. All but `system` carry `value`, the stored text.

**The preview's «پرامپت نهایی (متن خام)» toggle** (off by default) shows the whole prompt as plain text in a `<pre>`.
`GET /api/admin/product-prompts/final-prompt` → `buildFinalPromptPreview` (`productDraftPrompt.js`) calls the real
`buildProductDraftPrompt` with a random marker and swaps that one slot for `PLACEHOLDER FOR SOURCE TEXT`: the
placeholder is shorter than `RAW_CONTENT_MIN`, and a separate build path is exactly what must not exist. A test
asserts it equals the real draft character for character. It does not show the fixed `system` message that automatic
regeneration sends alongside the prompt. The rule preview stays mounted (hidden) in this mode, so its filter and open
editors survive the toggle.

Editing from the preview writes the rule's own source and nothing else:

| source | how |
|---|---|
| base / group | the normal `PUT` (409 and the duplicate check apply). The page first checks the text at that index is still the shown one |
| category-owned | `PATCH /api/admin/product-prompts/category-rule` (`productPrompts.edit`): one atomic `updateOne` whose filter includes the previous text (compare-and-set → 409), attributes found by name via `arrayFilters`, never by index. An empty field prompt `$pull`s that entry |

**Direction of mixed text.** `globals.css` sets `* { direction: rtl }` in its base layer, which beats the `dir`
attribute. Rule boxes, editors and the plain-text view therefore use `unicode-bidi: plaintext` with `text-align: start`:
each line takes its direction from its own text, so Persian punctuation stays at the end of the sentence and English
lines read left to right.

**What a group offers** (`…/groups/[groupId]`). Each is independent per group and never changes the Base Prompt or other groups:

| tab row | stored as | prints |
|---|---|---|
| «بخش‌های پرامپت»: every Base **rule** section, including ones the admin adds | `rules[]` with `field: "section:<key>"` | right after that section's base rules, in group order, with no line of its own |
| «بخش‌های خودِ گروه»: sections with the group's own heading | `sections[]` | directly above the field rules (so they move with the `fields` section); omitted with their heading when no rule applies to the category |
| «فیلدهای محصول»: `GROUP_PROMPT_FIELDS` (the fixed fields minus `attributes`, `variantOptions`, `technicalStats`, `customTabItems`) | `rules[]` with `field: "<key>"` | in that field, after its base rules, under the `group_heading` template |
| «فیلدهای دیگر (قدیمی)»: appears only when such rules exist | `rules[]` | see below |

- **Group text has no placeholders.** Rules and own-section headings print exactly as written (`display` = `text`): `{{sport_id}}` in a group rule stays literal, while Base and category text still expand. The page shows no placeholder reference.
- **Rules saved for fields a group no longer offers keep applying.** Excluded fixed fields, and the per-category `attribute:<name>`, `variant:<name>`, `stat:<name>`, `tabItem:<title>` keys from an earlier version, are still valid (`parseFieldKey`) and reach the AI: a dynamic one next to its data line through a template, group rules first. They can be edited or deleted in the «فیلدهای دیگر» tab, but new ones cannot be added. Nothing silently changes on deploy.
- **A rule whose target is gone matches nothing and breaks nothing.** A deleted Base section, or a deleted or **renamed** attribute (renames are not migrated), leaves the rule stored and listed in that tab.
- Data sections take no rules, in groups as in the Base Prompt. Prompt Settings never adds, removes or renames a field, only rules. Two groups may each print an own section with the same heading; they are not merged.

**Custom tab prompts.** The tab has three category rules, each the category rule of its own field (base → groups →
this): `customTab.prompt` → `customTabItems` (which items), `customTab.titlePrompt` → `customTabTitles`,
`customTab.descriptionPrompt` → `customTabDescriptions`. **The two text fields are opt-in per category: each prints only
when its own category prompt is non-blank** (and the tab has items). With neither written the prompt is the old one —
selection only, bare item lines, no text output — so the page shows the items' manual text; writing one switches on just
that field. Base and group rules for them therefore only ever reach a category that switched them on. Items have **no
prompt of their own** any more (the per-item «راهنمای انتخاب» was removed and deleted from the database by
`npm run migrate:remove-tab-item-prompts`); while either text field is on, an item's line carries its catalog
description as context (`custom_tab_item_description`, optional `{{description}}` token), plus legacy `tabItem:` group
rules. Each output line is its own template (`custom_tab_titles_output`, `custom_tab_descriptions_output`), appended to
`{{custom_tab_output}}` only for a field that is on, so a config stored before them still asks for them. A disabled tab contributes nothing. A legacy `category.prompts` entry for
`customTabItems` still applies when the tab's own prompt is empty. The category `PUT` follows `undefined ≠ ""` for all
three, so a client that does not send them keeps them. See «Custom tab: per-product item texts» for what happens to the output.

Each field of the final prompt is assembled from three sources, always in this order:

| source | where | scope |
|---|---|---|
| base prompt | `fieldRules` | every product |
| category prompt groups | `groups[].rules` in admin order | the group's categories; a rule with `categories: []` → all of them, otherwise only those |
| the category's own | `category.prompts[]`, `technicalStatsPrompt`, per-attribute `prompt`s, custom tab prompts | that category |

Rules that are load-bearing:

- **The seed is read only until the first save.** `resolvePromptConfig`: a non-empty `document` means the document is
  the only source for sections and field rules (`rules: []` stays empty). The one exception: a fixed field absent from
  stored `fieldRules` gets the seed's entry — the panel never removes a field, so absent means it was added after the save
  (e.g. `customTabTitles`), and a bare heading could not even be saved by the base page. Only a template key never stored falls back to the seed; `""` stays empty. Reading writes
  nothing; the first `PUT` of any part materializes the whole prompt into the document.
- **Earlier stored shapes keep working with no migration.** `base: [{section, rules}]` is merged onto the seed (absent
  section = seed, `rules: []` = section removed). A `document` with `top/title/bottom/description/blankLines` becomes
  one `heading` (blank lines move to the top of the next section's heading), its `groups` section is dropped, `definition`
  and `source` become data sections, and rules that were locks (`legacyLockedRules`) are removed so they don't print
  twice. Custom text in the old `definition`/`output_structure` descriptions is not carried over; those parts now come
  from the seed's templates. The `PUT` reads the old shape with `.lean()`, since the schema no longer declares those keys.
- **Each page saves only its own part.** `PUT` takes `{ document?, fieldRules?, templates?, groups?, updatedAt }`; an absent
  part is left untouched. `updatedAt` is shared, so a save on a version another page already changed is a 409, never a
  silent overwrite. The schema also uses `optimisticConcurrency`.
- **A group's `_id` is its URL** and is preserved by the validator; a group without one gets it from mongoose. The group
  page sends every group (the others exactly as loaded) with its own replaced.
- **A new key must be declared in the schema too.** Mongoose strict mode drops undeclared keys silently;
  `tests/aiProductDraft.test.mjs` round-trips every part through the real schema.
- **A rule never widens.** A group rule may only target categories in its group (validator → 400), so removing a category
  from a group blocks the save until the rule is fixed — clearing its last target would have silently turned it into "all
  categories". A category deleted elsewhere stays stored (saves are not locked by it) and its rule simply matches nothing;
  the page flags it.
- **Duplicates are dropped at assembly**, first occurrence wins, compared by `normalizeRule` (whitespace + leading `- `
  ignored) per *unit* (`splitRuleUnits`: a line starting with `- ` opens a unit). Within a field or Base section across its
  sources, and for a group's own sections against everything already in the prompt. A category still holding a verbatim copy of the
  old add-category defaults therefore contributes nothing twice; `npm run check:category-prompt-defaults` lists them
  (read-only).

```bash
npm run test:product-prompts     # seed validity, no wording in code, exact headings, data sections, locks, targeting, old shapes, sources
npm run test:ai-product-draft    # real admin route → real schema → real draft route, restore, both preview modes
```

### Custom tab: per-product item texts

A category's custom-tab items (title, description, image, link) are a catalog. When a product is created or
regenerated, the AI picks items (`customTabItems`, exact titles, unchanged) **and writes a title and a description for
each picked item, for that product**: `customTabTitles` / `customTabDescriptions`, each `{ "<exact item title>": "<text>" }`.
`src/lib/customTabTexts.js` (pure) is the one place that converts and resolves them:

| function | used by |
|---|---|
| `checkTextMap` | every write path: `undefined` = not about this map, `null`/`""` = `{}`, non-string → error, limits title 200 / description 3000 |
| `mergeCustomTabTexts` | create, PUT, regeneration planner → `Product.customTabTexts: [{ item, title, description }]` |
| `customTabTextMaps` | edit form load (maps keyed by the item's **current** title) |
| `resolveCustomTabItems` | `ProductTabs`: catalog order, each field independently = product text, else the item's manual text |

- **Stored by item `_id`, not title,** so renaming an item in the category keeps the product's text.
- **Only selected items carry text**, and only when title or description is non-empty. Deselecting prunes; re-selecting
  later does not resurrect the old text.
- **`undefined ≠ {}` per map**, on PUT and regeneration alike: a request with only `customTabItems` (an old client, an old
  JSON) keeps the stored texts of still-selected items; a sent map replaces that half for every item.
- Unknown titles: create/PUT skip them with a warning (like `customTabItems`), the edit form drops them with a warning,
  the regeneration planner rejects them (`fieldErrors.customTabTitles|customTabDescriptions`).
- Both product forms use `CustomTabItemsField`: under each ticked item a title input and a description textarea whose
  placeholders are the catalog text that shows when they stay empty. Each box appears only when the category switched that
  field on (its prompt is non-blank) **or** a text is already stored, so a stored text is never hidden; with both prompts
  blank the form is the old checkbox list.

```bash
npm run test:custom-tab-texts       # helper + product-page wiring
npm run test:product-creation       # create/edit through the real routes
npm run test:product-regeneration   # both regeneration modes
```

### Order EUR pricing (independent of Toman)

An order carries a **manual** EUR amount (`order.priceEUR`) plus an EUR payment history
(`order.paymentsEUR`) — see `src/app/api/admin/orders/[orderId]/eur/route.js`. Nothing here converts
from Toman; the two currencies never derive from each other.

Each order line also carries `order.items[].priceEUR` — a **unit** EUR price the admin types by hand
in the order screen. It is deliberately *not* the product's base/catalog price and is never derived
from the product; it is an order-line snapshot, set only via
`PATCH /api/admin/orders/[orderId]/eur/item` (gated by `orders.setCurrency`).

`services/orderEurRecalc.js` holds the one rule that matters:

| items with a EUR price | what happens to `order.priceEUR` |
|---|---|
| at least one | overwritten with `Σ(priceEUR × quantity)` |
| none | **left untouched** — never zeroed, never nulled |

That second row is the backward-compatibility guarantee: legacy orders (which have only a manual
total and no item prices) can never be silently corrupted. The total therefore stays manually
editable, but any later item-level EUR change recomputes it. The items route
(`.../[orderId]/items`) calls `applyOrderEurTotal` too, since a quantity change or line deletion
changes the sum — under the same "no item prices → touch nothing" rule.

Store-role users (`role === "store"`) see each item's EUR price alongside the Toman price in
`src/components/modules/orders/index.jsx`, but only for lines the admin actually priced.

Tests: `npm run test:order-item-eur`.

**EUR linked to a check or a receipt.** A `paymentsEUR` row may carry `installmentCheck` (an
`Installment.checks._id`) or `payment` (a Toman `Payment._id`). That link is the only connection: a
check's or receipt's EUR amount is *derived* (`eurPaidByLink`), never stored on the check/receipt, so
editing or deleting the row in the EUR panel shows on the check/receipt too, and remaining EUR, euro
analytics, the invoice and the customer view (all `Σ paymentsEUR.amount`) need no change. Nothing
converts from Toman. Every write goes through `setLinkedEur` (`services/orderEurRecalc.js`), which
*sets* the amount — creates the row, edits it with an `editHistory` entry, or removes it on `0`.

| where | how |
|---|---|
| clearing a check | `PATCH /api/installments/checks/[checkId]/status` with `amountEUR`, same transaction. Required when the order has `priceEUR` and the admin has `orders.setCurrency` (`0` = none) |
| a check that is already CLEARED | same route, body `{ amountEUR }` only. 400 on a check that isn't cleared |
| receipt approval / receipt «ویرایش» | `POST /api/admin/orders/[orderId]/eur` with `{ payment, amount }`; the receipt must belong to the order (404 otherwise). A POST without `payment` still just adds a row |
| `amountEUR` without `orders.setCurrency` | 403 |

**A cleared check can be un-cleared** (CLEARED → PENDING/BOUNCED, «ویرایش وضعیت»). It undoes what
clearing did, in one transaction: its EUR row is removed, `paidAt` is cleared, and if the order had
become PAID it drops to PARTIALLY_PAID/UNPAID (from its PAID receipts), the automatic coach credit is
reversed (`reverseAutomaticCoachCredit`; a credit the coach already spent is a 409 and nothing changes)
and `coachCreditProcessedAt` is reset so a later re-clear grants it again. Customer emails go out only
at the moment a check is cleared — before, any edit on a completed plan re-sent «اقساط تکمیل شد».

Receipt EUR rows saved before the `payment` link existed are unlinked rows noted «ثبت همراه تأیید رسید»;
both edit windows warn when an order has unlinked rows (`eurSummary().unlinkedCount`) so they are not
entered twice. `npm run check:eur-receipt-links` / `migrate:eur-receipt-links` link each one to its receipt
only when exactly one PAID receipt of the order was approved within 10 minutes before it and nothing else
claims that receipt; anything ambiguous is reported and left alone. EUR entered by hand for old checks
cannot be matched and stays unlinked.

```bash
npm run test:installment-check-eur   # real replica set, real check + EUR routes
npm run test:order-item-eur          # setLinkedEur, summaries, the legacy matcher
```

### Admin-created orders: one way to place an order

«ایجاد سفارش» on the admin orders list → `/p-admin/admin-orders/create` (customer → address → items →
payment). **There is no second order-creation path.** `services/placeOrder.js` holds what used to be the
body of `POST /api/checkout`; the checkout route only reads the buyer from the cookie and calls it, and
`POST /api/admin/orders` calls the same function with the chosen customer as `user`. Pricing, variant and
flow snapshots, used-product reservation, the confirmation email and the panel notification are therefore
identical, and the order is the customer's own (`order.user`, their dashboard, their emails).

| | customer checkout | admin (`{ admin: true }`) |
|---|---|---|
| receipt images | required | optional. None → no `Payment`, the order is `UNPAID` and the customer pays from their own order page (`/api/payments/bank-receipt`), like any unpaid order |
| installment plan | required | optional. With a plan the amounts and due dates are validated exactly the same; only the receipt, check image and check number may be missing |
| wallet / coupon | from the body | never: the admin route passes a fixed list of fields, so a customer's wallet cannot be spent from the panel |

- The key is `orders.create`. Like `orders.delete`, no existing role gets it automatically.
- `GET/POST /api/admin/orders/customers` (customer search, the customer's addresses, new address) is on
  the same key, not `users.view`. A new address is saved to the customer's own addresses.
- Lines are checked by `validateAdminOrderLine` (variant belongs to the product, required variant, flow)
  before pricing. `dryRun: true` returns the prices and writes nothing; the page sends the total it showed
  as `expectedTotal`, so a price that changed in between is a 409, never a silently different order.
- The page reuses `AddItemModal` (`onPick` hands the choice back instead of posting to an order) and
  `InstallmentPage` (`embedded`), so item picking and installment maths are not reimplemented.

```bash
npm run test:admin-order-create   # real route → placeOrder → real schemas and price engine
```

**A receipt registered by the admin** («ثبت رسید» in the order page's receipts card) goes through
`POST /api/admin/orders/[orderId]/payments` (`payments.approve`). It creates exactly the customer's receipt —
`BANK_RECEIPT`, `PENDING`, amount = the order's remaining balance, ImageKit `https` images only, plus
`meta.createdByAdmin` — and nothing else: no status change, no notification. The page then opens the normal
approve modal for it, so the real amount, EUR and order status go through the existing approve route; closing
that modal leaves the receipt pending. Refused (like the customer route) for canceled, PAID or fully covered orders.
`npm run test:admin-order-receipt`.

### Previous / next on the admin order page

`OrderNavigator` (above the order) moves through the list the order was opened from. The scope is in the URL: `?from=user`
(that customer's orders, set by the links on `/p-admin/users/[userId]`) or the orders list's own filters and search; with
neither (a notification, a ticket) it is the whole list. `GET /api/admin/orders/[orderId]/neighbors` (`orders.view`) works
from the order's **position** in the sort, so an order whose new status left the filter keeps its neighbours.

- The list route and the neighbours share `services/adminOrderList.js` (filter, search, sort). A new list filter goes there
  and in `OrderNavigator`'s label.
- The buttons call `router.replace`, not `<Link>`: `NavigationLoader` turns every link click into a `push`, and the browser's
  Back must return to the list or the user page.

```bash
npm run test:admin-order-list   # list search + prev/next walked against the real list route
```

### Undelivered items of all orders

«اقلام تحویل داده نشده» on the orders page (`UndeliveredItemsModal`) lists every undelivered line with its buyer, from
`GET /api/admin/orders/undelivered-items` (`orders.view` + `orderTracking.view`). It is the user page's table
(`DeliveryTable`) over the same `attachOrderLines` / `deliveryRows`, so an in-transit unit counts as not delivered.
`DELIVERED` and `CANCELED` orders are left out (old delivered orders have no barcodes); `WAITING` ones are listed. If the
warehouse DB fails it answers 503, never an empty list. `npm run test:order-delivery`.

### Item delivery status in the customer's orders

`GET /api/orders` puts `delivery: { quantity, delivered, inTransit }` on each line and each flow-selected product
(`services/orderDelivery.js`, shown by `DeliveryStatus`). It counts scanned barcodes and manual quantities through the
admin's own `lineTracking`. `DELIVERED` → delivered, `IN_TRANSIT`/`CUSTOMS_HOLD` → in transit, anything else writes
nothing. Unconfirmed (`WAITING`) and canceled orders never get it; a `DELIVERED` order counts every unit as delivered,
barcode or not. If the warehouse DB fails or takes over 4s, the orders still load, without statuses, and carry
`deliveryUnavailable: true` so the table view says «unknown» instead of «not delivered».
`npm run test:order-delivery`.

### Orders and payments tables (admin user page and the customer's orders page)

`src/components/order/OrderTables.jsx` (`OrdersTable`, `PaymentsTable`, each with a total row) is rendered by both
`/p-admin/users/[userId]` and the «نمای جدولی» of `/p-user/orders` (`OrdersTableView`, choice kept in `localStorage`).
Totals come from `userOrderReport.js`: canceled orders and unsuccessful payments are left out of the amounts, and the
row says so. The customer table shows EUR to **every** role on purpose. «اقلام سفارش‌داده‌شده» (`UserItems`,
same two filters) is shared by both pages too; `filterDelivery` counts an in-transit item as not delivered.

«نمای کارتی» (`OrderCard.jsx`) carries everything the table does, from the same helpers: `OrdersSummary` is the total row,
`customerItems` (`orderTableData.js`) feeds both views, and badges and status colours come from `OrderTables.jsx`. Every
line is listed (never «+N»), with its flow products and services under it; the order's payments sit in a `<details>`.
Order-level EUR shows to every role, but only when the customer has an order with EUR; the per-line EUR and the detail
modal's EUR stay `store`-only. «ثبت نظر» is offered once per product of a sent order, and never to `store` users.

### Order address printing (sender addresses)

"چاپ برگه آدرس" on the admin order screen → `SenderAddressModal` (pick/add/edit/delete a
**sender address**, choose A4 or A5) → `OrderPrintOverlay` puts the **same page** into
print mode and opens the browser dialog. No new tab, no new window, no separate route.

**The bug this replaced.** The original was `window.open("", "_blank")` +
`document.write`. That popup was same-origin *with an opener*, so it shared the admin
page's browsing-context group: `print()` inside it blocked the whole group and closing
the dialog left the panel half-dead — frozen animations, unresponsive handlers.

**How print mode stays safe.** The dangerous same-page pattern is swapping
`document.body.innerHTML` and restoring it afterwards; that pulls the DOM out from
under React and leaves handlers bound to nodes that no longer exist. Never do that
here. Instead:

| piece | why it matters |
|---|---|
| `createPortal(…, document.body)` | the sheet is a body child, so it has no framer-motion ancestor — a transformed ancestor breaks `position: fixed`. |
| hiding the app is **pure CSS inside `@media print`** | `body > *:not(.print-area) { display: none }`. Nothing is removed, moved or rebuilt, so React state, focus and scroll survive; and on screen the rule never applies. `display`, not `visibility` — with `visibility` the panel keeps its layout box and prints several blank pages after the sheet. |
| the `<style>` lives inside the overlay | "return to normal" is just `setPrintJob(null)`. There is no manual cleanup that can be forgotten, and no global stylesheet left behind. |
| three ways out | `afterprint` (fires on print *and* on cancel), Escape, and a visible close button — so a browser that never fires `afterprint` cannot trap the admin. |
| `onClose` held in a ref | the parent passes an inline arrow; had it been an effect dependency, every render would re-run the effect and reopen the print dialog. |

**A4 / A5 scale.** A5 is exactly 1/√2 of A4 in both dimensions, so the whole
composition scales from **one knob**: `font-size` on `.sheet` (`base` in
`src/lib/printPaper.mjs`). Every internal size is in `em` and every placement in `%`,
so nothing is scaled independently — text, gaps, logo, border thickness and the
sender/recipient positions move together. Deliberate exception: the frame's distance
from the paper edge (`--edge: 6mm`) and the 8px corner radius are fixed, because a
printer's non-printable margin is a *physical* constant — scaling it down would let the
border be clipped on A5. `tests/senderAddressForm.test.mjs` locks the base/size ratio so
changing one without the other fails loudly instead of at the printer.

**Sheet layout** (`AddressSheet.jsx`): logo badge top-right, sender top-left, recipient
bottom-right, order code very small and muted along the bottom, double-line frame
around the page. **No date anywhere.** Sender and recipient both print all six fields
(name, phone, province, city, postal code, address) with `—` for blanks, so nothing is
silently dropped. Placement is `position: absolute` rather than a grid — a grid flips
its columns in this RTL document and "top-left" lands on the right.

**Sender addresses are not customer addresses.** `models/SenderAddress.js` is its own
collection: no `user` ref, shop-wide, reusable. It is **never written onto an order** —
the chosen address only lives in component state while printing, so printing changes no
order data (Toman, EUR, items, status and `address.snapshot` are all untouched). The
customer `Address` model is unrelated. Sender phones deliberately accept landlines, so
validation lives in `src/lib/senderAddressForm.mjs`, not the customer `addressForm.mjs`
(which demands an `09…` mobile).

Permissions — note the deliberate asymmetry:

| operation | key |
|---|---|
| `GET /api/admin/sender-addresses` | `orders.view` |
| `POST` / `PATCH` / `DELETE` on sender addresses | `orders.manageSenders` (new) |

Reading is on `orders.view` on purpose: gating it behind the new key would have taken
the *existing* ability to print away from every current admin role the moment the key
was added. The sheet itself renders from data the page already fetched under
`orders.view`, so print mode exposes nothing new.

Tests: `npm run test:sender-address`.

### Racket match engine (tennis + padel)

The guided "find my ideal racket" questionnaire at `/match/<sport>/racket`. **One
architecture, two sport domains** — padel is not a second engine, it is a second domain
plugged into the same pipeline.

```
                 scoringKernel.js          ← shared, knows no sport
   weightedScore · filterByPrice · makeTradeoffDescriber · rankCatalog
                        ▲                    ▲
        racketMatch/engine.js        racketMatch/padel/engine.js
        (tennis domain)              (padel domain)
```

`scoringKernel.js` owns the rules that must not diverge between sports: an absent factor is
dropped and the remaining weights are **renormalized** (never penalised, never guessed);
budget is a hard constraint that relaxes in two explicit steps (×0.7/×1.3, then dropped)
and always tells the user; and the two alternatives must use **different** trade-off axes,
otherwise you ship three near-identical cards.

| layer | tennis | padel |
|---|---|---|
| questions | `racketMatch/questions.js` | `racketMatch/padel/questions.js` |
| normalize | `racketMatch/normalize.js` | `racketMatch/padel/normalize.js` |
| engine | `racketMatch/engine.js` | `racketMatch/padel/engine.js` |
| catalog | `getRacketCatalog()` | `getPadelCatalog()` (same `loadCatalog`, own cache key) |
| route | `POST /api/match/racket` | `POST /api/match/padel` (both thin, over `matchApi.js`) |

Everything else is shared as-is: `quizNavigation.js`, `stepNavScroll.js`,
`resultPayload.js`, `matchApi.js`, and the whole UI (`RacketQuiz`/`RacketResults` take a
`quiz` prop and know nothing about sport).

**Adding a sport is two registrations, not a fork:** a key in `GUIDED_QUIZ_TOOLS`
(`matchTools.js`) and a matching entry in `MATCH_QUIZZES` (`quizRegistry.js`). A test
asserts those two stay in sync — drift there renders an empty questionnaire.
`matchTools.js` deliberately imports nothing, so the server page doesn't pull every
sport's question set into its bundle.

**Padel domain, and what the data does and does not support.** Padel rackets have no string
bed, so head size / string pattern / swingweight are replaced by shape, balance, surface,
core and sweet spot. Two data realities shape the implementation:

- **There is no weight field.** The only trace of weight is `Suitable for`, which the
  product-ingestion prompt *derives* from grams (<350g → خانم ها, 350–370 → both, >370 →
  آقایان). `parseWeightClass` inverts exactly that mapping and flags the result
  `weightFromProxy: true`. It is a coarse 3-bucket **class**, not a number — and if a real
  numeric `Weight` attribute is ever added it wins automatically.
- **`Power Foam` / `High Memory EVA` stay uninterpreted.** Core firmness is only read when
  the composition states an actual qualifier (نرم/متوسط/سخت, Soft/Medium/Hard). A foam's
  trade name is marketing, not a spec, so guessing its firmness would be exactly the
  hallucination the engine forbids. That is why core coverage is ~84% and not 100%; the
  renormalization above makes the gap harmless.

Balance carries both a category word and a point in cm, and the two **contradict each other
in the real data** ("بالا، ۲۷ سانتی‌متر" — the word says head-heavy, the number is dead
centre). The number wins. Shape lives on a continuous گرد↔الماسی axis so the catalog's
fourth shape, هیبرید, gets a real score instead of falling out of a three-way table; a
level-dependent **ceiling** on that axis is what stops "beginner who wants power" from
being handed a diamond.

Scoring weights (level 20, style 15, weight 15, balance 15, shape 10, power/control 10,
maneuver 5, core 5, surface 3, sweet spot 2) sum to exactly 1 — a test enforces it. Level
scoring is deliberately **asymmetric**: a racket above the player's level is punished
harder than one below it. There is no `stability` stat in the catalog, so a stability
priority moves the *target* weight and balance instead of inventing a product number, and
`sweetSpot` is an honest relabelling of the measured `forgiveness` stat.

```bash
npm run test:racket-match       # tennis engine (must stay green — it guards the refactor)
npm run test:padel-match        # padel engine + normalizer + shared-kernel wiring
npm run check:padel-match-data  # read-only coverage report against the live catalog
npm run check:racket-match-data # same, for tennis
```

### Mini articles (brand, brand+category, serie)

Block-based mini articles rendered under the page hero by the shared `BrandMiniArticleSection`
(same `ArticleBlockSchema` / `sanitizeArticleBlocks` / `BlockEditor` as full articles):

| field | page | admin |
|---|---|---|
| `Brand.articleBlocks` | root brand page `/[brand]` only | brand add/edit |
| `Brand.categoryArticles[] {category, blocks}` | `/[sport]/[category]/[brand]` only — never `/[sport]/[brand]` | brand add/edit (`BrandCategoryArticlesEditor`) |
| `Serie.articleBlocks` | that serie's own page only (parent and child series are independent) | `SerieFormLayout` (create + edit) |

**A mini article has two sections: above the page content and below it.** The bottom one is
a *sibling field*, never a reshape — `Serie.articleBlocksBottom` and
`Brand.categoryArticles[].blocksBottom`. Content that only has `blocks` stays valid with an
empty bottom, so there is no migration. (The brand brochure has no such pair: it replaces
the page, so "above/below the content" means nothing there.)

| | |
|---|---|
| public read | `miniArticle.service.js` always returns `{ top, bottom }` |
| public render | `belowHero` (top) and the new `belowContent` (bottom) on `BrandGroupedView`, `SerieGroupedView` and `SportPageClient` — both go through the *same* `buildMiniArticleSection`, so neither is a second implementation |
| API | both routes follow `undefined ≠ []` **per section**: a body without `blocksBottom` leaves the bottom alone, and vice versa. That is what lets the preview save one section at a time |
| brand+category entry | dropped only when **both** sections are empty (the old rule, now for two) |

**One editor, two sections — and one `DndContext`.** `BlockDocumentEditor` takes a
`sections` list (default: the single `blocks` section, so the brochure is untouched) and
renders one `BlockEditor` per section with `dnd={false}`, hosting the `DndContext` itself.
That is the whole reason a block can be dragged from the top mini article to the bottom
one: two `SortableContext`s under one context. Each section is also a `useDroppable`, so an
**empty** section is still a valid drop target. `MINI_ARTICLE_SECTIONS` fixes the labels and
the keys, and those keys are the API's keys, so nothing has to be mapped.

The preview shows both with the page's own content between them —
**top → «محتوای خودِ صفحه» → bottom** — through the same `PreviewCanvas`, i.e. the same
public renderer. Each canvas carries `endpoint.key`, so saving one section posts only that
key and the other survives.

```bash
npm run test:mini-articles
```

- `categoryArticles` and `Serie.articleBlocks` are **`select: false`** so navbar/product/series payloads never
  carry them. Public reads go through `services/miniArticle.service.js`; the brand+category read projects only
  the matching entry with `$elemMatch`. Admin GETs use `.select("+…")`.
- The category is the entry's identity: `sanitizeBrandCategoryArticles` rejects duplicates and drops empty
  entries; the routes 400 on an unknown category. Deleting a category `$pull`s its entries from every brand
  (inside the `deleteCategoryWithProducts` transaction).
- `undefined` ≠ `[]` in both PUT routes. The serie PUT copies body keys onto the doc, so `articleBlocks` is
  excluded from that loop and sanitized explicitly.

- **CDN purge.** Everything under `/[sport]/…` is cached at Vercel's CDN for an hour (`Vercel-CDN-Cache-Control`
  in `next.config.mjs`). Those routes are `force-dynamic`, so they carry no Next path tags and
  `revalidatePath`/`revalidateTag` cannot reach the CDN copy — a saved article kept showing the old content.
  They now carry one constant tag (`src/lib/cdnCacheTags.js`) and every mini-article write awaits
  `purgeSportPagesCdn()` (`@vercel/functions`; a no-op outside Vercel). The root brand page `/wilson` is not
  CDN-cached. Changing a product's display status purges it too (product `PUT`, only when the status really changed); other
  admin edits that show on sport pages (product prices and texts, brand titles) still wait out the hour.

**Brand brochure** (`Brand.brochure = { status, blocks, updatedAt }`, also `select: false`) is the block content that
*replaces* the brand page. The root brand route reads it first (`getPublishedBrandBrochure`, one indexed query that
matches `status: "published"` in the query itself, so a draft never leaves the database); with a live brochure it
renders `BrandBrochure` instead of `BrandGroupedView`, and **without one the previous rendering path is untouched** —
including the legacy `articleBlocks` mini article, whose data is kept and still rendered as the fallback. The URL,
metadata, canonical and `TaxonomyStructuredData` stay the brand page's, so no second public URL exists.
The editor is `/p-admin/admin-brands/[brandId]/brochure` — the article `BlockEditor` plus a publication-status panel,
without the article-only sidebars (category, tags, cover, slug, SEO). The brand form links to it through
`BrandBrochureCard` (the old "mini article" section).

**Sport brochure** (`Sport.brochure`) is *the same system*, not a copy. Everything that differs
between the two owners lives in one table, `BROCHURE_OWNERS` (`src/lib/brochureOwners.js`:
noun, edit permission, API/editor/preview/back URLs); everything else is shared:

| piece | shared implementation | brand | sport |
|---|---|---|---|
| schema | `BrochureSchema` (`models/articleSchemas.js`), `select: false`, `default: undefined` | `Brand.brochure` | `Sport.brochure` |
| API | `brochureRouteHandlers` (`src/lib/brochureRoute.js`) — gate, `sanitizeBrandBrochure`, revalidate, `purgeSportPagesCdn()` | `/api/brands/[brandId]/brochure` (`brands.edit`) | `/api/sports/[sportId]/brochure` (`sports.edit`) |
| public read | `getPublishedBrochure(Model, id)` in `miniArticle.service.js`, status filtered *in the query* | `getPublishedBrandBrochure` | `getPublishedSportBrochure` |
| admin UI | `components/admin/brochure/` — `BrochureCard`, `BrochureEditor`, `BrochurePreview` (`owner` prop) | `Brand*` files are one-line wrappers | used directly |
| render | `BrandBrochure` | root brand page | root sport page `/[sport]` |

The root sport page checks for a published brochure **before** any listing work; with one it
renders `TaxonomyStructuredData` + `BrandBrochure` (breadcrumbs included) instead of
`SportPageClient` and the brands ticker, with the sport page's own URL, metadata and canonical;
without one the listing path is byte-for-byte the old one. Only `/[sport]` is replaced —
`/[sport]/[category]/…` never is. The sport save **must** purge the sport-pages CDN tag, since
`/tennis` itself is CDN-cached for an hour. The edit form gets only `brochureStatus` from
`GET /api/sports/[sportId]` (blocks stripped, same contract as the brand GET), and a form save
loads the sport without the brochure, so it can never erase one. `BLOCK_DOCUMENT_TARGETS`
includes `sports.brochure.blocks`, so block migrations walk sport brochures too.

The editor refuses to show an empty editor when loading fails (missing owner, malformed id,
no permission): saving that would have overwritten an existing brochure with nothing.

Known, pre-existing: the global admin assistant's floating button sits on top of the
editors' bottom-left floating «ذخیره»; the header «ذخیره» is unaffected.

```bash
npm run test:mini-articles
npm run test:cdn-purge
```

### Block spacing: the default is zero

Every block used to carry `my-9` (36px) through the shared `blockSection` class, and the spacing control's
"md" was that same implicit default. Two blocks placed together therefore never sat flush, and setting
"no spacing" on one of them changed nothing visible — the gap came from the *neighbour's* margin (margins
collapse, the larger wins). The editor shows blocks as separate cards, so this only appeared in preview.

`blockSection` now has **no margin**: blocks with no spacing configured render flush, and "md" is a real
2.25rem value like any other. `sanitizeArticleBlockStyle` therefore strips `"none"` (the new default) and
keeps `"md"`, which is the reverse of before — a stored `"md"` must survive a save.

Existing content keeps its exact look because the migration writes the previously implicit spacing:

```bash
npm run check:block-spacing     # dry run
npm run migrate:block-spacing   # writes style.spacing = "md" where it was implicit (idempotent)
```

It walks articles, article revisions, brand mini articles + category articles + brochures, and serie
articles, including blocks nested in merged blocks. **paragraph (`my-5`) and divider (`my-10`) carry their
own margins, not the shared one, so they are deliberately skipped** — pinning "md" would change 20/40px to 36px.
Run it right after deploying; until then, untouched blocks render flush.

```bash
npm run test:block-spacing
```

### Merged-block gap: the default is zero

The gap between a merged block's children used to be hardcoded in the renderer (1rem on
mobile, 1.5rem from `md` up). It is now **part of the grid configuration, per breakpoint,
in rem — and its default is 0**, so a merged block adds no spacing of its own unless an
admin asks for it.

`grid.desktop.gap` / `grid.mobile.gap` follow the same contract as every other grid key:
absent means 0, values are clamped to 0–8rem on a 0.25 step, and `sanitizeMergedGrid`
writes them explicitly. The renderer keeps the two values in their own variables
(`--gm`/`--gd`) and the `md` switch stays in a static class, because an inline style
cannot carry a media query — the same split the block layout box uses.

A merged block **without** a grid is the pre-grid rendering path and has no gap setting,
so it now renders at 0 too.

Existing content keeps its exact look by making the old implicit gap explicit:

```bash
npm run check:merged-gap     # dry run
npm run migrate:merged-gap   # writes desktop 1.5 / mobile 1 where gap was absent (idempotent)
```

**Run it before content gets re-saved.** Saving a merged block through the admin writes
`gap: 0` explicitly (that is the new default), after which the migration can no longer
tell "never configured" from "deliberately zero" — exactly like the block-spacing
migration, and for the same reason. A block whose gap is already explicit is never
touched, and a grid-less merged block is skipped rather than given a grid it never had.

### Block layout box, and the editable Preview

Two features, one rule: **a block with no layout keys renders exactly as before, with no
extra wrapper at all.** Everything below is additive and needs no migration.

**The layout box** (`block.layout`) now carries more than the original row span:

| key | meaning |
|---|---|
| `width` | `1/2`·`1/3`·`2/3` — the block's *share of a row*, unchanged; still what `groupBlockRows` groups on |
| `widthPct` | 5–100 — how much of that share the block fills |
| `mt`/`mb`/`ml`/`mr` | per-side margin in **rem** (0–8, quarter steps) |
| `alignX` / `alignY` | where the box sits horizontally / vertically |
| `keepOnMobile` | keep the width and side margins on phones too |

`width` and `widthPct` are deliberately separate knobs, not one: the first decides whether
blocks sit side by side, the second decides the size *inside* that slot — so an existing
two-column row keeps working while a full-width image can still be 60% and centred.

Rules that are load-bearing:

- **Values become CSS variables; the stylesheet decides when they apply.** `blockBoxStyle`
  emits `--bw`/`--bt`/`--bl`/… and `.a-block-box` (globals.css) applies them from `md` up
  only — an inline style cannot carry a media query, and that split is what keeps
  "layout" and "responsive" from being the same decision. `keepOnMobile` switches to the
  unconditional rule.
- **Horizontal margins are subtracted from the width, never added on top**
  (`max-width: calc(100% - var(--bmx))`). A 100% block with side margins therefore cannot
  overflow — no negative margins anywhere.
- **An explicit `mt`/`mb` replaces the `style.spacing` preset for that side** instead of
  stacking with it, otherwise "1rem from the top" silently rendered as 3.25rem.
- **A new layout key must be added in *three* places** — `sanitizeArticleBlockLayout`, the
  modal, and `ArticleBlockLayoutSchema`. Mongoose strict mode drops undeclared keys
  silently, which is exactly how `widthPct` once passed every layer and still saved
  nothing. `tests/blockLayoutBox.test.mjs` fails if the sanitizer keeps a key the schema
  does not declare.
- `alignY` is applied to the **row cell**, the only place a block has a row to align in;
  on a full-width block it is a no-op and the modal says so.
- **A child of a merged block gets the same box, on its own grid/flex cell.** `blockBoxProps`
  returns the class and variables for whichever element *is* the block's slot: the wrapper for
  a top-level block, the cell itself for a merged child. Putting it on the cell (rather than
  adding a wrapper inside it) is what keeps the cell's `*:my-0` reset — which targets the
  cell's *children* — from fighting a configured margin. Both merged renderers (grid and the
  legacy flex row) do this, so per-child width, spacing and alignment work in fit, non-fit and
  legacy modes alike, and a child with no layout keys leaves its cell byte-identical.
  Hierarchy: the merged block owns the container and the grid; each child owns its own slot.
- **A block’s own internal grid is sized by its slot, not by the viewport.** Product cards,
  entity cards, image blocks, the gallery and related articles (the last two since removed) all laid their contents out
  with page breakpoints (`md:grid-cols-3 lg:grid-cols-4`), and a media query measures the
  *window* — so inside a 300px merged cell the page was still "desktop" and a single product
  card became one of four columns, about 116px wide in a 499px cell. `renderBlock` now passes
  `inMerged` to children of a merged block, and in that mode those grids use
  `repeat(auto-fill, minmax(min(<size>,100%), 1fr))` — how many fit in *this* slot — with a
  single item filling the slot outright. Outside a merged block the page classes are
  untouched, so a card on an article page is exactly the size it always was (still precisely
  one quarter of its container at `lg`). `min(…,100%)` is what stops a slot narrower than the
  minimum from overflowing; no width overrides, no `!important`.

The controls live in **`BlockLayoutModal`** (Size / Spacing / Horizontal / Vertical /
Responsive / Colours), opened both from the block card and from the Preview — one modal,
so a setting cannot behave differently in the two places. It sanitizes with the *server's*
function before handing values back, so what the modal shows is what the database stores.

**The Preview is an editor.** `PreviewCanvas` (client) wraps the *same public*
`ArticleBlockRenderer` — passing `interactive` makes the renderer wrap each **top-level**
block in a `data-block-id` element, and every interaction hangs off that one hook:

- double-click → that block's modal (content fields + layout), changes visible instantly;
- drag the grip → reorder; only the array order changes, ids and data move untouched;
- click → select. Hover/selection/drop feedback is pure CSS on data attributes, so it
  cannot drift out of position the way a measured floating overlay does.
- **Merged blocks are one unit for free**: only top-level blocks carry the hook, so
  `closest("[data-block-id]")` from any child resolves to the merged block itself.
- Drag needs 6px of movement before it starts, so a double-click never becomes a drag and
  a drag never opens the modal.

Saving posts the whole array to the page's existing endpoint (`PATCH /api/admin/articles/:id`
or `PUT /api/brands/:id/brochure`) and then `router.refresh()`es, so server-resolved
entities catch up without a page reload. Both preview routes stay server components for
auth and data; `canEdit` is a separate permission, and a read-only admin still sees the old
static preview.

The Preview carries the **same fixed bottom bar as the card editor** (Add Block + Save) plus
a sticky top strip (viewport toggle, revert, dirty state); the canvas keeps `pb-24` so the
bar never covers the last block. Add Block opens the editor's own `BlockLibrary` and inserts
through `insertBlockAt`, so a block added from the Preview is indistinguishable from one
added in the editor. A merged block's own modal offers **«چیدمان دسکتاپ و موبایل»**, which
opens the editor's `MergedLayoutModal` — columns, rows, minimum width and gap per
breakpoint. It writes `data.grid` only, so child layout settings under it are untouched.

Saving from the Preview posts the whole array and then refreshes. The refresh would
normally reset the canvas from server state; a `justSaved` guard skips that reset when the
server returns exactly what was sent, so edits made while the refresh is in flight survive.

The mobile toggle narrows the canvas to 390px and switches the box rule to its phone
behaviour; note it is **approximate** — the blocks' own `md:` classes are media queries and
still read the real window width.

```bash
npm run test:block-layout
```

### Rich text: colour, and why it "did not work with bold"

`<input type="color">` only fires an event when its value **changes**. Picking the same
colour again for a new selection — or confirming the OS picker without moving it — fires
nothing at all, so the command never ran and the text merely stayed bold. The colour was
never being stripped: a trace showed no `foreColor` command at all in those cases, and the
sanitiser keeps `color` on every styleable tag.

The swatch therefore only *chooses* a colour (kept in state) and a toolbar button
**applies** it, which works however many times it is pressed. `exec()` also restores the
saved range when the selection is no longer inside the editor — the OS picker holds focus
while it is open, and until now only `applyLink` handled that.

**A coloured link kept losing its colour on save.** When the selection is *exactly* a link's
text, Chrome writes the colour straight onto the `<a>` (`<a href style="color:…">`), not onto a
span inside it — and `sanitizeRichText` allowed `style` only on the formatting tags, so the
validator dropped it. `<a>` now accepts `style` too; the values are still limited to the same
`allowedStyles` vocabulary (hex/rgb colour, px font size, unitless line height). One function
sanitises both the save path and the render path for articles, brochures and mini articles,
so that one line fixes all six.

### Links inside the editor Preview

In the Preview a single click on a link or card **does not navigate**, and a double-click
opens the destination in a new tab. The interception is in the **capture** phase: a product
card is a Next `<Link>` whose own `onClick` sits on the anchor and runs before any
ancestor's, so a bubble-phase `preventDefault` arrives after routing has already started.
Because a double-click on a link now belongs to the link, each block also carries a small
edit button next to the drag grip — otherwise a block that is entirely a link (a product
card) could not be opened for editing. None of this exists on the published page: the
renderer only emits those hooks under `interactive`.

### Mini articles have their own pages

`Serie.articleBlocks` and `Brand.categoryArticles[]` are edited the way the brand brochure
is: a card in the form, and the writing happens on a dedicated page.

| content | box | page | endpoint |
|---|---|---|---|
| brand brochure | `BrandBrochureCard` | `…/[brandId]/brochure` | `/api/brands/:id/brochure` |
| serie mini article | `SerieMiniArticleCard` | `…/[brandId]/[serieId]/mini-article` | `/api/series/:id/mini-article` |
| brand + category | `BrandCategoryArticlesCard` | `…/[brandId]/category-article/[categoryId]` | `/api/brands/:id/category-article/:categoryId` |

All three run the **same** `BlockDocumentEditor` (same `BlockEditor`, same floating bar,
same editable Preview), so "the same capabilities" is one component rather than a promise.
The stored data and the public rendering paths are untouched — the forms simply no longer
edit these fields inline, which also means saving a brand or a serie can no longer
overwrite an article written on its own page. The category route writes **only** the entry
for that category and leaves the others alone; an empty block list removes the entry, the
same rule the brand form always had.

Note `/api/series` already uses `[id]`, so the new route is `[id]/mini-article` — Next
refuses two different slug names at one path level.

### Drag to scroll the horizontal sliders

A block wider than the page already scrolls horizontally; on desktop it can now also be
**dragged with the mouse**, like any carousel. `DragScroll` is an invisible client island
(`<span hidden>`) that binds to its own `parentElement` — the existing scroll container.
That indirection is the point: the block renderer is a server component and must stay one,
because making it client would drag `sanitize-html` into the browser bundle. No markup
changes, and the native scrollbar is untouched.

It is rendered in the three places that actually scroll: the merged grid (only when
`scrolls`), the legacy merged row, and a wide table.

Each rule exists for a real trap:

- **Mouse only.** Touch already scrolls natively; intercepting it only adds lag.
- **A 5px threshold** separates a click from a drag. Below it the click goes through
  untouched, so links, cards and buttons behave normally; above it the block scrolls and
  the click that follows is swallowed **in the capture phase** — a Next `<Link>` handles
  its own click on the anchor, so a bubble-phase `preventDefault` would arrive too late.
- **Text selection is disabled only once a drag starts**, not on every mousedown, so
  focusing a field or selecting text deliberately still works. Inputs, textareas,
  contenteditable and the Preview's own grips are excluded outright.
- **Snap is turned off for the duration of the drag.** With `scroll-snap-type: mandatory`
  every `scrollLeft` write jumps to the nearest snap point and the drag feels like it is
  stuttering; it snaps once, at the end, where it should.
- **A press on the scrollbar is ignored** (`clientY` below `clientHeight`), so the native
  bar keeps working exactly as before.
- Scrolling is applied as a **delta** (`start - dx`), which is direction-agnostic: in this
  RTL document `scrollLeft` runs from 0 down to −max, and the same formula holds.

### Merged-block slider controls, and the «تیتر تنادور» block

Both reuse the homepage's own implementation rather than a look-alike, because a
copy is a thing that drifts the first time one side changes.

**The slider nav.** `HomeSliderNav` is the pill of two arrow buttons that was inline in
`BestSellers`; it now lives in `src/components/features/home/HomeSliderNav.jsx` and
`BestSellers` renders it with the Swiper hook classes (`product-prev-btn`/`-next-btn`).
`AmazingOffers` is deliberately **not** converted — its radii differ (16/12px vs 12/8px),
so folding it in would have changed the homepage.

A merged block that scrolls is wrapped in `SliderFrame`, whose only job is to be the
containing block. `MergedSliderNav` is a client island in the `DragScroll` mould — it binds
to the existing `[data-merged-block]` sibling, so the renderer stays a server component —
and it is **absolutely positioned** (`absolute bottom-full end-0 mb-10 md:mb-16`).

Out of flow is the point: on the homepage the buttons sit *level with the section heading*,
not between the heading and the slider, and the 40/64px is the header's own bottom margin.
A normal row would instead add its height to the gap between the preceding block and the
slider, and that gap is something the admin sets per block. Measured: the frame's height
equals the scroller's, so a «تیتر تنادور» above a slider keeps exactly the spacing it was
given, and the buttons still land 64px above the slider.

| rule | why |
|---|---|
| a grid whose `scrolls` is false gets no frame and no buttons | existing content renders exactly as before |
| "wider than the page" is **measured** (`scrollWidth > clientWidth`), not read from the grid config | a no-fit grid can still fit in practice; a `ResizeObserver` watches the scroller *and* its row, since images change the content width late |
| one press moves **one cell**, not one page | the cell's width plus the computed `column-gap` — the Swiper analogue |
| `scrollBy` with a fixed sign | in this RTL document `scrollLeft` runs 0 → −max, and a delta is direction-agnostic |
| `hidden md:flex` | exactly what the homepage does; touch still scrolls natively and the mouse drag is untouched |

The buttons disable at the two ends (`disabled:opacity-40`). The homepage never passes
those props — it does not load `swiper/css/navigation` — so its output is unchanged.

**«تیتر تنادور»** renders `HomeSectionHeading`, the same component the four homepage
sections use, so typography, sizes, colours and the subtitle's side rule are not
re-specified anywhere. Only three texts are editable (orange, the rest of the title,
subtitle) and `styleKeys` is spacing-only.

**Motion.** `src/lib/homeSlider.js` holds the one set of numbers: `HOME_SLIDER_AUTOPLAY`
(delay 5000, `disableOnInteraction`), `HOME_SLIDER_SPEED` (300ms) and the `ease` curve.
Both homepage sliders now pass them explicitly — the values are the ones already running
there, Swiper's own defaults for speed and easing — and the merged slider reads the same
file, so "the same rhythm" is an import rather than a promise.

The merged slider cannot use `behavior: "smooth"`: the browser picks that duration, so the
speed could never match. It tweens `scrollLeft` over `HOME_SLIDER_SPEED` with
`homeSliderEase` (the bezier solved by bisection, since `scrollLeft` takes no CSS
transition), with snap switched off for the duration — the same trap `DragScroll` has.
Autoplay advances one cell every 5s, rewinds to the start at the end exactly as Swiper does,
stops for good on the first pointer/wheel/key interaction or nav press, and never starts
under `prefers-reduced-motion`.

**The preview renders site colours, not the panel's.** `.admin-scope` redefines
`--color-primary` to the panel green, and the preview canvas lives inside it — so the
heading's orange came out green. `globals.css` now declares its tokens on `:root, .site-colors`
(one declaration, not a copy) and `PreviewCanvas` carries `site-colors`. Measured: the
heading is `rgb(170, 71, 37)` in the preview and on the published page alike.

`HomeSectionHeading` used to split the title into words and colour the one equal to
`highlight`; it now slices the string at the highlight, so a **multi-word** orange part
works. Every homepage call passes a single leading word, and the rendered output for
those is identical.

```bash
npm run test:block-layout
```

### The image block is a background container

«متن روی تصویر» is gone. It was a miniature block with its own size, colour and
direction settings that nothing else shared, and it could only ever be text. The image
block now holds **real blocks** instead: `data.blocks`, edited with the same
`BlockEditor`, so a heading, a button or a product card on an image keeps every setting
it has anywhere else.

Layers, in DOM order inside one `relative` stack:

| | |
|---|---|
| *(colour layer “below”)* | the `background` of the `relative` frame itself |
| the image (or the grid of images) | unchanged |
| colour layer “above” (default) | an independent layer, `aria-hidden`, `pointer-events-none` |
| `data.blocks` | a `grid` layer whose `align-content` is `data.contentPosition` |

**The colour layer** (`imageShadeLayer` / `imageShadeSettings` in `articleImageBlock.js`,
read by both the renderer and the editor's live preview):

| key | values | default (never stored) |
|---|---|---|
| `shade` | integer 0–100 — opacity, applied as the **alpha of the colours** | 0 = no layer at all |
| `shadeMode` | `"gradient"` | solid |
| `shadeColor` / `shadeColor2` | `#rrggbb` (`normalizeHexColor` accepts `#abc`, `abc`) | `#000000` / `#ffffff` |
| `shadeDirection` | `to-bottom` · `to-top` · `to-right` · `to-left` | `to-bottom` |
| `shadeLayer` | `"below"` | above |

Content saved before this has only `shade` (multiples of 5, ≤ 90) and renders
`rgba(0, 0, 0, shade/100)` above the image exactly as before — no migration. The second
colour and the direction are kept even in solid mode, so switching back to gradient loses
nothing.

**“Below” is the frame's own background, not an absolute layer placed first.** A
positioned element paints over non-positioned content regardless of DOM order, so an
`absolute inset-0` layer before the image grid would still cover the image. The frame's
background sits under every child and shows only through transparent pixels (or where the
image doesn't fill the frame); overlay blocks and the “above” layer are untouched.

The editor control (`ImageShadeField`) is compact: solid/gradient and above/below switches,
a typed 0–100 % (invalid input is flagged and never stored), colour picker + hex box per
colour (`.be-color-hex` forces `direction: ltr` — `globals.css` sets `* { direction: rtl }`
in its base layer, which beats `dir="ltr"`), direction arrows only in gradient mode, and a
preview tile drawn with the same `imageShadeLayer`.

Rules that are load-bearing:

- **The block layer is a *sibling* of the tiles, never inside one.** A linked image tile is
  a `<Link>`; a button or card inside it is invalid HTML and steals the click.
- **The block layer is `pointer-events-none` and each cell is `pointer-events-auto`**, so
  the image's own link still works in the gaps between blocks.
- **The colour layer is its own layer (or the frame background), never `opacity` on anything.** Opacity would fade the nested
  blocks' colours too, which is exactly what the shade exists to prevent.
- **Vertical placement is `content-*` on a grid, not `justify-*` on a flex column.** On a
  flex column `align-self` means *horizontal*, and the layout box's `alignY` would silently
  change meaning; on a grid it stays vertical, the same as a merged block's cell.
- **Per-block placement is the ordinary layout box** — `blockBoxProps` for width, side
  margins and `alignX`, `BLOCK_ALIGN_SELF` for `alignY`. Nothing image-specific.
- Children render with `inMerged`, so their internal grids size to the image area rather
  than to the page breakpoints.
- `isPlainImageBlock` now also requires no shade and no children, so an existing simple
  image still takes the old markup path byte for byte.

**Nesting is now a general property, not a merged-block one.** `blockHoldsBlocks` /
`blockChildren` in `articleBlockTypes.js` answer for both, and every walker uses them:
`sanitizeBlock` recurses into image children with the same validation, the same
`MAX_MERGED_CHILDREN` cap and the same tree-wide unique ids;
`reId` gives a copy fresh ids at any depth; the renderer's entity `walk` descends both.

**There is no nesting depth limit** — merged in merged, blocks on an image on an image,
slides with blocks on them, in any combination. The old `MAX_MERGE_DEPTH = 3` was
enforced in three places, one of them silently: `mergeBlocker` refused the merge
(«ادغامِ تودرتو حداکثر ۳ سطح»), the validator 400'd a deeper merged block, and — the
data-loss one — it *emptied* the children of an image or slide below level 3 on save.
All three are gone, along with `mergeDepth`. What is still refused is structure that is
actually broken: a block that contains itself, or hand-made nesting deep enough to exhaust
the JS stack (thousands of levels). Both surface as a `RangeError` in the recursive walk
and `sanitizeArticleBlocks` turns it into a 400 (`blocks structure is malformed`) with
nothing written. The real ceiling is MongoDB's BSON nesting limit: each block level costs
three (`data` → `blocks` → child), which measured at **~57 block levels** for articles,
revisions, brochures and brand-category articles alike — beyond that the save fails in
the database, not in our code.

```bash
npm run test:block-nesting   # 5/10/20 levels: validator, API input, brochure, Mongo round trip, merge, clone, malformed
```
`flattenArticleBlocks` treats them differently on purpose — a merged block is *replaced*
by its children (it has no content of its own), an image block yields **itself and** its
children, so the image-dimension script still sees every image.

```bash
npm run check:image-overlay-text     # dry run
npm run migrate:image-overlay-text   # each overlayText becomes a nested paragraph
```

The migration loses nothing: every `overlayText` becomes a nested paragraph in order,
`overlay.align`/`overlay.color` become that paragraph's `style`, the old implicit
`bg-black/35` becomes `shade: 35` (or nothing, if the admin had turned the shade off), and
`overlay.position` becomes `contentPosition`. Size and direction are not carried over —
a paragraph has its own. **Run it before an admin re-saves those blocks:** a save drops
`overlayText` (it is no longer in the validator) and the text does not come back.

```bash
npm run test:article-image-block
```

### Line height follows the font size

Text blocks had a fixed line height — `leading-9` (36px) on the paragraph and quote,
`leading-8` (32px) in the editor — so changing a span's font size moved nothing: 32px
text collided with itself and 12px text floated apart.

A unitless ratio would not have been the fix either. It keeps *one* ratio for every size,
while larger text typographically wants a **smaller** one. The rule is one declaration in
`globals.css`:

```css
.rt-flow,
.rt-flow * { line-height: calc(8px + 1em); }
```

| size | line height | ratio |
|---|---|---|
| 12px | 20px | 1.67 |
| 16px | 24px | 1.50 |
| 24px | 32px | 1.33 |
| 32px | 40px | 1.25 |
| 48px | 56px | 1.17 |

The base was 12px at first; 1.75 read too airy for this template's Persian text. Only the
base moved — the slope stays `1em`, so "larger text, tighter ratio" is unchanged, and a
manual value never touches this rule at all.

**`.rt-flow *` is load-bearing.** A line height *with a unit* inherits as the computed
length, not as the formula — without the descendant rule a `font-size: 32px` span inside a
16px paragraph would still inherit 28px, which is the original bug. With it, every element
resolves `1em` against its own size.

**A manual value is part of the text, not editor state.** The toolbar's «فاصله خطوط»
control writes `line-height` onto the same kind of `<span>` the font size uses, and
`sanitizeRichText` allows it — so it survives saving, reopening, the preview and the
published article, mini article and brochure alike. It is stored as a **unitless
multiplier** (0.8–3): a ratio resolves against each element's own font size, so changing
the size afterwards keeps the spacing proportional instead of invalidating it.

Two things make that work:

- **One implementation for both properties.** `richTextFontSize.js` was hardcoded to
  `font-size` in every function; a second copy for line height would have had each
  operation stripping the other's property. It is now `richTextInlineStyle.js`,
  parameterised by CSS property — `applyInlineStyle(root, range, prop, value)`,
  `readSelectionStyle`, and a `tidy` that de-duplicates each property independently.
  Applying a size touches only `font-size`; "default" line height lifts out of
  line-height ancestors only.
- **`.rt-flow [style*="line-height"] * { line-height: inherit }`.** The span itself wins on
  inline specificity, but its *descendants* would take the default rule above and cancel
  the admin's value. `inherit` passes the ratio down, so a differently-sized nested span
  keeps the same spacing.

It is applied to the blocks that accept an inline font size — heading, paragraph, quote,
custom HTML — and to the editor's `contentEditable`, so what the admin types matches the
article (the preview already renders through the public renderer). Table cells and
captions keep their fixed leading on purpose: they have no font-size control, so nothing
there can fall out of step. Callouts, FAQ answers and the newsletter description *do* take
rich text now — see «Rich text beyond paragraphs» below for how they keep their leading.
Font sizes themselves are untouched.

```bash
npm run test:block-layout   # includes tests/richTextLineHeight.test.mjs
```

### The «هدر» block is the site's own hero

`SportHero` (`src/components/templates/sports/SportHero.jsx`) is already the single
source of truth for the full-bleed header — the sport page, `/products`, `/second-hand`,
the athlete page and the CMS section renderer all render it. The block renders **the same
component**, so height, gradient, image crop, h1 typography and the accent bar are not
re-specified anywhere and a change to the site header reaches the block for free.

**It is the top of the page, not a block in the column.** The page splits it out of the
block flow (`splitHeaderBlock`) and renders it *before* its own `<header>`, which is where
the breadcrumb lives:

```
Navbar → Header (full width) → Breadcrumb → content
```

Rendered outside every container, so `SportHero`'s `w-full` is the viewport — the same as
the sport page. **The navbar gap is not re-implemented:** `Navbar` already renders a global
`h-[64px] lg:h-[75px]` spacer on every non-home page, so the header simply starts below it.
Measured at 1400px the article's hero is `{x: 0, y: 75, w: 1388, h: 220}` and `/products`'
hero is the same to the pixel; at 390px both are `{x: 0, y: 64, w: 390, h: 100}`.

**The "only at the top" rule lives in the data, not the UI.** `sanitizeArticleBlocks` runs
`normalizeHeaderPosition` first: one header, at index 0. A header stored in the middle of
the array is hoisted on the next save, and a second one is dropped — so dragging, the
preview's reorder, or a hand-written API call cannot break the invariant. The editor is
only feedback: the registry marks the block `once: true`, which hides it from the library
once one exists, and inserting it always lands at position 1.

The brand brochure does the same split above its breadcrumbs. Where nothing splits it (the
mini-article section, the editor preview) it still renders in place, so no page is headless.

Only two things are editable, `data.title` and `data.url`; `styleKeys` is spacing-only.
The image key is `url` because the shared `image` field kind is in `PATCH_KINDS` and emits
`{url, width, height}` at the top level of `data` — the validator keeps only `title` and
`url` (`SportHero` renders a plain `<img>`, so the dimensions would be dead data).

Measured against `/products` at 1400px and 390px, every property matches: height 220/100,
`overflow: hidden`, `object-fit: cover` with the image at 105% of the box, the same
gradient, h1 36px/20px at weight 700 centred white with `margin-bottom: 16px`, and the
80×4 primary bar. The only difference is width, which is the article column rather than
the viewport — inherent to being a block.

On an article and inside the block flow (mini articles, previews) the block renders its title as a `<p>` with the same
look (`headingTag="p"`), so the page keeps exactly one `<h1>` — see «SEO panel». A brochure's
header stays the `<h1>`, and a panel H1 replaces its text. `articleHeadings` ignores the
block, like `tenadorTitle`.

```bash
npm run test:block-layout
```

### The «اسلایدر تصویر» block

A carousel whose only children are **the existing Image block** — every capability it has
outside (several images, links, the dark shade, blocks on top) it has inside, because the
slides go through the same `renderBlock`.

```
data: { blocks: [image…], height: px (120–900), delay: ms (1000–20000) }
```

**Only images get in, and the server is what enforces it.** `sanitizeBlock` filters the
children by `IMAGE_SLIDER_CHILD_TYPES` before recursing, so no other type survives whatever
the editor does. The editor is only feedback: `BlockEditor` takes an `allow` list, which
filters the block library and switches "merge" off — a merged block inside a slider would
be dropped by the server and confuse the admin.

**The mechanics are shared, not copied.** `src/lib/sliderScroller.js` holds what the merged
slider already had — RTL-aware bounds, one-cell step, and the rAF tween at the homepage's
speed and easing — and both sliders call it. Dragging is the existing `DragScroll` island
(5px threshold, click swallowed in the capture phase, selection off, mouse only), and
`scroll-snap` is what turns a drag into "go to the right slide".

Rules that were real bugs:

- **Snap is restored with `removeProperty`, never by putting back a saved value.** Two
  overlapping movements — a rapid second arrow click, or a click during an autoplay tween —
  made the second one save `"none"` and put `"none"` back, leaving snap off for good.
  Measured before the fix: a drag settled at `-169` instead of a slide edge.
- **One timer.** The interval lives in a single effect keyed on `[scrolls, delay, restart]`;
  every manual arrow press and every `pointerdown` bumps `restart`, so the effect's own
  cleanup replaces the timer instead of stacking a second one.
- **A fixed frame, not a fixed image.** `--slide-h` sits on the scroller, `.a-slide` takes it,
  and every layer of the image block inside (figure, the tile grid, the layered stack) is
  `height: 100%` with `object-fit: cover` on the `<img>`. Descendant selectors, no
  `!important`: the image block's own classes are single-class, so `.a-slide img` already
  wins — and the image block outside a slider is untouched.
- Width comes from the block's ordinary layout box («ظاهر و چیدمان»), not a second control.

Measured at 1400px and 390px: slides and images all 740×320 (318×320 on mobile) from three
completely different source aspect ratios, the container height unchanged through autoplay,
five rapid arrow clicks and a drag. A 220px drag settles exactly one slide over; an 80px
drag springs back; a plain click on a linked slide still navigates.

```bash
npm run test:block-layout
```

### The «اسلایدر سری‌های ورزش» block, and dropdowns that escape their container

**The block is the sport page's own `SeriesSlider`**, not a look-alike — same cards, same
Swiper, same arrows. Data: `{ sport, series: [ids], highlight, title, subtitle }`; the
heading reuses the «تیتر تنادور» split (orange `highlight`, then `title`, which falls back to
the sport's name when empty).

| piece | where |
|---|---|
| data | `aggregateSportSeries` in `services/series.service.js` — the pipeline `getSeriesBySport` always ran, now parameterised. The sport page passes `flaggedOnly: true` (unchanged); the block passes `flaggedOnly: false` + `serieIds` |
| picker options | `getSportSeriesOptions(sportId)` → entity type `sportSerie` (`?sport=` scopes it). Only series with at least one product **in that sport** are offered, with the count |
| public read | `getSportSeriesBlock` via `resolveArticleEntities` → `entities.sportSeries[blockId]`, in the admin's order; a serie that lost its products in that sport is dropped, and an empty result renders nothing |

Registry fields gained two generic keys: `clears` (changing the sport empties `series`, since
they belong to the old sport) and `scope` (the series search sends `sport=` and stays
disabled with a hint until one is picked). `browse: true` opens the full list on focus.

`SeriesSlider` changes, all inert for the sport page:

- **Nav classes are per instance** (`series-prev-${useId()}`). Swiper resolves string
  selectors document-wide, so with the old shared class every series slider on a page moved
  together — that was already true on `/tennis`, not only with the block.
- `heading` overrides the text only when passed; `fitContainer` switches Swiper's
  breakpoints to the container (used inside a merged block).

**It is full width, like on the sport page.** A top-level block is wrapped in `FullBleed`
(`src/components/features/articles/FullBleed.jsx`), which measures the column and cancels its
offset with negative margins. CSS alone cannot do it: the article column sits beside the
reading-tools sidebar, so it is not centred and `calc(50% - 50vw)` lands in the wrong place.
The edge is the nearest `[data-bleed-root]` (the preview canvas — otherwise the slider
would cover the admin menu), else the window's `clientWidth` (not `100vw`, whose scrollbar
width makes the page scroll sideways). Inside a merged block or on an image (`inMerged`) it
stays in its cell. Known trade-offs: the widening happens on hydration (the server HTML
is column-wide), and on desktop the sticky sidebar passes behind the slider while
scrolling.

**Dropdowns in the editor render in a portal.** The preview modal body is
`max-h-[68vh] overflow-y-auto`, and a block card has its own overflow, so an `absolute`
list was clipped or painted under the next card — no z-index fixes clipping. `FloatingPanel`
(`blockUi.jsx`) renders through `AdminPortal` with `position: fixed`, anchored to the input,
re-placed on (capture-phase) scroll and resize, flipped above when there is no room below,
`z-index: 130`. Both the entity picker (product, brand, article, serie, sport…) and the
rich-text size/line-height list use it, so every block gets the fix at once.

- The list keeps `onMouseDown={preventDefault}`, otherwise the input's blur closes it
  before the click lands.
- Escape on an open list `stopPropagation`s, so it closes the list and not the modal.
- A focused input that becomes disabled gets no `blur` in Chrome; the picker resets
  `focused` itself.
- Chips render in saved-id order, not the API's — the order the slider uses.

```bash
npm run test:sport-series-slider
```

### The «اسلایدر نظرات» block

`data: { reviews: [commentIds] }` — any **approved top-level** review of a new *or* a used
product, in the admin's order, in the series slider's frame.

**The card is the second-hand page's card, not a copy.** The markup that was inline in
`UsedProductReviewsSection` is now `UsedProductReviewCard.jsx`; the section and the slider both
render it. Two things come from the data so a new-product review renders correctly without
changing the second-hand output: the link target (`product.href`, else the old
`/second-hand/<slug>`) and the «خریدار تأییدشده» badge (hidden only when
`isVerifiedPurchase === false` — the second-hand list only ever contains verified reviews,
but the block may pick an unverified one, and the badge must not lie).

| piece | where |
|---|---|
| card shape | `toReviewCard` in `services/comment.service.js` — one shape for both kinds; `getApprovedUsedProductReviews` uses it too |
| public read | `getReviewCardsByIds` via `resolveArticleEntities` → `maps.reviews`; a review later rejected, a reply, or one whose product is gone drops out silently |
| picker | entity type `review` → `searchReviewCards(q)`: newest approved first with no query (`browse: true`), matches text, author or product name. Scans the newest 500 (`ponytail:` note there) |
| cache | `getCachedPublicArticle` carries the `comments` tag, so moderating a review purges articles that show it |

**The frame is the series slider's.** The section, halo, large background word, container,
two-tone heading with subtitle and the nav pill in the top-left corner moved out of
`SeriesSlider` into `SliderShowcase` (`src/components/templates/sports/SliderShowcase.jsx`,
plus `ShowcaseTitle` for the orange-then-black heading). Both sliders render it; the series
slider's server HTML on `/tennis` is byte-identical to before. The block carries
`highlight`/`title`/`subtitle` (defaults in `REVIEW_SLIDER_HEADING`, shared by the registry,
the validator and the renderer): a block saved before it had a heading gets the default on
its next save — and on render meanwhile — never a blank heading; a field the admin cleared on
purpose stays empty. Like the series block it is full width (`FullBleed`) except inside a
merged cell.

**The slider** (`ReviewSlider.jsx`) is a plain Swiper slide carousel with `centeredSlides`,
`loop` and `dir="rtl"`. **Cards never overlap** — an earlier coverflow version tucked the
neighbours behind the centre card and was replaced for exactly that reason:

- Either one card (slider narrower than 900px — `breakpointsBase: "container"`, so the
  article column and merged cells count, not the window) or exactly three. Never a partly
  visible fourth card; fewer than three reviews always show one at a time, so a review is
  never shown twice side by side.
- `spaceBetween` is a fixed 24px. The two side cards are scaled (0.92) and veiled with **one**
  value, so the gap on either side of the centre card is always equal (measured 39/39px at
  1400, 35/35px at 1100). The scale sits on the card wrapper, not the slide Swiper moves.
- The veil is a white `::after` on the card wrapper, not `opacity` on the slide, so the
  section background around a card is untouched.
- In this RTL document "next" is on the left, so each move carries the centre card to the
  right and the left card takes the centre.
- A click anywhere on a side card (including its link) only brings it to the centre — caught in
  the capture phase, since a Next `<Link>` handles its own click. The centre card behaves
  exactly like on the second-hand page (product link, image lightbox).
- `loop` needs slides on both sides, so a short list is repeated up to 6 (copies are
  `aria-hidden`); a single review renders one still card with no arrows.
- Autoplay pauses 3s between reviews (`REVIEW_AUTOPLAY_DELAY`), pauses on hover, and never
  starts under `prefers-reduced-motion`. Speed is 650ms on a soft ease-out, and the scale and
  veil transition over the same 650ms.

`tests/commentPhotosReplies.test.mjs` loads `comment.service.js` in a sandbox with its
imports injected by hand — a new import there must be added to that list.

```bash
npm run test:review-slider
```

### The «اسلایدر محصولات دست دوم» block, and drag-and-drop order in every slider block

`usedProductSlider` renders through the same branch and the same `BestSellers` as «اسلایدر محصولات». The admin picks one
category (`{ category, usedProducts?, title, subtitle, cta }`, default texts in `USED_PRODUCT_SLIDER_TEXT`) and the rest follows.

| `usedProducts` | meaning |
|---|---|
| absent | automatic: the category's latest `USED_SLIDER_COUNT` (8) purchasable listings, live |
| an array | the admin's own list and order (any add, remove or move stores it); sold listings drop out |
| `[]` | deliberately empty: the block renders nothing |

- Changing the category, or «برگشت به خودکار», goes back to absent. `clears` therefore sets an `allByDefault` field to
  `undefined`, never `[]`.
- Everything is read by `services/usedListings.service.js` (`getUsedSliderBlock`, and the pickers `getUsedCategoryOptions`,
  `searchCategoryUsedListings`; entity types `usedCategory`, `categoryUsedProduct`). Only categories with a purchasable listing
  are offered. The button has no address field: it always opens that category's `/second-hand/[sport]/[category]`.
- Admin writes to second-hand products purge the `used-products` tag, which cached articles and block entities carry. An order
  purges nothing, so a sold listing leaves a cached article within its 300s.

**Order.** Every multi-entity field in `ArticleEntityPicker` is a sortable grid of cards (mouse anywhere on the card, the grip
for touch and keyboard), and the saved id order is the slider's order. `sortable: false` opts out: only the brand ticker does,
because it renders in the site's own brand order. In «اسلایدر محصولات» new and second-hand items are two lists, each with its
own order, and out-of-stock products stay last whatever the order is.

```bash
npm run test:used-product-slider
```

### The two homepage banners as blocks, and a full-width preview

**«بنر ابزار مقایسه» / «بنر انتخاب هوشمند» are the homepage's own `ComparisonBanner` and
`MatchBanner`**, not look-alikes. The only change to the components is that their four texts
— `title` (first line), `highlight` (coloured second line), `description`, `cta` — are props
whose defaults come from `src/lib/homeBannerTexts.js`. The homepage passes no props, and its
server HTML is byte-identical to before. Link targets, colours, graphics and layout are not
configurable; `styleKeys` is spacing-only. Both are full width (`FullBleed`), and so is a merged
block holding just the two of them — see «Block consolidation».

- One source for the texts: the components' defaults, the registry's `defaults` and the
  validator all read `homeBannerTexts.js`. A missing key saves as the default text; an
  explicit `""` stays empty.
- Sizes come from the banners' own container queries (`@container`), so a block renders
  exactly as the homepage banner at the same width (measured identical at 740px: 38.56px
  title, 80/64px padding, 350px minimum height). On the homepage the two sit in a grid and
  stretch to one height; two banner blocks side by side in a merged block do the same.

**The preview is full width.** `PreviewCanvas` cancels the padding of the panel's `<main>`
(`-mx-4 sm:-mx-6`, matching `p-4 sm:p-6` in `admin/Layout.jsx`), so the canvas runs from the
window edge to the sidebar — `main` already carries the sidebar's margin, so it never slides
under it, collapsed or not. The article, brochure and mini-article previews lost their cards
and narrow inner containers (`max-w-5xl`, `max-w-[1100px]`, `p-12`).

Inside the canvas, `frame` (`src/lib/previewFrames.js`) is **the live page's own container**
for that document, so a block gets the same width it gets on the site:

| frame | live source |
|---|---|
| `article` | the 820px white column of `PublicArticlePage` (740px of content) |
| `brochure` | `BrandBrochure` (`max-w-[1440px] px-4 lg:px-8`) |
| `miniArticle` | `BrandMiniArticleSection` |

The canvas stays the `[data-bleed-root]`, so full-width blocks (series and review sliders)
bleed to the canvas edges, as they bleed to the window on the site. An article is therefore
*not* stretched to the full canvas — that would show its blocks wider than any reader sees
them. `tests/homeBanners.test.mjs` fails if a live container changes without its frame.

```bash
npm run test:home-banners
```

### Block consolidation: what was removed, and where it went

Nine block types were removed because another block already does the job. **Content that still
holds one never breaks** — not on save, not on render, not in the editor — because one pure
function, `upgradeLegacyBlocks` (`src/lib/legacyArticleBlocks.js`), turns each into its
successor wherever stored blocks enter the system:

| removed | successor |
|---|---|
| `gallery` | `image` — same images; >12 split into consecutive image blocks; a caption becomes the alt when the alt is empty |
| `usedProducts` | `productSlider` with those listings in `usedProducts` |
| `brandSlider` | `brandBar` with those brands |
| `latestProducts` / `bestSellers` / `amazingOffers` | `productSlider` holding the products they show **today** — only the migration can do this (it runs the old query) |
| `collectionSlider` / `categorySlider` / `sportSlider` | none — removed, and listed by the migration |

| where | what happens |
|---|---|
| save — `sanitizeArticleBlocks` | upgraded before validation (otherwise «block type is not supported» would make every such document unsaveable); blocks with no successor are dropped |
| render — `resolveArticleEntities` + `ArticleBlockRenderer` | upgraded before refs are collected and before rendering |
| editor — `BlockEditor` | an effect converts the convertible ones on load; those with no successor stay (`keepRemoved`) and show «حذف شده… با ذخیره‌ی بعدی برداشته می‌شود», so nothing disappears silently. `hasConvertibleLegacyBlocks` is false after one pass, so the effect cannot loop |

```bash
npm run check:legacy-blocks     # dry run: every conversion, every removal
npm run migrate:legacy-blocks   # apply (idempotent)
```

**Run it right after deploying, before content is edited again** — the overlayText rule: a
save drops a dynamic section without recording its products. The script reuses the site's own
query (sport visibility, categories, label, sort) through `tests/aliasHooks.mjs` with
`next/cache` stubbed; the logic is `src/lib/legacyBlockMigration.js`, so it is tested without a
database. `BLOCK_DOCUMENT_TARGETS` gained `Serie.articleBlocksBottom` and
`Brand.categoryArticles[].blocksBottom` — the bottom mini-article sections, which every earlier
block migration had missed.

**«اسلایدر محصولات» is the homepage's `BestSellers`**, not a look-alike: `products`,
`usedProducts` (rendered after the products with `UsedProductCard` and its own quick view),
`title` (its first word is the orange one, like the homepage), `subtitle`, `cta`, `ctaHref`;
defaults in `PRODUCT_SLIDER_TEXT` (`homeBannerTexts.js`), shared with the component. An empty
button text or link hides the button. The props the block needs all default to the homepage's
current output: `isolated` adds a per-instance class next to the base nav/pagination classes
(Swiper resolves string selectors document-wide — two sliders on one page drove each other),
and `fitContainer` switches to container breakpoints inside a merged cell.

**«کارت محصول»** takes a product *or* a used listing (`clears` empties the other; a cleared
single pick is `null`, which the validator accepts — `[]` was not). Used listings render with
the second-hand card, priced in toman like everywhere else.

**«نوار برندها» is the homepage's `BrandsTicker`** over `getTickerBrands()` (logo brands, by
`order`). `brands` absent means **all** — a new brand appears automatically; removing one in
the editor stores the explicit rest, and the search (entity type `tickerBrand`, open on focus)
offers only removed brands to add back. The ticker shape gained `id`, and its cache key moved
to `ticker-brands-v2`, because the cached shape had none.

**Full width.** `FULL_BLEED_BLOCK_TYPES` (`articleBlockTypes.js`) lists the blocks that span the
page like on the homepage: the product slider, brand bar, both banners, the series and review
sliders. Each wraps itself in `FullBleed` at the top level; a **merged block made only of
these** (two banners side by side) is wrapped as a whole. Inside a merged cell or on an image
they stay in their slot.

```bash
npm run test:block-consolidation
```

### Authoring: a block clipboard, and what scales with what

**Copying a block between documents** goes through `src/lib/articleBlockClipboard.js` —
`localStorage`, because each document (article, brochure, mini article) has its own editor
on its own page and React state cannot span them. A block is just JSON, so nothing needs a
server round trip. Every block card carries a «کپی برای سندِ دیگر» button next to the
existing duplicate (duplicate stays *within* the document; this one travels), and a paste
button appears beside «افزودن بلوک» only when the clipboard holds something the current
editor accepts.

| rule | why |
|---|---|
| paste always runs `cloneWithFreshIds` | ids are unique across a document's whole tree; without it, pasting into the same document made the save 400 |
| a type that is no longer in `ARTICLE_BLOCK_TYPE_SET` is refused | the clipboard can outlive a deploy |
| `allow` is honoured | the image slider only takes images, so the paste button hides there |
| paste runs `normalizeHeaderPosition` | the header block stays at index 0 |
| reads and writes never throw | a private window or blocked storage just leaves the buttons inert |

**Blocks on an image scale with the image, not the viewport.** They carry their own fixed
sizes (`text-2xl`, `px-6 py-5`, `border-r-4`), which read the *page* breakpoints — on a
phone the frame shrank and the block did not, so it covered or overflowed the picture.

The first attempt rewrote sizes element by element in `em`, and was incomplete by
construction: every block not in that list (quote, callout, table, anything added later)
stayed full size. Instead of enumerating elements, the **whole layer is laid out in a
reference space and then scaled once**:

```css
.a-image-overlay { container-type: inline-size; }
.a-overlay-scale { --a-overlay-ref: 40rem; width: 100%; height: 100%; }
@supports (zoom: 1) {
  .a-overlay-scale { zoom: min(1, tan(atan2(100cqw, var(--a-overlay-ref)))); }
}
```

- **`zoom`, not `transform`** — zoom affects *layout*, so percentages resolve in the scaled
  space and `100%` still fills the frame exactly; a transform would leave the layout box at
  full size.
- **`tan(atan2(a, b))`** is the standard way to get a unitless ratio from two lengths; `zoom`
  needs a number, and CSS cannot divide one length by another directly.
- **`min(1, …)`** means a frame wider than the reference is untouched, so desktop renders
  exactly as before.
- Because it is one factor on the whole subtree, *every* block scales — width, height, font,
  padding, margins, borders, radius — including ones that do not exist yet.

Measured on one article with a heading, quote, paragraph, callout and button stacked on a
420px image: at a 740px frame `zoom: 1` and the painted sizes are unchanged; at a 318px
frame `zoom: 0.497` and every block halves (quote 100→63px tall, callout 102→52, button
52→26 and 83→41 wide) with nothing outside the frame. Outside an image nothing changes —
the rules exist only under `.a-image-overlay`.

**Default spacing is per type.** "Zero unless configured" stays the general rule;
`BLOCK_DEFAULT_SPACING` lists the three deliberate exceptions — heading and paragraph get
1rem top and bottom, the Tenador title gets 5rem at the **bottom only**. An admin's
`style.spacing` replaces the default outright, and `layout.mt`/`mb` still override one side
at a time; the paragraph's old `my-5` class is gone so there is only ever one source.

The brand form now links straight to a preview for the brochure and for each category's mini
article, in a new tab so an unsaved brand form is not lost.

```bash
npm run test:block-layout   # includes tests/blockAuthoring.test.mjs
```

### Rich text beyond paragraphs, and the block form layout

The callout («نکته برجسته») text, each FAQ **answer** and the newsletter description use the
same `RichTextField` as the paragraph — no second editor. The formatted copy always sits
**beside** the plain text, never instead of it, and is only stored when there is real
formatting (`richTextValue`), so existing content needs no migration:

| block | plain (unchanged) | formatted |
|---|---|---|
| callout | `data.text` | `data.html` (same keys as a paragraph) |
| faq | `items[].answer` | `items[].answerHtml` |
| newsletterCta | `data.description` | `data.descriptionHtml` |

- The plain copy is what everything else reads: FAQ JSON-LD (`articleSeo.js`), block
  summaries, and word count — `countArticleWords` skips any `<key>Html` that has a plain
  `<key>` next to it, exactly like `html`/`text`.
- A rich field declares `htmlKey` in the registry when its plain key isn't `text`;
  `BlockFields` maps `{text, html}` onto the two keys. `align: false` hides the alignment
  buttons for fields that are not the block itself (alignment is block-level `style.align`).
  The callout keeps alignment and the renderer applies it.
- Each FAQ answer stores its **own** alignment in `items[].answerAlign`
  (`FAQ_ANSWER_ALIGNS`: right/center/left/justify, only stored when set). `RichTextField`
  takes `aligns` to opt into «تراز»; block-level `style.align` still accepts only the three
  values, so no other block gained a justify button.
- **Only single-control fields sit in a `<label>`** (`SINGLE_CONTROL_KINDS` in
  `BlockEditor.jsx`; everything else is a `div`). A `<label>` without `for` forwards any click
  that isn't on a control to its *first* control — a click in the FAQ answer's
  contentEditable focused the question, a click on an entity chip hit the first chip's
  remove button, a click on an image preview opened the file picker.
- FAQ **questions**, titles, labels and the Tenador title stay plain: a question sits in a
  `<summary>`, where a link fights the toggle.
- `RichParagraph` in the renderer emits the old `<p>` byte for byte when there is no html. With
  html it adds `rt-inline`, which gives only the **descendants** the size-following line
  height — the paragraph keeps its own `leading-7`/`leading-8`, so bolding a word moves
  nothing, while a 28px span still gets room.

**Form layout is presentation only.** Registry fields may carry `row` (consecutive fields with
the same `row` share a flex-wrap row) and `section` (a small heading above that row); width
comes from the field kind (`fieldWidth`: short controls — select, number, font size,
checkbox, image height — `basis-32 max-w-64`, text `basis-44`, a rich field beside a short
control `basis-[30rem] grow-[6]` so its toolbar stays on one line, editors full width).

**The editor's look is one design system in `admin-theme.css`**, not classes scattered per
form: `--be-*` tokens on `.admin-scope` plus `.a-block-card`, `.be-head`, `.be-icon`,
`.be-act`, `.be-menu`, `.be-body`, `.be-label`, `.be-input`, `.be-rich`, `.be-well`,
`.be-more`, `.be-add`, `.be-upload`. They live in `@layer components`, so a Tailwind
utility next to them still wins — but **a fixed-width box is `be-input w-28`, never
`inputClass` + `w-28`**: two width utilities fight and `w-full` wins (that is what had
collapsed the slider's range track to a dot). The card is *not* `.a-card` any more: that
rule is unlayered and would beat every layered card state.

| element | rule |
|---|---|
| card | white, 1px border; only the innermost focused card gets the ring (`:focus-within:not(:has(.a-block-card:focus-within))`) |
| type | the group colour, as before the redesign: card border + 4px leading stripe in `--admin-block-accent`, header on `--admin-block-tint` with an accent divider, accent icon on a white tile. Selection is a ring only, so the type colour stays visible while editing |
| header | grip · position · icon + name (summary when collapsed) · up/down/duplicate (`be-quiet`: hover/focus on mouse devices, inside «⋯» on phones) · appearance · «⋯» (move to position, copy to another document) · delete (separated, red on hover) · collapse |
| nested editors | `mergedBlocks` / `imageSliderBlocks` render in a grey `.be-well`, not a second frame; slider children are titled «اسلاید n» |
| `advanced: true` (registry) | grouped in one closed «تنظیمات بیشتر» at the position of the last advanced field, with a dot when any of them is set — image height/darkness, button icon/size/placement |

Inputs are `py-1.5`-ish (`.be-input`, 32px; `.be-check` matches); selects use
`appearance: none` with a drawn chevron so they match inputs; long hints live in `title`
rather than under the control; a block's *only* field hides its label (it repeats the
header) except the merged block's, which is guidance; sub-settings and a single image
are not boxed; FAQ items and several images are one divided list, not a box each.
`ImageUpload` takes `compact` (a labelled «انتخاب تصویر» button over the same hidden
input, always-visible remove) for these forms; every other form keeps its default. Rows are flex-wrap rather than breakpoint grids because
cards nest at very different widths (merged, on an image, in the preview modal) and wrap
follows the card's real width. **Do not use container queries here** — `container-type`
adds layout containment, which would trap absolutely-positioned dropdowns (entity search,
font-size list) in a new stacking context under the next card.

The nested add buttons take their label from the field: «بلوک روی تصویر» (image, in the
media group's colour via `data-block-group="media"` — the group colour selectors no longer
require `.a-block-card`) and «افزودن بلوک به ترکیب» (merged, text only). The article-level
button, the image slider's button and the floating bar are unchanged.

```bash
npm run test:block-layout   # includes tests/richTextBlocks.test.mjs
```

### The «آیکن و لوگو» block

One image picked from a real sport, brand, serie or category, an optional rich text under it,
and an optional link — all in **one frame** (background, radius, padding).

```
data: { source: "type:id", url, alt, imageLabel, width, height|null, radius, padding,
        text, html, href, shade, shadeColor, shadeColor2, shadeMode?, shadeDirection? }
```

| piece | where |
|---|---|
| which fields are images | `ENTITY_IMAGE_SOURCES` in `src/lib/entityImages.js` — sport `icon/image`; brand `logo/icon/monochromeLogo/image`; serie `logo/headImage/image` + every `sportImages[]` image (labelled with the sport); category `icon/image` + `customTab.icon` and its items' images. `entityImageOptions` drops blanks and duplicate URLs |
| source search | entity type `imageSource` — **one** search across all four types; ids are composite `type:id` (`parseImageSource`), the sub-line says the type and the image count (or «بدونِ تصویر») |
| the chosen source's images | entity type `entityImages&source=type:id` → `EntityImageGrid` in the editor (loading / failed / no images / grid with the selection marked) |
| background | **the image block's colour layer**, not a second one: same keys, `ImageShadeField background` in the editor (hides above/below), `imageShadeLayer(data).background` in the renderer. Absent `shade` → 100 (a light grey by default); an explicit `0` is "no background" |

Rules that are load-bearing:

- **The size belongs to the box, never to the file.** `iconLogoBox(data)` (`entityImages.js`)
  is `width × (height ?? width)`: `height: null` («حفظِ نسبت») is a *square* box, an explicit
  height is exactly width×height. The image is `fill` + `object-contain object-center` inside
  it, so a 24×24 icon, a 1200×200 logo and a 150×900 logo with the same settings give
  pixel-identical blocks, and none is ever stretched. It used to be `height: auto` on the
  `<img>`, i.e. the file's aspect ratio decided the block's height — and unticking the box
  probed the file's natural size to pick the height, the same bug from the editor side.
  `max-w-full` + `aspect-ratio` shrinks the box *at its ratio* in a narrow slot (a fixed
  height used to stay put while the width collapsed).
- **The link is a stretched `<Link>` (`absolute inset-0`), never an `<a>` around the frame**:
  the rich text may carry its own links, and `<a>` in `<a>` is invalid HTML. Only the text's
  inner `<a>` are lifted above it, so a click on plain text still follows the block's link.
- **No text, no paragraph** — the frame has no empty space below the image.
- Changing the source `clears` `url`/`alt`/`imageLabel`, so an image never outlives its source.
- Settings follow the workflow in five registry `section`s: source → size → background → text → link.

```bash
npm run test:icon-logo
```

### Storefront attribute filters: ranges and single colour

`src/lib/attributeFilters.js` decides each filterable fixed attribute's type from the values on the page.
**Only when every value is a plain number** (`toNumber`: Persian/Arabic digits and `٫` count, any letter or
unit does not — `305g` keeps buttons) it is `type: "number"` with `min`/`max`/`step`, and the sidebar shows
a range like the price. Its selection is `{ min, max }` (`null` = no bound, reaching either end of the slider
clears that bound), in the URL as `Name_min`/`Name_max`; an old `?Weight=300` link becomes the range of
those values. Colour is single-select (`?Color=a&Color=b` keeps the first).

- A range on a non-number attribute is ignored, and `pruneAttributes` drops a selection whose shape no
  longer matches the merged type after a category change.
- Arrays on a number attribute still mean exact values: campaign rules (`EventForm` passes `exactValues`,
  `resolveAttributeRule` stores arrays) and the order-flow picker are unchanged.
- `parseCategoryAttributes` accepts `{min, max}` of finite numbers (or null) only; anything else is a 400.

```bash
npm run test:attribute-filters
```

### Listing filters in the URL (`/products`, `/ready-to-ship`)

Every filter of `ProductListClient` (search, sport, target audience, category, brand, serie, condition, price, attributes)
is in the query, so a filtered link can be copied. `src/lib/listingUrlFilters.js` reads/writes all but the attributes; a new
list filter = one entry in `LIST_PARAMS`. Initial state comes from `useSearchParams` (already filtered in the server HTML); a URL
changed by anything else (Back, a menu link) is read again. Writes wait 150ms, because browsers cap `replaceState` calls.

**The default listing has no kids products** (`buildStorefrontAudienceMatch`). `/products` gets only their count
(`kidsTotal`) and the client loads them when «بچگانه» is selected. `/ready-to-ship` has everything in memory and passes none.

```bash
npm run test:attribute-filters
```

### «تخفیف‌ها» (`/discounts`)

`/products` with only discounted products: same `ProductListClient` (`discounted` prop), same filters, kids products loaded on demand.

- A discount is not a product field. `getDiscountedProductIds` (`productListing.service.js`) prices every active product with
  `attachListingPrices` and keeps those whose card shows a percent; `getProductListingPage({ filter: { discounted: true } })` and
  `/api/storefront/products?discounted=1` list by those ids. Cached 300s, because a rule's start or end purges no tag.
- Sort by the card's percent is client-side (`?sort=discount-desc|discount-asc`, `sortByDiscount`); sold-out products stay last.
- Settings are one `SiteSetting` (`discounts_page`: header title and image, mini articles `blocks` / `blocksBottom`), edited in the
  «صفحه تخفیف‌ها» tab of `/p-admin/admin-pages` (`discountsPage.view/edit`). `PUT /api/admin/discounts-page` writes only the keys it is sent.

```bash
npm run test:discounts-page
```

### «کالاهای در دسترس ارسال فوری» (`/ready-to-ship`)

Products physically in an Iran warehouse right now, with a count per variant on each card. Same
`ProductListClient` (search + every filter) as `/products`; the card renders the stock block only when
the product carries `iranStock`, so no other page changes.

| file | role |
|---|---|
| `src/lib/iranStock.js` | pure counting: `computeIranStock` |
| `services/iranStock.service.js` | reads both DBs, `getIranStockProducts` (60s cache — the warehouse app invalidates nothing) |

A unit is one `ItemTracking` barcode with `status: IR_WAREHOUSE`, in a warehouse whose `locationType`
is `IRAN`. **Only a barcode scanned onto an order (`tenadorOrderId` or `relatedOrder` set) leaves the
count.** An order line with no barcode scanned yet subtracts nothing — the owner's rule: the scan is
what ties a unit to an order. (An earlier version also subtracted unscanned open-order lines; it was
removed on purpose.)

- A `variantRef` to a deleted variant is re-matched through the warehouse's `variantKey` (exact, then
  values-only), unique match only; otherwise the unit shows as its own dashed chip with the warehouse
  text, never guessed into a variant.
- Filter labels: categories are per sport, so two categories with the same title (tennis and padel
  «راکت») are shown as «راکت (تنیس)» / «راکت (پدل)» by `FilterSidebar`, from `category.sport`.

**Second-hand items are listed too** (`isUsed: true`, rendered by `UsedProductCard` with the same
stock block). A used item is in stock when its `useditemtrackings` record (the warehouse's separate
collection, keyed by `usedProductRef`) is `IR_WAREHOUSE` in an `IRAN` warehouse, not reserved, not
scanned onto an order (`freeUsedProductIds`), **and** the `UsedProduct` is `available` with no `order`.
Each one sits right after its new model (`mergeUsedAfterBase`) and carries its base product's
brand/sport/category/serie/attributes, so every existing filter works on it unchanged; its price is
its own (EUR → toman). The «وضعیت کالا» (نو / دست دوم, `?condition=`) filter group only appears
when the list holds a used item, so `/products` and the sport pages are untouched.

```bash
npm run test:iran-stock
```

### SEO panel (`/p-admin/seo`)

One place where an SEO specialist sets, for **any public URL**: title, meta description, the visible H1,
a focus keyword (stored only, never output), an optional canonical, image alts, and an intro text on listing
pages. Plus `robots.txt`, sitemap controls and a redirect manager. Edit pages only carry a «تنظیمات سئو»
button that links to the item's page in the panel (`SeoSettingsButton`); no SEO field was added to them.

| piece | file |
|---|---|
| URL → page (kind, key, default title/H1, images, editHref) | `services/seoPageResolver.js` `resolveSeoPage(url)` — the only way the panel finds a page; a URL that does not resolve is a 404, never a guess |
| read / save one page (versioned, 409 on a stale version) | `services/seoPanel.service.js` `readPanelPage` / `savePanelPage` |
| per-page store | `models/SeoPage.js`, keyed by **entity id**, not URL (`seoKeys.js`: `product:<id>`, `taxonomy:sport=…,category=…`, `path:/about`…) so a slug change never orphans settings |
| render side | each public page's `generateMetadata` calls `getPageSeo(key)` + `applySeoOverrides`; the H1 through `seoH1`, alts through `seoImageAlt`, intro through `SeoIntro` (below the product list) |
| robots / sitemap settings | `SiteSetting` keys `seo_robots` / `seo_sitemap` via `seo.service.js`; `src/lib/seo/robotsTxt.js`, `sitemapSettings.js` |
| redirects | `models/SeoRedirect.js`, `src/lib/seo/redirects.js` (validation), `redirectMap.js`, served by `src/middleware.js` |
| API | `/api/admin/seo/{resolve,page,pages,entity-urls,robots,sitemap,redirects}` — `seo.view` / `seo.edit` / `seo.technical` |

**Two stores, one datum.** Articles and article categories already had SEO fields in their own editors, so
the panel reads and writes **those** (`article.seo`, `article.cover.alt`, `category.seo`) instead of a second
copy, with a compare-and-set on `updatedAt`. A campaign's title/description stay in `event.seo`; the rest of
an event goes to `SeoPage`. Everything else lives only in `SeoPage`. Known gap: the article editor does not
send a version, so saving an article that was open while the panel changed it overwrites the panel's edit
(the panel side detects the opposite case as a 409).

Rules that are load-bearing:

- **Empty means the page's default.** No override is stored for an empty field; a custom title is printed
  exactly as written (no «| تنادور»). The description is never empty: the page summary fills it.
- **One H1 per page.** The homepage got a visible H1 bar under the hero slider; the article «هدر» block now
  renders its title as a `<p>` so an article has exactly one H1. On CMS pages only the first hero is the H1;
  later heroes render the same look as a `<p>`. A brochure header with no title is a `<p>` too (the brochure's
  own `sr-only` H1 is then the page's H1).
- **«H1 فقط در کد» (`h1Hidden`) is opt-in per page, default visible.** Stored like `h1` (`SeoPage.h1Hidden`, or
  `seo.h1Hidden` on articles and article categories, which `sanitizeSeo` must keep or every article save wipes
  it). When set, the H1 stays in the HTML as `sr-only` with the same text, and the visible title **and its
  decoration** (the accent bar under it) are removed. Everything goes through `PageH1`
  (`src/components/common/PageH1.jsx`) or `SportHero`'s `headingHidden`; a page reads it with `seoH1Hidden(seo)`.
  A new page that reads `seoH1(seo…)` must pass `seoH1Hidden(seo)` too — `tests/seoPageOutput.test.mjs` counts
  them per page. The panel warns the admin that the hidden text must match the page topic (hidden text that
  differs from the page is what Google treats as cloaking).
- **A canonical must point at this site**, resolve to a public page, and not be a redirect source or a
  noindex article/category; it is stored absolute (`absoluteSeoUrl`).
- **The intro editor is the block editor minus `header`**, sanitized by `sanitizeArticleBlocks`; only pages
  whose resolver result has `hasIntro` accept one.
- **Redirects run in the middleware on every public path** (matcher excludes `/_next`, `/api` and files;
  admin and user areas keep their own entries and are never redirect sources). The map is read from Mongo
  at most once per 60s per instance (`redirectMap.js`), so a change takes up to a minute; on a DB error
  the previous map stays and requests pass through. The request's query string is appended to the
  destination. Duplicates, self-redirects, loops and chains are refused (checked against active redirects).
- **The sitemap lists only canonical, indexable URLs**: per-type toggles, an excluded-URL list, and redirect
  sources and pages whose canonical points elsewhere are dropped.
- Saves revalidate the `seo` tag (+ `articles`/`events`), the sitemap and the sport-pages CDN.
- **No request waits on the redirect map.** An expired map is served while it refreshes in the
  background; a cold instance waits at most 300ms, then passes the request through without redirects.
- **A canonical pointing at the page itself is stored empty** (it is the default), so a slug change
  cannot leave it pointing at a 404. The panel's list rebuilds each page's current URL from its key
  (`currentSeoPath`), since `SeoPage.path` is only refreshed on save.
- **After deploy run `npm run ensure:indexes`**: the unique indexes on `SeoPage.key` and
  `SeoRedirect.source` are what stop two concurrent saves from storing duplicates (`autoIndex` is off).

```bash
npm run test:seo   # every SEO suite: fields, storage, resolver, page output, robots, sitemap, redirects, admin API
```

### Slug System

`SlugRegistery` model maps dynamic URL segments (sport/category/brand slugs) to their entity types. `actions/registerSlug.js` is a server action that creates entries on entity creation. This powers ISR revalidation — when a slug is revalidated, the correct entity page is rebuilt.

**Categories are scoped under a sport.** A `Category` has a required `sport` ref, and the slug is unique only within that sport (compound index `{ sport, slug }`) — two sports can each have a `racket` category. The public URL structure is nested: `/[sportSlug]/[categorySlug]` (e.g. `/tennis/racket`). Correspondingly `SlugRegistery` is no longer globally unique on `slug`; uniqueness is `{ type, slug, filterValue }`. Existing prod data must be migrated with `npm run migrate:category-sport`, which drops the old global `slug_1` indexes and reports any categories still missing a sport (these stay hidden from storefront/sitemap until assigned one).

### Feature Subsystems

Beyond the storefront, several self-contained subsystems each span a model + service + API + admin/site UI. Start from the service file (the entry point) when working on one:

| Subsystem | Entry point(s) | Notes |
|---|---|---|
| Events / campaigns | `services/event.service.js`, `services/eventProductResolver.js`, `models/Event.js` | Campaign platform with theme/effect system and resolver-driven product selection; public pages live at `/collection/[slug]` (old `/events` paths 301-redirect in `next.config.mjs`) |
| Articles / blog | `services/article.service.js` (admin CRUD), `services/publicArticle.service.js` (public), `models/Article*.js` | Block-based articles (same block idea as CMS pages) with categories, tags, revision snapshots, and slug-change redirects; article-category slugs live at the URL root, so they are collision-checked against sport/brand slugs and the reserved-route list in `utils/articleRoutes.js`; supports scheduled publishing (`publicArticleFilter`) |
| Admin notifications | `services/notificationService.js`, `models/Notification.js` | Bell/sidebar UI; beware the payment dual-path/webhook early-return gotcha |
| Admin audit log | `models/auditPlugin.js`, `src/lib/adminAuditScope.js`, `src/lib/auditEntities.js`, `models/AdminActivity.js` | Append-only ledger of what each admin actually changed — see **Admin audit log** below |
| User broadcasts | `services/userNotificationService.js`, `models/UserNotification*.js` | Admin→user broadcasts with watermark read-tracking |
| Reviews / comments | `services/comment.service.js`, `models/Comment.js` | Moderated, one-per-product, "verified purchase" badge, buyer photos and one level of replies — see **Comment photos and replies** below |
| Support tickets | `models/Ticket.js`, `models/TicketMessage.js`, `api/tickets`, `api/admin/tickets` | Department/priority ticket system with per-ticket chat (user dashboard + admin panel), attachments via `/api/upload`, email notice on admin reply |
| CMS info pages | `services/pageContent.service.js`, `src/lib/pageDefaults.js`, `models/PageContent.js` | Block-based editor; `SectionRenderer` renders blocks; `ContactMessage` inbox. A section `{ type: "articleBlocks", blocks }` («استفاده از بلوک‌های مقالات») holds article blocks: same `BlockEditor`, `sanitizeArticleBlocks` on save (`src/lib/pageSectionsValidation.js`), `ArticleBlockRenderer` on the page; `header` excluded (the hero is the H1). `npm run test:page-article-blocks` |
| Home custom sections | `src/lib/homeCustomSections.js` (slots, validation), `models/HomeCustomSection.js`, `services/homeCustomSections.service.js`, `api/admin/home-custom-sections` | «سکشن‌های کاستوم» card in the homepage tab of `/p-admin/admin-pages` (`homeCustomSections.view/edit`). Each section = name (panel only) + `position` (a slot key, rendered as `slot("<key>")` in `(Site)/page.js` — a test fails if one is missing or out of order) + `order` + `enabled` + article `blocks` (no `header`). Created disabled; empty sections never render. Blocks are edited in `BlockDocumentEditor`, meta in the list; each PUT touches only the keys it sends. Saves purge the `home-custom-sections` tag and `/`. `npm run test:home-custom-sections` |
| Site footer | `src/lib/siteFooter.js` (defaults, normalize, validate), `services/siteFooter.service.js`, `api/admin/footer` | `SiteSetting` key `site_footer`, edited in the «فوتر سایت» tab of `/p-admin/admin-pages` (`footer.view/edit`). Read in `(Site)/layout.js` and passed to `Footer`; a save purges the `site-footer` tag and the sport-pages CDN. Nothing saved → defaults; a saved `""` hides that text. `npm run test:site-footer` |
| Coach system | `models/CoachCredit.js`, `models/CoachWalletTransaction.js`, `api/admin/coach-*` | Coach applications, codes, credits/wallet |
| Second-hand / used | `models/UsedProduct.js`, `api/admin/used-products` | Used-product listings with health scale |
| Installments | `models/Installment.js`, `api/installments`, `workers/installmentReminderWorker.js` | Check-based installment payments + due-date reminder worker |
| Order flows | `src/lib/flowTraversal.js`, `p-admin/admin-order-flows`, `models/OrderFlow*` | Admin-defined DAG of order stages; traversal turns the graph into a customer-facing step sequence |
| Financial analytics | `services/analyticsService.js`, `p-admin/financial` | Revenue/collected/outstanding/collect-rate via aggregation pipelines (no N+1); overdue from installment-check due dates |
| Web push | `src/lib/push.js`, `models/PushSubscription.js` | Server-side Web Push via VAPID; Node-only (needs native crypto); auto-prunes expired subscriptions (404/410) |

### Comment photos and replies

One `Comment` model carries everything: `product` **xor** `usedProduct`, an optional
`parent` (one level, never deeper), and `images` (≤ 4). Photos and replies are not a
second system — they are the same document with two more fields populated.

**Who may attach a photo.** The rule is the *purchase*, not the product type. It used to
be `!usedProduct || !verified → 403`, which is why buyers of new products could not post
photos; it is now just `!verified → 403`. `verified` is set server-side only after
`POST /api/comments` confirms the order belongs to the caller, contains the item, and is
`SENT`/`DELIVERED` — the client cannot assert it. Every URL must live on the configured
ImageKit host (`isTrustedImageUrl`), so an approved comment can never render a
third-party image.

**Upload happens before the comment is created**, in `ReviewModal`. A failed upload throws
before `POST /api/comments` is ever called, so there is no half-saved comment to clean up —
and the user still has their text and their files to retry with. Image validation runs
*before* the reply/top-level branch too, so no path can quietly drop the array.

**Replies are deliberately one level deep.** `POST /api/comments` refuses a parent that is
missing (404), not approved (409), belongs to another product (400), or is itself a reply
(400); replies carry no images and no rating. A reply never counts as its author's
one-per-product top-level comment — the duplicate check and the unique indexes are all
scoped to `parent: null`.

**Nothing is ever orphaned, from either end:**

| where | what stops the orphan |
|---|---|
| `DELETE /api/admin/comments/:id` | deletes the parent's replies with it, and their notifications |
| `getApprovedReviews` | one query, nested in memory; a reply whose parent is not in the approved set is dropped entirely — it never resurfaces as a standalone review |
| admin list route | reads the parent's text with a **second query, not `populate`**. Populate returns `null` for a deleted ref and the `parent` id goes with it, so the panel would lose the fact that the comment is a reply at all. The raw id stays and `parentComment: null` renders «والد حذف شده است» |

**The duplicate race.** `findOne` then `create` has a window two concurrent submissions can
both pass. The partial unique indexes on `{user, product}` / `{user, usedProduct}`
(`parent: null` only) close it, and the route translates `E11000` into the same 409 as the
pre-check. `autoIndex` is off, so they are built by `npm run ensure:indexes`; if legacy
duplicates block the build that script reports it and nothing breaks — the pre-check still
stands.

**Backward compatibility.** `images` defaults to `[]` and `parent` to `null`, so every
pre-existing comment is already valid without migration. `getApprovedReviews` still honours
the legacy `status`-less `approved: true` shape and hands those comments an empty `replies`.

**Admin edit.** «ویرایش» on a comment card (`CommentEditModal`) → `PATCH /api/admin/comments/:id/content`
(`comments.edit`, not granted to any existing limited role automatically). It writes only text, rating and images: status,
reward and `isVerifiedPurchase` are never touched. Unsent keys are left alone, `rating: null` removes the rating, replies
have text only, and a stale `updatedAt` is a 409. Images already on the comment may stay on any host; new ones follow the
buyer's rule (ImageKit host, verified purchase). It uses `findOneAndUpdate`, not `save()`, because `save()` would give a
legacy comment without `status` the default `pending` and unpublish it. The input rules live in `src/lib/commentInput.js`,
shared with `POST /api/comments`.

`src/components/ui/CommentImageLightbox.jsx` is the single lightbox — the admin panel, the
product page and the second-hand section had (or would have had) three byte-identical
copies. `object-contain` inside `max-h`/`max-w` is what makes any aspect ratio safe; the
thumbnails are `aspect-square` + `object-cover` so a panorama cannot stretch a grid.

```bash
npm run test:comment-photos-replies   # real mongo, real schema, real unique index
```

### Admin audit log

Records are built from the **Mongoose layer**, not from route handlers. The
permission gate runs before a handler and only knows the permission key, so its
record can only ever say "an authorized write happened"; instrumenting all 121
admin routes by hand would go stale the first time someone adds a route. The
only layer every mutation passes through — and the only one that sees before and
after values — is Mongoose.

Flow of one admin write request:

1. `requireAdminPermission()` calls `openAuditScope()` **synchronously, before
   its first `await`**. This ordering is load-bearing: `AsyncLocalStorage.enterWith`
   attaches to the current async frame, and until the first `await` that frame
   still belongs to the *handler*. Move it after an `await` and the scope is
   invisible to everything downstream. A test in `tests/adminRbac.test.mjs` locks
   the order in.
2. The gate activates the scope only for a **write** key. Public traffic, workers
   and read-only admin requests never open one, so they cost nothing.
3. `models/auditPlugin.js` (a global Mongoose plugin) snapshots documents on
   `init` and emits an event from each `post` hook — so an event exists only when
   the write really happened. Events written inside a transaction that later
   aborted are dropped by checking `session.transaction.state`.
4. `after()` fires `flushAuditScope()` once the response is sent. It collapses all
   the request's mutations into **one** record: the highest-`priority` entity is
   the subject, the rest go in `related`. With no mutations it writes the old
   `authz.granted` / `attempted` record, so pre-existing records keep their meaning.

Gotchas:

- **`mongoose.plugin()` only affects schemas compiled after it runs.** Adding hooks
  to an already-compiled model silently does nothing. Hence `src/instrumentation.js`
  (runs before everything) plus `models/auditPlugin.js` being the first import in
  `models/registerModels.js`.
- **The ALS store lives on `globalThis`.** Next bundles the module into more than one
  layer; a per-module `new AsyncLocalStorage()` gave instrumentation and the routes
  separate stores, and the plugin silently collected nothing.
- Routes that write their own record via `auditor()` call `markAuditHandled()`
  automatically, which suppresses the generic one.
- Add an entity to `AUDIT_ENTITIES` for a better label/diff; coverage does **not**
  depend on it — unknown models fall back to a generic descriptor. Add noisy or
  side-effect models to `AUDIT_IGNORED_MODELS` instead.

```bash
npm run test:admin-audit     # plugin + flush against a real replica set
npm run verify:audit-trail   # real HTTP against a built app on a throwaway DB
```

### State Management

- **Server state:** `unstable_cache` + on-demand revalidation (described above)
- **Auth state:** React Context via `UserProvider` / `useUser()`
- **UI state:** Zustand v5 store in `src/lib/store.js` (`useDashboardStore`)

### Key Conventions

- **RTL/Persian first:** The app is fully right-to-left. UI components use Vazirmatn font (loaded in `src/app/globals.css`). Always consider RTL layout when building new UI. Farsi inline comments are common throughout the codebase.
- **Images via ImageKit (migrated from Cloudinary):** Uploads go through `POST /api/upload` using the ImageKit SDK; coach-document PDFs are uploaded as private files and served through the signed-URL proxy at `src/app/api/files/pdf/route.js`. `next/image` uses a custom loader (`src/lib/imagekitLoader.js`) so Vercel image optimization is bypassed entirely; the loader still passes through legacy `res.cloudinary.com` URLs until the DB migration (`scripts/migrate-cloudinary-to-imagekit*.mjs`) is fully done, and skips transforms for SVGs (adds `tr=orig-true` to stop ImageKit rasterizing them). Never use local `/public` for user-uploaded content.
- **React Compiler is enabled** (`reactCompiler: true` in `next.config.mjs`) — don't add manual `useMemo`/`useCallback` for plain render memoization.
- **iPhone input zoom:** Safari zooms the page when an input under 16px gets focus. The last rule of `globals.css` lifts inputs to 16px on iOS only; an input larger than that must use `text-lg`/`text-xl`/`text-2xl` to keep its size there.
- **Tailwind v4:** No `tailwind.config.js` — configuration is done via CSS variables in `globals.css`. Primary color: `#aa4725`, secondary: `#ffbf00`.
- **Mixed JS/JSX:** Most files are `.js` or `.jsx`, not TypeScript. `tsconfig.json` exists but `strict` is off.
- **Path aliases:** `@/*` maps to `src/*`; `base/*` maps to the repo root.

### Environment Variables

Required in `.env` (no `.env.example` exists):

```
MONGODB_URI_TENADOR / MONGODB_URI_LOCAL / MONGODB_URI_WAREHOUSE
IMAGEKIT_PUBLIC_KEY / IMAGEKIT_PRIVATE_KEY / IMAGEKIT_URL_ENDPOINT / NEXT_PUBLIC_IMAGEKIT_URL_ENDPOINT
CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET   # legacy — only the one-off Cloudinary→ImageKit migration scripts need these
AccessTokenPrivateKey / RefreshTokenPrivateKey
GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET
NEXT_PUBLIC_BASE_URL / NEXT_PUBLIC_SITE_URL / NEXT_PUBLIC_LOGO_URL
EMAIL_HOST / EMAIL_PORT / EMAIL_USER / EMAIL_PASS / EMAIL_FROM / ADMIN_EMAIL
BULLMQ_QUEUE / BATCH_SIZE / PRECOMPUTE_CONCURRENCY / PRICE_CACHE_TTL
REDIS_URL                                                    # BullMQ connection (workers)
NEXT_PUBLIC_VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT   # Web push
CRON_SECRET                                                  # Authenticates Vercel Cron requests to /api/cron/*
AI_PROVIDER                                                  # gemini (default) | openai — shared AI layer (src/lib/ai)
GEMINI_API_KEY / GEMINI_MODEL / GEMINI_PROXY_URL             # Gemini (admin assistant + automatic product regeneration)
OPENAI_API_KEY / OPENAI_MODEL / OPENAI_BASE_URL              # only when AI_PROVIDER=openai
ADMIN_ASSISTANT_ENABLED                                      # "false" disables the assistant only
```
