# ডিসপেনসারি হিসাব (Dispensary Hisab)

Offline-first inventory and cash hisab for a one-man local medicine dispensary in Bangladesh.
Android first, laptop second, same codebase. Cash-first, single-piece tablet sale,
cut-strip/loose-piece stock, FEFO expiry, supplier part-payment due.

Full research and spec: `docs/PROJECT.md`

## Run

```bash
pnpm install
pnpm dev
```

## Test and build

```bash
pnpm test
pnpm typecheck
pnpm build
pnpm preview
```

## Current phase

- Phase 1: app shell, Bangla UI, domain math (money in paisa, loose-first/FEFO sale allocation, expiry, cash ledger, supplier due) with tests.
- Phase 2: Dexie/IndexedDB offline database, demo catalog (32 products, clearly marked Demo, deletable from Settings), Banglish-alias search, opening stock entry, stock list with sealed strip + loose piece.
- Phase 3: sale screen — Banglish search + recent medicines, piece/strip/box quantity buttons, cart, discount (taka/%), rounding, cash received + change, rare baki note, FEFO/loose-first stock update persisted offline (sales, sale items, stock movements, cash ledger), bill hold (restored after refresh), last-sale undo/edit, antibiotic warning + register. Expired stock is hard-blocked; short stock needs owner confirm and records a mismatch.

- Phase 4: purchase screen (কেনা) — SR-delivery quick-receive (pending entry, stock only after lines) + self-purchase, Banglish search + recent medicines/suppliers, strip/box/piece lines with bonus quantity and effective cost, expiry month required (past blocked, near-expiry warned), batch/memo optional, supplier optional unless due/advance, part-cash + due auto-calculated, transport expense, low-stock shopping list (tick to convert into a purchase line), supplier due list (oldest first) with later partial cash payment and history. Purchases, batches, stock movements, supplier ledger and cash ledger persist offline in one Dexie transaction.

Demo prices are examples only, not real MRP. Delete demo data from Settings before real shop use.


- Phase 5: stock/expiry/cash day-close — stock filters (all / low-stock / near-expiry 90d / expired / quarantine) with sealed+loose batch list, expired quarantine + destroyed record + unknown-expiry fix, near-expiry 30/60/90 value report, cash ledger view with quick expense buttons, owner cash in/out, opening cash, day-close with BDT note counting (or typed counted cash), difference reason, closing cash becomes next day opening, closed-day report history. Hash routing (`#/sale`, `#/stock`, …) so refresh/reopen/back-forward keep the same screen on static hosting and Android WebView.

- Phase 6: laptop polish + Android packaging — keyboard shortcuts (F1–F8 screens, Ctrl+1–8, Ctrl+K search focus, Ctrl+Enter বিক্রি শেষ, Esc home / leave field, Ctrl+P last receipt), wider laptop layout, printable 80mm sale receipt (optional, from last sale), PWA install for laptop (manifest + service-worker offline shell; shop data stays in IndexedDB), Capacitor Android setup (`capacitor.config.ts`, deps, scripts), and backup export/import in Settings (full JSON backup with restore preview + pre-restore snapshot, CSV export for stock/sales/purchases/supplier due). UI redesigned for the one-man counter: khata-paper surfaces, one pharmacy-green accent, big Bangla labels and touch targets, huge money figures, kata-strip perforation signature (unslop process, see PR).

Next: Phase 7 sync-ready and pilot hardening. Do not build Not-in-MVP features from `docs/PROJECT.md`.

## Laptop PWA install

```bash
pnpm build
pnpm preview   # or deploy dist/ to any static HTTPS host
```

Open the site in Chrome/Edge, then use the install icon in the address bar
(or Settings → অ্যাপ ইনস্টল করুন when the button appears). After the first
load the app shell opens offline; all shop data is local (IndexedDB).

## Android APK (Capacitor)

Needs a machine with Android Studio (includes the Android SDK + JDK).
No APK is committed to this repo.

```bash
pnpm install
pnpm build
pnpm android:add     # one time: generates the android/ project
pnpm android:open    # opens Android Studio: Run, or Build > Build APK(s)
```

After changing web code: `pnpm android:sync`, then rebuild in Android
Studio. For a release AAB/APK, create your own signing keystore in Android
Studio (Build > Generate Signed App Bundle / APK) and keep the keystore
file + passwords somewhere safe — never commit them (`.gitignore` already
excludes `*.keystore` / `*.jks` / `*.apk` / `*.aab`).

App id: `com.dispensaryhisab.app`. The Android app and the laptop PWA use
the same offline database design; move data between devices with the
Settings backup export/import.

## Keyboard shortcuts (laptop)

F1 home, F2 sale, F3 stock, F4 purchase, F5 cash, F6 suppliers,
F7 reports, F8 settings, Ctrl+1–8 same screens in sidebar order,
Ctrl+K focus search, Ctrl+Enter বিক্রি শেষ, Esc home (while typing, Esc
only leaves the field), Ctrl+P print last receipt on the sale screen.
