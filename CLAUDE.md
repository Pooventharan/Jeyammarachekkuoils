# Jeyam Marachekku Oils — Project Instructions

## Business
Traditional wood-pressed (marachekku) cooking oil manufacturer, wholesaler & supplier based in Kangeyam, Tamil Nadu.

## Core Rules
- **No customer login or registration.** Customers never create accounts.
- **Identify customers strictly by normalized mobile number.**
- **One customer record per mobile number**; reuse it on every repeat order.
- **Each purchase creates a separate order** with its own **immutable delivery address snapshot**.
- **Minimal checkout flow:** Name + Mobile Number → Order Review → Confirm Order → Post-confirmation delivery details.

## Tech Stack (locked in)
- **Astro** SSR: `output: 'server'` with `@astrojs/node` in `standalone` mode (**`@astrojs/node` >= 10.0.5**).
- **Tailwind CSS** and **TypeScript**.
- **SQLite** via `better-sqlite3` or Prisma/Drizzle — zero-dependency database persistence.

- **Installed versions (Phase 1):** Astro 6.4.x, `@astrojs/node` 10.1.x, Tailwind 4 via `@tailwindcss/vite`, `better-sqlite3` 12.x. Astro 7 needs Node >= 22.23.4 and `better-sqlite3` 13 crashed on Node 22.13.1, so upgrade Node before bumping either.
- DB schema: `src/lib/db/schema.sql` (immutability enforced by SQLite triggers). Design tokens: `src/styles/global.css`, docs in `docs/design-system.md`. Scripts: `npm run db:init`, `npm run db:seed`.

### Storefront & Islands
- Keep product pages lightweight: Astro components first, minimal interactive islands.
- Use Vanilla JS/TS or Preact/React **only where needed**: cart drawer, pack-size pricing switcher, checkout.

### Backend APIs & Admin Protection
- Use Astro API routes (`src/pages/api/*`) and Astro Middleware (`src/middleware.ts`).
- Middleware protects `/admin` routes and `/api/admin/*` endpoints using **HTTP-only, signed session cookies**.

### File Uploads
- Store product photos locally in `public/uploads/products/` (or a configured persistent volume).
- Enforce strict MIME type and size validation.

### PWA & Strict Cache Isolation
- Use `@vite-pwa/astro` (or a custom Service Worker + `manifest.webmanifest`) so static assets and the offline fallback work reliably.
- Explicitly use `NetworkOnly` in the service worker **and** `Cache-Control: no-store` headers on `/api/*`, `/checkout*`, and `/admin*`, so customer, order, and admin responses are never cached publicly.

## Admin Panel
- Secure admin login.
- Product CRUD with photo uploads.
- Pack sizes & pricing management.
- Unique customer management (one per mobile number).
- Immutable order history.
- Delivery address editing for **active** orders only.
- Order status management.
- Dashboard stats.

## PWA & Security
- Installable web manifest, service worker, offline fallback page.
- Mobile-first UI.
- **Never cache customer, order, or admin data publicly** (exclude from service worker caches and shared/CDN caches; use `Cache-Control: private/no-store` on those responses).

## Design
- Palette (changed from forest green at the owner's request): dark wood browns, deep amber/oil gold, terracotta (`clay-*`), cream, earthy brown. No green in the brand; tokens are `wood-*`, `gold-*`, `clay-*`, `cream-*`, `earth-*` in `src/styles/global.css`.
- Premium product photography.
- Modern typography.

## Workflow
- Inspect existing code before modifying anything.
- Follow the existing architecture and conventions.
- Avoid unnecessary packages/dependencies.
- Validate all backend operations (inputs, mobile normalization, authorization).
- Test key workflows (checkout, repeat customer, address snapshot, admin order edits).
- Implement incrementally, **one phase at a time**.

## Phase status & decisions
- **Phase 1 (done):** scaffold, SQLite schema + seed, design tokens.
- **Phase 2 (done):** storefront, product pages, browser-side cart drawer.
- **Phase 3 (done):** `/checkout` (details → review → confirm), `POST /api/orders`, `/order/[orderNumber]`, `PATCH /api/orders/[orderNumber]/delivery`. Logic in `src/lib/orders.ts`; the server re-prices every order from the database. Order numbers are random and unguessable (`JM-XXXXX-XXXXX`), since they are the customer's only key. `src/middleware.ts` sets `Cache-Control: no-store` on `/api`, `/checkout`, `/order`, `/admin`. Test: `npm run build && node scripts/test-phase3.mjs`.
- On a repeat order the existing customer record (and its name) is reused; each order keeps its own name/mobile/address snapshot.
- **Home page reference:** the user supplied a competitor chekku-oil site (hero, category tiles, most-loved row, process video, stats band, slow-vs-fast comparison, how-we-make-it steps, testimonials, FAQ, store locations, dark footer) as inspiration for the home page. Borrow structure only; use our own brand, copy and photos.
- **Images:** 13 free-licence photos live in `public/images/*.webp` (9 Unsplash styled shots + 4 Tamil Nadu chekku photos from Wikimedia Commons, CC BY-SA). Provenance and licences are in `src/data/credits.json`, shown on `/credits` (linked in the footer). `scripts/fetch-images.mjs` re-creates them. Seed sets `products.image_path` only when empty, so admin uploads are never overwritten. These are stock images, to be replaced by the owner's own photos via the admin panel (Phase 4). The sesame product card uses a seeds-in-mortar shot because the sesame close-up was not clearly identifiable.
- **Phase 4 (done):** admin at `/admin` (dashboard, orders, products + pack sizes + photo upload, customers). Auth is a signed HttpOnly SameSite=Strict cookie (`src/lib/auth.ts`) enforced in `src/middleware.ts` for `/admin/*` and `/api/admin/*` (only the two login URLs are open; it fails closed if `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `SESSION_SECRET` (>= 32 chars) are not set). Secrets are read at runtime through `astro:env/server`, never inlined. Admin forms post to `/api/admin/*` and redirect back with a one-time flash cookie. Products and packs are hidden/switched off, never deleted, so order history keeps its references; a product with no active pack is auto-hidden. Order status is final once Delivered/Cancelled; items/prices/totals are never editable. Uploads are decoded and re-encoded to WebP with `sharp` (JPEG/PNG/WebP only, <= 4 MB, >= 200 px), saved under random UUID names in `UPLOAD_DIR` (default `public/uploads/products`) and served by `src/pages/uploads/products/[file].ts`, so a persistent volume works. Test: `npm run build && node scripts/test-phase4.mjs` (59 checks). Local dev credentials are in the git-ignored `.env`; change them before deploying.
- **Phase 5 (done):** installable PWA. `public/manifest.webmanifest` (standalone, dark wood theme #3d2010), icons in `public/icons/` (`npm run icons` regenerates them), `public/sw.js` (hand-written, no package), standalone `/offline` page. Worker rules: only GET; `/api`, `/checkout`, `/order`, `/admin` are network-only and never read from or written to a cache (offline shows only the generic `/offline` page); only `/`, `/products/*`, `/credits` HTML and static files (`/_astro`, `/images`, `/icons`, `/uploads/products`) plus Google Fonts are cached; responses marked `no-store`/`private` or non-200 are never cached. The private-path list in `sw.js` must stay in sync with `src/middleware.ts`. Registered only in production and not on admin pages. Bump `VERSION` in `sw.js` to retire caches. Run everything with `npm test` (76 PWA checks; business-rule map in `docs/business-rules-coverage.md`).
- **Home page (redesigned):** `src/pages/index.astro` takes its structure from the reference sites with our own copy. Sections: photo hero (hero-mortar), oils grid, "what wood-pressed means" (the 3 Tamil Nadu chekku photos, captioned as traditional presses, not our mill) with 4 process steps, slow-vs-fast comparison, oil-by-dish guide (reads live from the catalog; tasting notes are in the `guide` map keyed by slug), no-account order steps, bulk buying, FAQ. **No invented claims:** no testimonials, customer counts, store addresses or certifications until the owner supplies real ones. `Base.astro` takes a `flush` prop so full-bleed bands meet the footer. Still to add when real: owner's mill photos, testimonials, store/contact details, a process video.
- **Contact section:** home page "Visit or call us" is driven by `src/data/contact.ts` (phone, WhatsApp, email, address lines, Maps URL, hours). Empty or malformed fields (bad phone/email, non-https map link) are skipped and the whole section stays hidden until at least one of phone/WhatsApp/email/address is valid. Fill it in with the owner's real details; never use placeholders. Rebuild after editing.
- **Home page v2:** hero is a split layout with the bright `bottle-golden` photo in a gold arch (the old dark mortar hero was nearly invisible under its overlay, don't bring it back). Prominent gold `.btn-order` buttons: header "Order" (all storefront pages), hero "Order now", order-steps band, bulk band, and a sticky phone bar (`#order-dock`, hidden at the footer and on md+). Process section shows groundnut/coconut/sesame photos instead of the Wikimedia chekku shots (files and credits remain). Palette tokens in `global.css` were enriched (deeper forest, warmer gold, creamier cream); the manifest `theme_color` was left at #1f4430. Dev server can serve a stale page stylesheet after edits; check visual changes against `npm run build` + `node --env-file=.env dist/server/entry.mjs`.
- **Home page bands:** sections alternate dark/light, each with a tinted photo background defined as `.band-*` classes in the `<style>` block of `src/pages/index.astro` (hero dark forest, oils light + sesame grain, process dark earth + mortar, compare light + groundnuts, guide gold, order dark + slate coconut, bulk gold + wood board, FAQ cream, contact dark + castor leaf). Tints are 82–94% so text stays readable; keep new text contrast-checked when changing a photo or tint.
- **Palette v3 + hero photo:** green theme removed. Hero is a full-bleed `hero-wood.webp` (brightened, warmed, mirrored copy of the mortar photo; derived in `scripts/fetch-images.mjs`) with a dark-wood gradient only on the text side. Order band is terracotta over wood. Status badges keep a semantic green for Confirmed/success only. The earlier green arch hero and `bottle-golden` hero were replaced. A stronger hero photo (golden oil pouring, a real press) is still wanted; the owner's own photo would be best.
- **Ordering flow v2:** product cards (`ProductCard.astro`) are equal height (square photo, 2-line name slot, controls pinned to the bottom) with quick add: pack-size select + live price + "Add to cart" (button flips to "Added ✓", drawer is NOT opened so browsing stays fast; the product page still opens the drawer). Home mobile bar becomes "View cart (n) · ₹total" once the cart has items. Drawer: count in title, one gold "Checkout · ₹total" button, "Continue shopping". Checkout keeps the rule Name+Mobile → Review → Confirm, but the order summary (with "Edit cart") stays visible on both steps, step 2 is "Check your details", and name/mobile are remembered in the browser only (`jm_contact_v1`, never an account) to pre-fill repeat orders. Checkout must keep exactly 2 visible inputs (tested).
- **Language (Tamil default, English switch):** `jm_lang` cookie, read in `src/middleware.ts` into `Astro.locals.lang` (default `ta`); switcher strip in `Base.astro` links to `GET /api/lang?to=&next=`. All storefront text is in `src/i18n/index.ts` (`ta` typed against `en`); browser scripts read `<html lang>`. Products have `name_ta` and `description_ta` (admin fields added; migration runs on open). Pack labels are translated by `packLabel()`; order snapshots stay English. Any new storefront text must be added in both languages. Admin stays English. Notes and launch checklist (native-speaker review of Tamil copy) in `docs/i18n.md`. Test: `npm test` includes the Language suite (28 checks). Tamil needs `line-height` >= 1.4 (rule in `global.css`), and product-card names use the sans font at 14px on phones so long names such as விளக்கெண்ணெய் fit.
- **Redesign (reference: aishwaryamoils.com, layout and style only):** announcement bar, white header with nav (phone menu is a `<details>`), category circles, rounded banner grid, white product cards with a full-width add button, caramel process panel, cream footer, floating WhatsApp button (off on checkout/order). Tokens in `global.css`: `caramel-600/700` for headings and buttons, cream-50 is white, font is Inter with Hind Madurai for Tamil. This replaces the earlier photo-tint bands, split hero and Young Serif notes above. Still no invented ratings, reviews, offers or certifications, and no search or account icons (there are no accounts).
- **Catalog (owner decision):** exactly four products: Marachekku Groundnut, Coconut, Sesame (Palm Jaggery) and Sesame (Normal). No castor oil. `sesame-oil` is the Normal one. Seed hides `castor-oil` in existing databases. Palm Jaggery prices are copied sample values.
- **Cart (owner decision, replaces the earlier "quick add keeps drawer closed" note):** every Add to cart opens the drawer, which suggests the oils not yet in the cart, each with a pack select and Add button.
