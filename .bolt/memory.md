# Project memory

## Product intent & audience

- Inventory/sales tracking app for fabric/textile shops ("thaan" = bolt of fabric)
- English UI with local domain terms ("thaan", "udhaar" = credit, "advance" = shop owes customer)
- Primary users: shop owners managing fabric inventory, sales, workers, expenses, and customer credit (khata); workers use the app on the shop floor
- Onboarding flow exists for initial setup
- Core workflows: POS selling (cash/udhaar/partial), khata (customer ledger), expenses (owner-only), stock adjustments, history, receipts, settings

## Brand personality & voice

- Practical, straightforward, utility-first; no marketing tone
- Owner-focused language ("Checked by Owner", owner-only cost/profit visibility)
- Floor-friendly: overselling flags for owner review instead of blocking workers

## Visual design & UX direction

- Screen-based navigation: onboarding, home/sell, khata, expenses (owner-only tab), workers, thaan detail, history, settings, receipt
- Action buttons above related history lists on detail screens; badges convey status
- Adjustment forms: numeric input + reason text; history entries show date and actor name
- Reusable components: `ConfirmDialog` (destructive confirms, e.g., thaan archive), `BusyButton` (double-submit protection on saves)
- Offline banner with retry on home screen
- Sell screen validation is fully derived from state — errors clear immediately as input becomes valid; button state always matches typed values
- Rupee fields (Sell, Khata, Expenses) show comma-grouped digits as typed; saved values stay clean numbers
- History sale cards wrap cloth names, receipt numbers, dates, customer names (no vertical letter stacking); expense summary cards have proper padding; worker rows spaced so delete button doesn't overlap; Add Customer popup scrolls on small screens
- Receipt screen: WhatsApp share (prefills customer number), Print (PDF generation, hook for future Bluetooth thermal printing), Gaz/Meters unit display, payment/udhaar lines
- Settings: shop branding (name/phone on receipts), default unit, default credit limit; workers see only unit setting
- PIN-protected gating for owner-only details (cost, profit); worker detail/history screen is owner-only; deactivated workers move to a "Removed" filter tab with restore (they sign in with their old PIN again)
- Worker PINs must be unique only among ACTIVE workers and the owner PIN — removed workers' PINs can be reused; owner can set/change any active worker's PIN from the key icon on the Workers screen
- Khata settlement: 'adjustment' ledger entries ADD to balance, so refunding a customer advance posts a positive adjustment capped at |balance| (Pay Full lands balance at exactly 0); tab order: Register, Thaans, Sell, Scan, Khata, Expenses, History, Workers

## Decisions, constraints & rationale

- Framework: Expo (React Native); local SQLite storage (`getDb` + versioned migrations, device ID setup included; device ID required for every save)
- Stock adjustments never edit past sales; logged separately
- Credit and partial sales post customer dues in the same transaction as stock changes (atomic — all or nothing)
- Full-udhaar sale valid with zero payment entered; partial payment accepts any amount > 0 up to total
- Expenses tab (owner-only): supplier purchases and shop expenses with broker name and commission tagging plus totals (Total spend / Total paid / Unpaid payables / Aarati commission); purchases have Paid in Full / Partial / Full Credit payment status persisted in SQLite (migration v7 adds payment_status + amount_paid), with Pay Full / Pay Remaining follow-up payments via atomic `recordExpensePayment`
- Every write is local-first with a sync flag, prepared for future cloud sync
- Validation: rejects zero/negative/over-total amounts; saves guarded against double submits
- Short human-friendly codes generated for new records (T-XXXXXX thaans, W-XXXXXX workers); existing records keep original IDs
- Consistent "Udhaar" (customer owes) vs "Advance" (shop owes) wording across khata list, customer detail, Take Payment popup, and sell screen hint
- No build script; `tsc` type check is the primary automated verification (passing across all screens)
- Supabase was requested but not implemented — data remains local-only
- Prior fixes retained: fresh-install race in `getDb`, device ID skip path, v4 migration error swallowing, type errors
- Web preview fixed: requires expo-sqlite ~57.0.4 (57.0.7) AND expo-local-authentication ~57.0.3 — SDK 58 versions of these packages crash the web bundle ("Cannot read properties of undefined (reading 'OS')"); `web.output: "single"` in app.json (static SSR cannot bundle expo-sqlite's wasm worker) and metro.config.js adds `wasm` to resolver.assetExts. Keep all Expo packages on SDK 57.

## Open questions & assumptions

- **Supabase/cloud sync decision pending** — local-only with sync flag; multi-device/staff sync needs clarification
- Recent UI fixes (validation, formatting, layout, labels) not yet verified on a real device/emulator — need hands-on Android testing; WhatsApp share and print flow also untested on device
- Bluetooth thermal printing is a future integration point (PDF print is the current hook)
- Assumed device ID is unique per install; unclear if it must survive reinstall
- PIN protection mechanism for owner-only details assumed sufficient; storage method of PIN not yet documented