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

- Phase 7: sync-ready + pilot hardening — append-only event ledger (every sale/purchase/cash/stock/supplier/settings mutation records an event with unique id, device_id, timestamp, sync status pending/synced; pre-Phase-7 data backfilled once with deterministic ids), idempotent merge import between devices, global error boundary + database-open recovery screen (Bangla, data-safe message, reload, backup export), first-run setup checklist on Home/Settings, tickable 14-day pilot checklist in Settings, storage-quota warning, shop/device name + pending-event count + last-backup time in Settings. Supabase sync adapter is present but OFF unless keys are provided (below).

MVP phases 1-7 are complete. Next is the 14-day pilot in one real shop (below), then fix only what blocks daily use. Do not build Not-in-MVP features from `docs/PROJECT.md`.

- Phase 9: production hardening — persistent-storage request, backup nudges (Home, day-close, Settings) with WhatsApp/Drive share-sheet backup (Android share + Web Share), bundled Bangla font, Android back button (Home first, never drops an open bill), wrong-clock warning, optional 4-digit PIN lock (per device, auto-lock, hide profit/supplier due, shop-name recovery), customer returns (sealed/loose/damaged/expired, cash refund, blocks undo after return), controlled-medicine flag + separate register, antibiotic/controlled/returns reports, catalog CSV import with preview, code-split screens, service worker that precaches every chunk and asks before updating, CI. Also fixed: supplier returns were missing from merge import.

## Moving data between phone and laptop (merge import)

Settings → পুরো ব্যাকআপ ডাউনলোড (JSON) on one device, then Settings →
অন্য ডিভাইসের ডাটা মার্জ করুন on the other. Merge never deletes local data
and importing the same file twice adds nothing the second time — rows and
events are deduplicated by id, and the result summary is shown in Bangla
(নতুন / আপডেট / আগেই ছিল বাদ).

Conflict rules (deterministic, same result on both devices):

- Append-only records (sales, purchases, cash ledger, supplier ledger,
  stock movements, day closes, antibiotic register, events): union by id.
  Same id with different content keeps the local row and is reported.
- Mutable records (products, batches, suppliers, shopping list, held
  bills): last-writer-wins by `updatedAt`; exact ties break by JSON text
  comparison.
- This install's device id and local backup markers are never overwritten
  by an import; shop/device name and checklists merge by `updatedAt`.

Practical note: batch quantity is a snapshot, so if the same batch is sold
from on both devices before merging, the newer snapshot wins. For the
pilot, sell from one main device and merge to the other for backup/viewing.
True concurrent multi-device selling needs the Supabase sync below with
event replay.

Restore (ব্যাকআপ থেকে রিস্টোর) is different: it replaces all data with the
backup, after keeping a pre-restore snapshot inside the app. Use merge for
device-to-device, restore only for recovery/new device setup.

## Supabase sync (optional, off by default)

No keys are bundled and online sync makes no network calls until the owner
provides their own Supabase project. To enable, the owner/developer must:

1. Create a Supabase project and a `sync_events` table:

   ```sql
   create table public.sync_events (
     id text primary key,
     device_id text not null,
     type text not null,
     entity_type text not null,
     entity_id text,
     payload jsonb not null default '{}'::jsonb,
     created_at timestamptz not null
   );
   alter table public.sync_events enable row level security;
   -- Add policies for YOUR shop's authenticated users only.
   -- Do not open this table to anonymous reads: payloads contain hisab.
   ```

2. Decide the auth model (one shop account per shop is recommended) and
   write RLS policies so a shop can only read/write its own events.
3. Build with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` set (see
   `.env.example`). Never use or commit the service-role key.

The adapter (`src/sync/supabaseSync.ts`) pushes pending events with
ignore-duplicates on the event id, so re-pushing never duplicates. Pull/
replay and auth UI are intentionally not built until the owner provides
the project and auth decision.

## 14-day pilot

Settings → ১৪ দিনের পাইলট চেকলিস্ট is the tickable in-app version. In short:
count opening stock with the owner, add supplier opening due, train only
sale/purchase/day-close, run app + paper khata in parallel for 14 days,
check cash/loose pieces/supplier due daily, fix only daily-use blockers,
then ask the owner if he wants to keep it and pay. Success: sale under 20
seconds, owner independent after 2 days, stock mismatch under 2% on counted
top items, explainable cash difference, supplier due matches paper/memory.
Delete demo data (Settings → Demo ডাটা মুছুন) before real shop use.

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
