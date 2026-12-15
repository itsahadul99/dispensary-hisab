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

Demo prices are examples only, not real MRP. Delete demo data from Settings before real shop use.

Next: Phase 3 sale screen. Do not build Not-in-MVP features from `docs/PROJECT.md`.
