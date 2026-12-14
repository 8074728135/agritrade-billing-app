# AgriTrade Ledger & Compare — Architecture & Build Plan

## 1. Product Overview & Constraints
- **Product:** AgriTrade Ledger & Compare — mobile-first billing, GST invoicing, stock ledger, and marketplace price comparison web app for small grocery and vegetable sellers in India.
- **Target Device:** Android smartphones (`360px` viewport width), tablet (`768px–1024px`), and desktop (`> 1024px`, max `1440px`), usable under weak or intermittent connectivity.
- **Money Representation:** Every monetary value is stored and computed strictly as an **integer number of paise** (`1 INR = 100 paise`). No floating-point arithmetic is ever used for currency. Display uses `₹` and Indian digit grouping (`1,23,456.00`).
- **Units & Base Conversion:** Supports `kg`, `g`, `litre`, `piece`, `dozen`, and `pack`, normalised internally to base units (`g`, `ml`, `piece`) for stock and price-per-unit comparisons.
- **Multilingual Support:** English (`en`), Tamil (`ta`), Telugu (`te`), and Hindi (`hi`) via JSON translation dictionaries (`src/i18n/`) with zero hardcoded UI strings and Noto Sans multi-script typography on screen and in PDFs.

---

## 2. Recommended Stack & Rationale

| Layer | Technology | Rationale |
| :--- | :--- | :--- |
| **Framework** | Next.js (App Router) + TypeScript | Unified full-stack SSR/CSR + typed API Route Handlers, fast mobile bundle, built-in routing and middleware. |
| **Styling** | Tailwind CSS | Exact design token mapping (`#047857`, `#0F172A`, etc.), deterministic responsive breakpoints (`360px` mobile to `1440px` desktop), `44px` touch targets. |
| **Database & ORM** | PostgreSQL + Prisma ORM | ACID transactions for gap-free `InvoiceCounter` serial numbers, strict integer columns for paise, relational integrity across `Seller`, `Customer`, `Product`, `Invoice`, `InvoiceItem`, `StockMovement`. |
| **Authentication** | `bcryptjs` + `jose` (HTTP-only JWT cookies) | Well-maintained standard cryptography; zero custom crypto; per-seller query scoping; rate-limited Phone+OTP and Email+Password sign-in. |
| **PDF Generation** | `pdfkit` + `qrcode` + embedded Noto Sans TTF | Full control over invoice layout, embedded `₹` glyph and Tamil/Telugu/Devanagari scripts, and exact-amount UPI QR codes. |
| **Validation** | `zod` | Strict runtime schema validation for GSTIN, UPI IDs, integer paise inputs, and API payloads. |
| **Testing** | Vitest + Playwright | Fast unit/integration tests for GST/money/scoping/concurrency and full browser E2E verification at `360px` and desktop viewports. |

---

## 3. System Architecture Diagram

```mermaid
flowchart TD
  Client["Mobile / Desktop Browser (360px - 1440px)"]
  SW["Service Worker (sw.js) + App Shell Cache"]
  OfflineQ["Offline Cart & Invoice Queue (localStorage / IndexedDB)"]
  API["Next.js App Router API Routes + Zod Validation"]
  Auth["Auth Middleware (jose JWT + Seller Scoping)"]
  Billing["Billing & Pure GST Engine (Integer Paise / BigInt)"]
  PDF["PDF Service (pdfkit + Noto Sans TTF + UPI QR + Signed Links)"]
  Stock["Stock Ledger Service (StockMovement)"]
  DB[("PostgreSQL 17 via Prisma ORM")]
  PriceSvc["Isolated Price Comparison Service (PriceProvider Interface)"]
  Provider["Licensed / Official Partner Price Feed"]
  Mandi["Public Mandi Price Suggestion Adapter (Non-Overwriting)"]

  Client --> SW
  Client --> OfflineQ
  SW --> API
  OfflineQ -->|"Sync on reconnect (offlineClientId)"| API
  API --> Auth
  Auth --> Billing
  Auth --> PDF
  Auth --> Stock
  Auth --> Mandi
  Billing --> DB
  PDF --> DB
  Stock --> DB
  Auth -.->|"Fault-isolated; never blocks billing"| PriceSvc
  PriceSvc --> Provider
  PriceSvc --> DB
```

---

## 4. Folder Structure

```text
agritrade-ledger-compare/
├── assets/
│   └── fonts/                  # Embedded Noto Sans, Tamil, Telugu, Devanagari, JetBrains Mono TTFs
├── docs/
│   ├── ARCHITECTURE.md         # System architecture, phases, PWA plan, risk register
│   └── DEPLOYMENT.md           # Managed host, managed PostgreSQL, staging, backups, monitoring
├── prisma/
│   ├── schema.prisma           # 10+ core models using integer paise and UTC timestamps
│   └── seed.ts                 # Demo seller, customers, 20 products, daily prices, stock, cached external prices
├── public/
│   ├── manifest.webmanifest    # Installable PWA manifest
│   ├── sw.js                   # Offline cache + network-first API fallback
│   └── icons/                  # App icons (192x192, 512x512)
├── scripts/
│   └── backup-db.ps1           # Daily PostgreSQL backup script
├── src/
│   ├── app/
│   │   ├── (auth)/login/       # Phone+OTP & Email+Password sign-in
│   │   ├── onboarding/         # Seller GSTIN, state, tax mode, UPI, language setup
│   │   ├── billing/            # Seller's Cart (mobile bottom sheet / desktop ledger)
│   │   ├── catalogue/          # Product catalogue & Today's Prices + Mandi suggestions
│   │   ├── customers/          # Customer directory, payments, outstanding balance
│   │   ├── invoices/           # Invoice history, cancel with reason, PDF preview, WhatsApp share
│   │   ├── stock/              # Stock movements, purchases, wastage, low-stock alerts
│   │   ├── reports/            # Sales totals, top 5 products, monthly GST summary + UTF-8 BOM CSV
│   │   ├── compare/            # Marketplace price comparison (Phase 4 isolated UI)
│   │   └── api/                # REST API routes scoped strictly to authenticated sellerId
│   ├── components/             # Design-system UI primitives, AppShell, LanguageSwitcher, Cart, Charts
│   ├── i18n/                   # en.json, ta.json, te.json, hi.json + typed translator hook
│   ├── lib/
│   │   ├── gst-config.ts       # Configurable GST rate slabs + CA verification notice
│   │   ├── gst-engine.ts       # Pure integer-paise BigInt GST calculation engine
│   │   ├── money.ts            # Indian digit grouping, paise parsing, amount-in-words
│   │   ├── units.ts            # kg/g/litre/piece/dozen/pack -> g/ml/piece conversion
│   │   ├── auth.ts             # Session JWT, password hashing, rate limiting, seller scoping
│   │   ├── signed-url.ts       # HMAC-SHA256 / JWT time-limited PDF download tokens
│   │   ├── pdf-invoice.ts      # pdfkit generator with Noto Sans TTF + UPI QR
│   │   └── offline-queue.ts    # Client offline invoice queue + sync manager
│   └── services/
│       ├── mandi-feed.ts       # Optional public mandi daily price suggestions
│       └── price-comparison/   # Isolated PriceProvider interface, unit normaliser, matcher, cache service
└── tests/
    ├── unit/                   # Money, units, GST engine, price-per-kg normalisation
    ├── integration/            # Auth isolation, concurrent invoice numbers, price immutability, stock & reports
    └── e2e/                    # Playwright end-to-end tests (login -> cart -> invoice -> PDF -> 360px)
```

---

## 5. Phased Delivery Plan & Finish Conditions

1. **Phase 1 — Foundation (Prompts 1–4):**
   - *Scope:* Architecture plan, Prisma PostgreSQL schema + seed, seller auth (Phone+OTP & Email+Password) & onboarding, product catalogue & Today's Prices with optional mandi suggestions.
   - *Finish Condition:* Schema migrates and seeds 20 products; cross-seller isolation test passes; invalid GSTIN rejected; 30 daily prices can be updated quickly at `360px` width without overwriting seller prices automatically.
2. **Phase 2 — Billing (Prompts 5–7):**
   - *Scope:* Pure TypeScript GST calculation engine, mobile-first Seller's Cart (bottom sheet on `<768px`, split ledger on tablet/desktop), and `pdfkit` invoice PDF service with embedded Noto Sans fonts, UPI QR, gap-free `InvoiceCounter`, and time-limited seller-scoped signed links.
   - *Finish Condition:* All GST unit tests match hand calculation to the paisa; `₹` and Indian scripts render in PDF; regenerating an old invoice produces identical figures after price edits; another seller gets `403` on the PDF link.
3. **Phase 3 — Business Tools (Prompts 8–10):**
   - *Scope:* Customer management + payments + outstanding balance, invoice history + cancel-with-reason + WhatsApp/Print sharing, `StockMovement` ledger + low-stock alerts + automatic sale/cancellation movements, and Reports dashboard with labelled charts and UTF-8 BOM CSV export.
   - *Finish Condition:* Hard delete of invoices is impossible; outstanding balance = invoiced minus paid; stock equals sum of movements across sale & cancellation; CSV opens in Excel with `₹` and regional names intact.
4. **Phase 4 — Reach & Quality (Prompt 12):**
   - *Scope:* Installable PWA + offline cart/invoice queue + sync reconciliation, complete `en`/`ta`/`te`/`hi` translations, comprehensive unit/API/E2E tests, security hardening, and deployment/backup documentation.
   - *Finish Condition:* Full sale works offline and syncs cleanly without invoice number collisions; all tests pass; Lighthouse accessibility >= 90 on main screens.
5. **Phase 5 — Marketplace Price Comparison (Prompt 11):**
   - *Scope:* Fault-isolated `PriceProvider` service, pack-size normalisation to per-kg/per-litre/per-piece, `ProductMatch` confidence threshold + seller confirmation, `ExternalPrice` caching with 24h stale badge, neutral marketplace chips, loose-vs-branded warning, and required non-affiliation disclaimer.
   - *Finish Condition:* Swapping providers requires changing only one class; 500 g / 1 kg / 5 kg per-kg calculations pass unit tests; billing remains 100% operational if comparison service fails.

---

## 6. Data Source Strategy

### Daily Seller Prices
- **Default:** Manual entry by the seller on the "Today's Prices" screen, with a one-tap **"Copy Yesterday's Prices"** helper and bulk save.
- **Optional Import:** Public wholesale mandi price feeds (modeled after AGMARKNET / e-NAM open data) are fetched via `src/services/mandi-feed.ts` and displayed strictly as a **side-by-side suggestion**. Sellers must explicitly tap "Apply" or confirm before any price is updated.

### Marketplace Price Comparison
- **Primary Strategy:** Official affiliate/partner APIs or licensed third-party price data providers implemented behind the single `PriceProvider` TypeScript interface.
- **Prohibition on Production Scraping:** No web scraping in production. Results are cached in `ExternalPrice` and refreshed via scheduled/rate-limited on-demand sync—never on every page load.

---

## 7. Progressive Web App (PWA) & Offline Plan
- **Installability:** `public/manifest.webmanifest` with `standalone` display, theme colour `#047857`, and app icons.
- **Caching (`public/sw.js`):** Pre-caches app shell, embedded web fonts, and offline landing assets; uses stale-while-revalidate / network-first with cache fallback for `/api/products`, `/api/prices/today`, and `/api/customers` so the catalogue remains usable offline.
- **Offline Invoice Creation & Collision-Free Numbering:**
  - **Chosen Strategy — Provisional Offline ID + Server-Assigned Final Number on Sync:**
    When offline, the client creates a queued invoice in `localStorage`/IndexedDB with a provisional reference (`OFFLINE-<deviceShortId>-<seq>`) and a unique UUID `offlineClientId`.
    Upon reconnection, `POST /api/invoices/sync` processes the queue inside a PostgreSQL transaction, deduplicates by `(sellerId, offlineClientId)`, and atomically draws the next gap-free sequential `InvoiceCounter` number (`AT/26-27/00043`).
  - **Why this over per-device reserved blocks:** Indian GST law requires consecutive, gap-free serial numbers per financial year. Pre-allocating device blocks leaves permanent gaps if a seller switches phones or clears browser storage. Server-assigned numbering on sync guarantees zero collisions and zero gaps, while still allowing instant offline billing with a printable provisional receipt.

---

## 8. Risk Register & Mitigations

| Category | Risk | Mitigation |
| :--- | :--- | :--- |
| **External Data** | Marketplace provider outage, rate limits, or stale prices | Fault-isolated service + `ExternalPrice` DB cache + explicit `"Updated X days ago"` warning badge after 24h + clear error state; billing never depends on comparison. |
| **External Data** | Comparing loose vegetables to branded multi-packs | Normalise all prices to base unit (`per kg`, `per litre`, `per piece`), warn explicitly when `isLoose` is compared to packaged listings, require `ProductMatch` confirmation below confidence threshold. |
| **Tax Rules** | GST slab changes or composition/unregistered misuse | Store rates in `src/lib/gst-config.ts` and per-product `gstRateBps`, snapshot rate/HSN onto `InvoiceItem` at sale time, and display CA verification reminder before production launch. |
| **Offline Sync** | Duplicate invoice submission or negative stock race | Idempotency via unique `(sellerId, offlineClientId)`; stock warnings never block sales; `StockMovement` ledger reconciles exact base units upon sync. |
| **Security** | Cross-tenant data leak or forged PDF links | Mandatory `session.sellerId` filter on every Prisma query, HMAC/JWT signed time-limited PDF links verified against logged-in `sellerId`, Zod validation, OTP rate limiting. |
