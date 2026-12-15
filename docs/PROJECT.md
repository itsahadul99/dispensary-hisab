# Final Project File — Bangladesh Local Dispensary Inventory System

**Date:** 15 December 2026  
**Owner:** Ahadul Islam  
**Purpose of this file:** Give this one file to a coding agent, for example Gemini, and start building the project. This file contains the full research, the local reality, every important case, the MVP scope, the data model, business rules, edge cases, build order, and acceptance tests.

**Language rule for the agent:** This file is written in simple English. The app UI will be mostly Bangla, with medicine names in English, because medicine strips have English names.

---

## 0. Instruction for the coding agent

Read this full file before writing code.

Build in this order:

1. Android-first responsive app shell
2. Medicine catalog and stock model
3. Sale screen with piece / strip / box sale
4. Purchase screen: SR delivery and self-purchase
5. Supplier due and cash drawer
6. Expiry, low-stock, and day-close
7. Laptop layout with keyboard support
8. Offline storage, backup, export, and sync-ready event ledger
9. Tests for every acceptance case in Section 20

Rules:

- Do not build features listed in "Not in MVP".
- Do not ask the user small questions. Use the decisions in this file.
- If a real blocker comes, build the local/offline part first and keep the blocked part behind a clear interface.
- After each phase, run the app, run tests, and report what works and what does not.
- Money must never be stored as floating point. Store money as integer paisa. Example: 12.50 taka = 1250 paisa.
- Stock must never be stored only as strips when pieces are sold. Store stock in the smallest sellable unit.
- Every stock change and cash change must create a ledger event. Do not only overwrite a total.

---

## 1. One-line product

> A phone-first, offline-first cash and stock assistant for a one-man local medicine dispensary in Bangladesh. It correctly tracks single-piece tablet sale, cut strips, expiry, supplier due, and daily cash in under 20 seconds per sale.

Main promise:

1. Cut-strip hisab will match.
2. Daily cash drawer hisab will match.
3. Near-expiry medicine will be known before it becomes loss.
4. Supplier due will be known without a paper khata.

---

## 2. Full research summary

### 2.1 Bangladesh dispensary reality

Research findings:

- Bangladesh has a very large number of retail medicine shops. Older DGDA-based research reported about 106,919 licensed retail medicine shops and a similar number of unlicensed shops. WHO reported about 202,500 pharmacies in 2022.
- In one facility study, in 76% of shops the owner and salesperson were the same person.
- In that study, only 9% of shops kept a stock register and only 10% kept a drug sales record.
- 65% of clients came without a prescription.
- About 49% of salespersons had no formal dispensing training. Many learned from other shopkeepers, relatives, or village doctors.
- Antibiotic sale without prescription is common in research. One study found 56.6% of antibiotics were bought without a prescription. A Dhaka observation found about 45% self-medication, 19.17% informal dispenser consultation, and only 36.24% with a registered physician prescription.
- DGDA has Model Pharmacy, Level 1, supervised by a Grade A graduate pharmacist, and Model Medicine Shop, Level 2, operated by at least a Grade C pharmacist/technician.
- Model pharmacy inspection cares about expiry management, antibiotic register, prescription reference, and expired medicine handling.
- Standard medicine retail margin is thin, often around 11–12% trade margin in local trade/software sources. A 5–10% customer discount can remove most profit.
- Bangladesh is mobile-first, but rural internet use is much lower than urban. BBS-based reporting put internet use around 75.7% urban and 43.6% rural. Cash is still dominant.
- Existing Bangladesh pharmacy software already exists. Public monthly prices found in research were roughly: All Samadhan about 300 taka/month, MediPharma24 500–1,000, MediStock 700 single branch, PharmaDesk 800–3,000, SharpMed 1,500. Many already claim POS, batch/expiry, piece sale, offline, bKash/Nagad, baki, and supplier due.
- Public Bangladesh medicine databases claim tens of thousands of brand/strength/form records. A shop does not need all of them daily, but a preloaded catalog is important for onboarding.

Conclusion from research:

- A normal POS with medicine names added will fail.
- Feature list alone will not win, because competitors already have long feature lists.
- The winning points are: cut-strip accuracy, very simple screen for low digital comfort, cash drawer matching, supplier due, expiry warning, and hands-on onboarding.

### 2.2 Local reality from Ahadul's area

These are locked decisions. They are more important than general research for the first MVP.

- Almost 99% of sales are cash.
- Supplier payment is also cash. Usually some money is paid now and some due remains.
- Medicine comes in two ways:
  - SR comes to the shop and delivers.
  - Shopkeeper goes himself and buys/brings medicine.
- Memo/invoice is sometimes given and sometimes not.
- Suppliers are familiar people. Purchases are often small, not huge cartons.
- In about 90% of shops, the owner himself is the "doctor"/dispenser and does everything himself.
- Some shops have a computer/laptop, not all.
- Decision: **Android first, laptop second, both must be in the first MVP.**
- Single-piece tablet sale is normal.
- The owner/staff may not be comfortable with digital devices.

### 2.3 What this means for design

- This is not staff-management software.
- This is one man's personal memory and hisab assistant.
- No multi-user permission in MVP.
- No bKash/Nagad/card/bank payment in MVP.
- No full customer baki khata in MVP. Only a small baki note for rare cases.
- Supplier due is core, because part payment is normal.
- Purchase entry must be light, because memo may not exist and quantity may be small.
- Sale entry must be under 20 seconds, because one man does everything and customers wait in front of him.
- Android touch UI is first priority. Laptop keyboard UI is second priority, but must ship in MVP.
- Offline-first is mandatory. Internet, load-shedding, or server down must not stop sale.

---

## 3. Target user

Primary user:

- Local dispensary owner in Bangladesh
- He sits in the shop himself
- He sees customers, suggests/gives medicine, sells, buys stock, pays suppliers, and counts cash
- He knows the shelf from memory
- He may type English slowly
- He understands Bangla and medicine brand names
- He uses cash almost always

The software must beat his memory in only four things:

1. Which medicine is finishing?
2. Which medicine will expire soon?
3. Which supplier has how much due?
4. How much cash should be in the drawer today?

If the software is slower than his memory and paper khata, he will stop using it.

---

## 4. MVP scope

### 4.1 Must have in MVP

#### Home

- Four big buttons: `বিক্রি`, `স্টক`, `কেনা`, `আজকের হিসাব`
- Alerts on home: near expiry, low stock, supplier due, pending purchase entry

#### Sale

- Search medicine by brand, generic, company, Banglish spelling
- Recent and frequent medicines
- Sell by piece, strip, box, bottle, vial, tube, packet where applicable
- Loose/cut-strip pieces sell first
- FEFO batch selection: first expiry, first out
- Cash only main flow
- Customer gave amount, change amount auto
- Discount in taka or percent, one tap
- Rounding adjustment recorded
- Bill hold and resume
- Last sale edit/undo with history
- Optional receipt print/share, default off
- Rare customer baki note: name + amount only
- Antibiotic sale register
- Prescription reference/photo optional

#### Stock

- Product catalog
- Pack conversion: box to strip to piece
- Sealed strip + loose piece display
- Batch, expiry month/year, batch MRP, batch cost
- Low-stock alert
- Near-expiry alert: 90, 60, 30 days
- Expired stock quarantine, expired sale blocked
- Stock adjustment with reason
- Opening stock entry
- CSV import/export for catalog and stock

#### Purchase

- Two modes: SR delivery, self-purchase
- Low-stock shopping list, tick when bought
- Supplier optional, invoice/memo optional, memo photo optional
- Batch number optional, expiry month required
- Quantity by box/strip/piece/bottle
- Bonus/free quantity
- Total bill, cash paid now, due remaining
- Later supplier cash payment
- Pending purchase entry reminder
- Purchase return / expiry return list

#### Cash and day-close

- Opening cash
- Cash sale total
- Supplier cash payment
- Shop expense
- Owner took cash / owner gave cash
- Expected drawer cash
- Note counting helper: 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1
- Cash difference with reason
- Daily profit estimate
- Discount total

#### Platform

- Android first
- Laptop second, same codebase
- Offline-first local database
- Cloud backup/sync-ready event ledger
- Export backup file and restore
- Simple app lock PIN optional

### 4.2 Not in MVP

Do not build these in version 1:

- bKash, Nagad, Rocket, card, bank payment
- Full customer baki khata and customer account system
- Multi-user, staff roles, staff permission, discount limit
- Online shop, home delivery, customer ordering app
- Multi-branch management
- Wholesale module
- Advanced accounting, VAT return, payroll, HR
- Doctor commission/referral tracking
- AI diagnosis
- AI medicine suggestion
- Voice search as core flow
- Strip photo recognition as core flow
- Barcode scanner as mandatory flow
- Loyalty points, SMS marketing

Barcode, voice, and photo can come later. They must never block the core sale flow.

---

## 5. Tech decision

Use one codebase for Android and laptop.

Recommended stack:

- React + TypeScript + Vite
- Tailwind CSS for fast responsive UI
- Capacitor for Android app
- PWA/web build for laptop
- Dexie / IndexedDB for local offline database in both Android WebView and laptop browser
- Zustand or simple React state for UI state
- Vitest for business-rule tests
- Supabase later for cloud backup/sync, behind a sync interface

Why Dexie/IndexedDB for MVP:

- Same local database approach works on Android and laptop.
- No separate native database code in version 1.
- Offline sale is simple.

Important:

- Business logic must be in pure TypeScript functions, not inside UI components.
- Sale allocation, FEFO, loose-piece math, cash math, and supplier due math must have unit tests.
- The app must work with no internet after first load/install.
- If Supabase keys are not available, do not block the project. Build local-first and export/import backup. Keep sync code isolated.

Suggested folder structure:

```text
src/
  app/
  components/
  features/
    home/
    sale/
    stock/
    purchase/
    cash/
    suppliers/
    reports/
    settings/
  domain/
    money.ts
    units.ts
    saleAllocation.ts
    fefo.ts
    cashLedger.ts
    supplierDue.ts
    expiry.ts
  db/
    database.ts
    repositories.ts
    seed.ts
  sync/
    events.ts
    exportImport.ts
  tests/
```

---

## 6. UI rules for low digital comfort

- Bangla menu labels, English medicine names.
- Big font. Big buttons. Minimum touch target 48px, main buttons bigger.
- One main action per screen.
- Search box must be ready when sale screen opens.
- Medicine search after 2–3 letters.
- Show strength and form in big text. Example: `Napa 500 mg Tablet`, not only `Napa`.
- Show stock in human form: `11 strip + 7 piece`.
- Show piece price and strip price together.
- Use color plus text for expiry. Do not use color only.
  - Green: safe
  - Yellow: `মেয়াদ কাছে`
  - Red: `মেয়াদ শেষ / শেষ হবে`
- No mandatory customer name or phone for cash sale.
- No mandatory print.
- No long form during rush sale.
- Every destructive action needs confirm and undo/history where possible.
- Error message in simple Bangla. Example: `স্টক নাই`, `মেয়াদ শেষ, বিক্রি হবে না`, `আরো টাকা লাগবে`.
- Laptop: keyboard search, Enter to select, arrow keys, F2 sale, F3 stock, F4 purchase, Esc back. Do not make laptop UI a separate app.

Main screens:

```text
[ বিক্রি ]      [ স্টক ]
[ কেনা ]       [ আজকের হিসাব ]
```

---

## 7. Product and unit model

### 7.1 Product identity

A product is not only a brand name. Product identity is:

```text
Brand + Generic + Strength + Dosage form + Company + Pack size
```

Example separate products:

- Napa 500 mg Tablet, Beximco
- Napa Extra Tablet, Beximco
- Napa Syrup, Beximco
- Napa Drops, Beximco
- Seclo 20 mg Capsule
- Seclo 40 mg Capsule

Never merge different strength or form into one product.

### 7.2 Product types and units

Support these base units:

- `piece` for tablet/capsule
- `bottle` for syrup/drops
- `vial` for injection vial
- `ampoule` for injection ampoule
- `tube` for cream/ointment
- `inhaler` for inhaler
- `packet` for surgical/wellness packet
- `sachet` for ORS/sachet items

Pack conversion examples:

```text
Tablet: 1 box = 10 strip, 1 strip = 10 piece, base unit = piece
Capsule: 1 box = 5 strip, 1 strip = 10 piece, base unit = piece
Syrup: 1 box = 12 bottle, base unit = bottle, no loose sale
Injection: 1 box = 5 vial, base unit = vial
Surgical glove: 1 box = 100 piece, base unit = piece
```

Product fields:

```text
id
brand_name
generic_name
strength
dosage_form
company
base_unit
pieces_per_strip
strips_per_box
default_mrp_per_strip_paisa
default_mrp_per_base_unit_paisa
low_stock_threshold_base_units
is_antibiotic
is_prescription_only
is_controlled
storage_type: normal | fridge
aliases: Banglish/local spelling list
barcode optional
is_active
created_at
updated_at
```

Rules:

- If `pieces_per_strip` is 1, loose-piece logic is disabled for that product.
- Syrup/bottle products cannot be sold loose by ml in MVP.
- A product can be edited, but old sale/purchase history must keep old name/price snapshot.
- Duplicate product merge tool is needed later; in MVP, warn when creating a product with same brand + strength + form + company.

### 7.3 Search and aliases

Search must match:

- Brand name: `napa`
- Generic: `paracetamol`
- Company: `beximco`
- Strength: `500`
- Banglish wrong spelling: `nepa`, `paracitamol`, `seclo`, `siklo`
- Local short name if added in aliases

Search ranking:

1. Exact brand start match
2. Recent sold medicine
3. Frequent sold medicine
4. In-stock medicine before out-of-stock
5. Generic match

Out-of-stock medicine still shows, but grey and marked `স্টক নাই`. Owner may still need to see price or add to shopping list.


---

## 8. Batch, expiry, and stock model

### 8.1 Batch

Every purchase creates or adds to a batch.

Batch fields:

```text
id
product_id
supplier_id nullable
batch_number nullable
expiry_year_month: YYYY-MM
mrp_per_strip_paisa nullable
mrp_per_base_unit_paisa
cost_per_base_unit_paisa
quantity_base_units
loose_quantity_base_units
status: active | expired | quarantined | returned | finished
purchase_id nullable
created_at
updated_at
```

Important definitions:

- `quantity_base_units` = total stock in smallest unit. Example: 117 pieces.
- `loose_quantity_base_units` = pieces already in cut/open strip. Example: 7 loose pieces.
- Sealed strip count is calculated, not typed by user.
- Expiry is month/year only. Treat expiry as end of that month.
- Batch MRP can differ from product default MRP. Old batch MRP 70, new batch MRP 80 is possible.
- Batch cost can differ by purchase. Profit must use sold batch cost.

Display example:

```text
Total: 117 piece
Loose: 7 piece
Sealed: 11 strip
Display: 11 strip + 7 piece
```

Formula when pieces_per_strip > 1:

```text
sealed_strips = floor((quantity_base_units - loose_quantity_base_units) / pieces_per_strip)
```

If loose quantity becomes equal or bigger than one strip because of returns, display loose as loose. Do not pretend loose pieces are a sealed strip.

### 8.2 FEFO

FEFO means First Expiry, First Out.

Sale batch order:

1. Expired batch: never sell
2. Earliest expiry month first
3. Inside same expiry, batch with loose pieces first
4. Then older purchase first

Physical shelf rule for onboarding: earliest expiry in front, cut strip in a labelled tray/box with medicine name, batch if known, and expiry month.

### 8.3 Expiry cases

- Expiry more than 90 days: normal
- 31–90 days: yellow warning in stock list
- 0–30 days: red warning, home alert, sell first, consider discount/return
- Expired: sale blocked, status becomes expired/quarantined, stock does not disappear
- Expired stock value report: quantity and cost value
- Expiry return list: supplier, product, batch, expiry, quantity, cost value
- If supplier is unknown, expiry return list still shows product and quantity, supplier shown as `জানা নাই`
- Destroyed expired stock: stock adjustment with reason `expired_destroyed`, history kept

### 8.4 Stock movement ledger

Every stock change creates a movement:

```text
id
product_id
batch_id nullable
movement_type:
  opening_stock
  purchase
  sale
  sale_return
  purchase_return
  damage
  lost
  count_adjustment
  expired_quarantine
  expired_destroyed
  sync_correction
quantity_change_base_units
loose_quantity_change
reference_type
reference_id
reason nullable
device_id
created_at
```

Rules:

- Stock quantity must be explainable from movements.
- Edit/delete of a sale or purchase must create reversal/correction movement. Do not silently erase history.
- If app crashes during sale save, sale and stock movement must either both save or both not save. Use a database transaction.

---

## 9. Sale flow and every sale case

### 9.1 Normal cash sale

Steps:

1. Tap `বিক্রি`
2. Search medicine or tap recent medicine
3. Tap quantity button: `1 piece`, `2 piece`, `3 piece`, `5 piece`, `1 strip`, or type quantity
4. Add more medicine if needed
5. See total
6. Enter customer gave amount, or tap exact amount
7. See change
8. Tap `Done`

Sale must save stock, cash ledger, and sale record together.

### 9.2 Single-piece sale from sealed strip

Opening:

```text
12 sealed strip, 0 loose, 120 piece total
```

Customer buys 3 piece:

```text
Open 1 strip
Sell 3 piece
Loose remains 7 piece
Display: 11 strip + 7 piece
Total: 117 piece
```

### 9.3 Sale from loose pieces

Opening:

```text
11 strip + 7 loose
```

Customer buys 5 piece:

```text
Sell from loose first
Display: 11 strip + 2 loose
No new strip opened
```

### 9.4 Sale bigger than loose quantity

Opening:

```text
11 strip + 2 loose, strip = 10 piece
```

Customer buys 5 piece:

```text
Use 2 loose
Open 1 strip = 10 piece
Sell total 5
Loose remains 7
Display: 10 strip + 7 loose
```

General formula:

```text
if sell_qty <= loose_qty:
  new_loose = loose_qty - sell_qty
else:
  need_from_sealed = sell_qty - loose_qty
  strips_to_open = ceil(need_from_sealed / pieces_per_strip)
  new_loose = loose_qty + strips_to_open * pieces_per_strip - sell_qty
new_total = old_total - sell_qty
```

### 9.5 Full strip sale

Customer buys 1 strip:

- Prefer sealed strip.
- Do not use loose pieces if sealed strip exists, unless owner manually chooses loose.
- If no sealed strip but loose pieces are enough, show warning: `সিল করা স্ট্রিপ নাই, খোলা পিস আছে`. Owner can confirm or cancel.
- Stock decreases by pieces_per_strip.

### 9.6 Box sale

Customer buys 1 box:

- Stock decreases by strips_per_box * pieces_per_strip.
- Prefer sealed stock.
- If sealed stock is not enough but total stock is enough, show warning before using loose pieces.

### 9.7 Sale across multiple batches

Example:

```text
Batch A: expiry Mar 2027, 4 loose + 2 strip = 24 piece
Batch B: expiry Dec 2027, 10 strip = 100 piece
Customer buys 30 piece
```

System allocation:

```text
Batch A: 24 piece first
Batch B: 6 piece next
```

Sale item must store batch-wise allocation. Price and cost come from each batch. If batch MRP differs, line total is sum of batch allocations.

### 9.8 Price, discount, and rounding

Price rules:

- Piece price = batch strip MRP / pieces_per_strip.
- Store MRP in paisa. Line total rounded to nearest paisa.
- Example: strip MRP 12 taka, 10 piece, piece price 1.20 taka, 3 piece = 3.60 taka.
- Example: strip MRP 25 taka, 15 piece, 1 piece = 166.67 paisa, line total for 1 piece = 167 paisa, display 1.67 taka.
- Discount can be taka amount or percent.
- Final total cannot be below 0.
- Rounding buttons: exact, round down to taka, round up to taka.
- Rounding difference must be recorded as `rounding_adjustment_paisa`.
- If customer pays less than total, Done is blocked unless owner chooses rare baki note.
- Change = customer gave - final total.

Cash example:

```text
Total: 3.60 taka
Customer gave: 10 taka
Change: 6.40 taka
```

If owner rounds total to 4 taka:

```text
Exact total: 3.60
Rounding adjustment: +0.40
Final total: 4.00
Change from 10: 6.00
```

### 9.9 Stock not enough

Cases:

- Total stock is 0, but physical medicine is in hand because purchase entry was missed.
- System stock is 2 piece, customer buys 5 piece, physical stock exists.

Rule: do not fully block the owner in rush time, except expired medicine.

Flow:

- Show warning: `সিস্টেমে স্টক কম আছে`
- Options: `তবুও বিক্রি`, `আগে স্টক ঠিক করি`, `বাতিল`
- If owner sells anyway, create sale with `stock_mismatch = true`, allow negative stock or unknown-batch allocation, and show pending fix alert on home.
- Later owner fixes by purchase entry or stock adjustment. History must show correction.

Expired medicine is different: hard block, no override in MVP.

### 9.10 Antibiotic and prescription-only sale

- Product flag `is_antibiotic` and `is_prescription_only`.
- Sale screen shows small warning: `প্রেসক্রিপশন লাগবে` / `অ্যান্টিবায়োটিক`.
- Optional fields: prescription reference, prescription photo, patient name.
- Do not make these fields mandatory in rush sale, but record if given.
- Antibiotic register report: date, medicine, strength, quantity, prescription reference if any, total taka.
- Software must not diagnose or suggest antibiotic.

### 9.11 Controlled medicine

- Product flag `is_controlled`.
- Show stronger warning.
- Require prescription reference or owner confirm with reason.
- Keep separate controlled sale register.
- Do not sell controlled medicine through quick recent button without warning screen.

### 9.12 Customer return

Cases:

- Customer returns sealed strip.
- Customer returns cut strip/loose pieces.
- Customer returns expired/damaged medicine.
- Customer wants cash back or exchange.

Rules:

- Find original sale if possible. If not found, owner can create manual return with reason.
- Sealed return goes back to same batch if batch known and not expired.
- Loose return increases loose quantity of same batch if known.
- Unknown batch return goes to `unknown batch` quarantine until owner assigns expiry month.
- Expired/damaged return does not go to sellable stock.
- Cash refund creates cash ledger negative event.
- Exchange creates return event plus new sale event. Do not hide difference.

### 9.13 Sale edit, undo, and double tap

- Done button disabled after first tap until save finishes.
- Each sale has UUID. Double submit must not create two sales.
- Last sale can be edited/undone from home/history.
- Edit creates reversal movement for old sale and new movement for corrected sale.
- Deleted sale stays in history as cancelled, not erased.
- If day is already closed, editing old sale shows warning and creates correction in current open day cash ledger.

### 9.14 Bill hold

- Owner can hold current bill and serve next customer.
- Held bill does not reduce stock or cash until Done.
- Held bills show on sale screen with total and item count.
- Held bill older than today shows warning.

### 9.15 Rare customer baki note

Because 99% sale is cash, full baki khata is not MVP.

Rare case flow:

- Customer pays part cash, rest baki.
- Owner taps `বাকি নোট`, writes name and due amount.
- Stock reduces fully.
- Cash ledger records only cash received.
- Baki note list shows name, amount, date.
- When customer pays later, cash ledger records payment and baki note closes/part-closes.
- No customer account, no phone mandatory, no reminder SMS in MVP.

---

## 10. Purchase flow and every purchase case

### 10.1 Purchase modes

Two modes only:

```text
SR দিয়ে গেল
নিজে কিনে আনলাম
```

No complex purchase order approval.

### 10.2 SR delivery

Flow:

1. Tap `কেনা`
2. Tap `SR দিয়ে গেল`
3. Select supplier from recent list or add new supplier name
4. Add medicine lines: search, quantity, total cost for line, expiry month
5. Enter total bill, cash paid now, due auto
6. Optional memo photo
7. Done

Rush case:

- SR is waiting and owner cannot enter all lines now.
- Quick receive: supplier, total bill, cash paid, due, memo photo.
- Status: `pending_entry`
- Stock does not increase until lines are entered.
- Home alert: `কেনা এন্ট্রি বাকি আছে`
- Day-close warning if pending purchase exists.

### 10.3 Self-purchase

Flow:

1. Tap `কেনা`
2. Tap `নিজে কিনে আনলাম`
3. Use shopping list tick or add medicine manually
4. Supplier/shop name optional
5. Add lines: medicine, quantity, total cost, expiry month
6. Enter cash paid and due if any
7. Transport cost optional as expense
8. Done

Cases:

- Bought from multiple shops in one trip: create separate purchase per shop if due exists. If fully cash and no due, owner may combine, but supplier-wise history will be weak. App should suggest separate entry per shop.
- No memo: memo fields stay empty. No error.
- Small quantity: strip-level purchase is normal. Do not force box quantity.
- Familiar supplier: recent supplier chips on top.

### 10.4 Purchase line

Each line:

```text
product
quantity_value
quantity_unit: box | strip | piece | bottle | vial | tube | packet
free_quantity_value
free_quantity_unit
line_total_cost_paisa
expiry_year_month
batch_number optional
mrp_per_strip_paisa optional
```

Conversion:

```text
paid_base_qty = convert(quantity_value, quantity_unit)
free_base_qty = convert(free_quantity_value, free_quantity_unit)
total_base_qty = paid_base_qty + free_base_qty
cost_per_base_unit = line_total_cost_paisa / total_base_qty
```

Bonus example:

```text
Buy 10 strip, free 1 strip, total cost 1000 taka
Total stock = 11 strip
Effective cost per strip = 1000 / 11 = 90.91 taka
```

Rules:

- Free quantity increases stock.
- Free quantity reduces effective cost per unit.
- If line total cost is 0 because fully free/sample, cost per unit is 0 and profit report must mark sample stock.
- If expiry month is past, block purchase into sellable stock. Owner can record as expired/quarantine only with reason.
- If expiry is within 30 days, show warning: `মেয়াদ খুব কাছে`.
- If MRP is not entered, use product default MRP and mark batch MRP as estimated.

### 10.5 Supplier due

Purchase payment fields:

```text
total_bill_paisa
cash_paid_now_paisa
due_paisa = total_bill_paisa - cash_paid_now_paisa
```

Rules:

- If due is more than 0, supplier must be selected.
- If cash paid is more than bill, extra is supplier advance. Due becomes negative advance balance.
- Later payment: supplier select, amount, date, note optional.
- Supplier balance = total purchase bill - total cash paid - purchase returns + adjustments.
- Supplier payment reduces expected drawer cash on payment date.
- Supplier due list sorted by oldest due first and highest amount.
- Due dispute case: show supplier history with date, bill, paid, due, memo photo if any, and who entered it.

### 10.6 Purchase return and expiry return

Cases:

- Wrong medicine delivered.
- Damaged strip/bottle.
- Near-expiry stock returned to supplier.
- Expired stock returned.
- Supplier gives cash back or reduces due.

Rules:

- Select product/batch and quantity.
- Stock decreases from that batch.
- If supplier reduces due, supplier balance decreases.
- If supplier gives cash, cash ledger increases.
- If supplier promises future adjustment, create pending return claim.
- Return quantity cannot exceed batch quantity unless owner confirms mismatch correction.

### 10.7 Shopping list

- Low-stock products auto-appear in shopping list.
- Owner can manually add medicine and target quantity.
- Shopping list works offline on Android.
- Tick item when bought.
- After returning to shop, ticked list converts to self-purchase entry.
- SR visit case: owner shows/reads shopping list to SR, then SR delivery entry uses same list.
- Estimated cost uses last purchase cost. Actual cost entered at purchase time.

---

## 11. Cash drawer and day-close

### 11.1 Cash ledger types

```text
opening_cash
cash_sale
customer_baki_payment
supplier_payment
shop_expense
owner_took_cash
owner_gave_cash
customer_refund
supplier_cash_return
cash_difference_adjustment
```

Every cash event:

```text
id
type
amount_paisa signed
reference_type
reference_id
note nullable
device_id
created_at
business_date
```

### 11.2 Expected cash formula

```text
Expected drawer cash =
  opening cash
  + cash sales
  + customer baki payments
  + supplier cash returns
  + owner gave cash
  - supplier payments
  - shop expenses
  - owner took cash
  - customer refunds
```

### 11.3 Day-close flow

1. App shows expected cash.
2. Owner counts notes using denomination helper or types counted cash.
3. Difference = counted cash - expected cash.
4. If difference is 0, close day.
5. If difference is not 0, owner selects reason: `ভুল এন্ট্রি`, `খরচ লেখা হয়নি`, `টাকা কম/বেশি`, `পরে ঠিক করব`.
6. Closing cash becomes next day opening cash.
7. Closed day report cannot be silently edited. Corrections create new events.

### 11.4 Expense cases

Quick expense buttons:

- চা/নাস্তা
- যাতায়াত
- মোবাইল রিচার্জ
- দোকান খরচ
- অন্যান্য

Expense needs amount only. Note optional. Expense reduces expected cash.

### 11.5 Owner cash in/out

- Owner takes money from drawer: `মালিক টাকা নিল`
- Owner puts money into drawer: `মালিক টাকা দিল`
- These are not sale or expense. They only explain drawer cash.


---

## 12. Opening stock and onboarding

Opening stock is the hardest part. If this fails, the shop will not use the app.

### 12.1 Opening stock flow

1. Add shop name, owner name, phone optional, opening cash.
2. Import or select medicine catalog.
3. Count shelf by shelf or company by company.
4. For each medicine, enter sealed strip/box/bottle and loose piece separately.
5. Enter expiry month. If expiry unknown, mark `মেয়াদ জানা নাই` and put in pending fix list. Do not invent expiry.
6. Enter supplier due opening balance per supplier.
7. Enter rare customer baki notes if any.
8. Review total stock value and expiry list.
9. Start sale.

### 12.2 Fast onboarding rule

Do not force counting every slow item on day one.

- Start with fast-moving 300–500 items if full count is too hard.
- Other items can be added at first sale/purchase.
- If sale item is not in stock list, owner can add product quickly in sale flow.
- Pending opening-stock list stays on home until cleared.

### 12.3 Catalog import

CSV columns:

```text
brand_name,generic_name,strength,dosage_form,company,base_unit,pieces_per_strip,strips_per_box,mrp_per_strip_taka,aliases,is_antibiotic,is_prescription_only
```

Rules:

- Import preview before save.
- Duplicate rows warned.
- Bad rows shown with row number and reason.
- Catalog MRP is suggestion only. Batch printed MRP is final.

### 12.4 Demo seed data

For development and demo, seed at least 30 common products with different units, for example tablet, capsule, syrup, drops, injection, cream, ORS, surgical item. Mark seed data clearly as demo. Real shop data must not mix with demo data. Provide `Demo data delete` in settings.

---

## 13. Reports owner actually needs

Home / today:

- Today cash sale
- Today profit estimate
- Expected drawer cash
- Supplier due total
- Near-expiry value
- Low-stock count

Reports:

- Daily sale and profit
- Monthly sale and profit
- Best-selling medicine by quantity and taka
- Slow medicine not sold in 60/90 days
- Near-expiry list 30/60/90 days
- Expired stock value
- Low-stock / shopping list
- Supplier due list and supplier history
- Cash ledger by date
- Discount total by date
- Antibiotic register
- Controlled medicine register
- Stock value at cost and at MRP
- Stock mismatch / pending fix list

Profit rule:

```text
Line profit = final line sale amount - sold batch cost
Daily profit estimate = sum line profit - shop expenses
```

Do not show fake exact profit if batch cost is missing. Show `আনুমানিক লাভ` and mark missing cost items.

---

## 14. Offline, Android + laptop, sync, backup

### 14.1 Device decision

- Android first.
- Laptop second.
- Both in first MVP.
- Same codebase, responsive UI.
- Android: touch-first, big buttons.
- Laptop: keyboard-first, wider table/list, print support.

### 14.2 Offline rule

- Sale, purchase, stock, cash, supplier due must work offline.
- App must open offline.
- Search must work offline from local catalog.
- No login server check before sale.
- Sync status shown simply: `সব সেভ আছে`, `ইন্টারনেট পেলে সেভ হবে`, `সেভ হয়নি, আবার চেষ্টা করুন`.

### 14.3 Sync model

Use append-only events for stock and cash.

Each event:

```text
event_id UUID
shop_id
device_id
event_type
payload
created_at
lamport_clock or local sequence
sync_status: pending | synced | failed
```

Sync rules:

- Sale, purchase, cash, supplier payment events are append-only.
- Edit creates reversal/correction event.
- Product master edit uses last-write-wins with updated_at and device_id.
- If Android and laptop both sell same medicine offline, both sales sync. Stock may become negative. App shows stock mismatch alert, does not delete a sale.
- Duplicate event_id must be ignored on sync retry.
- Sync failure must not block sale.

### 14.4 Backup and restore

- Export full backup JSON file.
- Export stock, sale, purchase, supplier due as CSV.
- Restore backup with preview: shop name, date, product count, sale count.
- Restore must warn before replacing current data.
- Auto local backup snapshot before restore and before app update migration.
- If phone is lost, owner can restore on new Android or laptop from backup/cloud.

### 14.5 App update and migration

- Database migration must keep old data.
- Before migration, create backup snapshot.
- If migration fails, app must show simple error and keep old database untouched.
- Never delete shop data during update.

---

## 15. Security and privacy

- Optional 4-digit app lock PIN.
- Profit and supplier due can be hidden behind PIN if owner turns it on.
- No staff role in MVP.
- Shop data belongs to shop owner.
- Export data anytime.
- Do not sell or share shop sales data.
- Prescription photo and patient name are sensitive. Store locally first, sync only if owner enables cloud backup.
- Backup file warning: anyone with backup file can see shop hisab.

---

## 16. Validation rules

Block save when:

- Product name empty
- Quantity zero or negative in sale/purchase
- Expiry month invalid format
- Expired medicine sale
- Supplier due exists but supplier not selected
- Final sale total negative
- Customer gave amount less than total and no baki note
- Purchase line cost negative
- Cash expense amount zero or negative

Warn but allow owner confirm when:

- Stock not enough
- Expiry within 30 days at purchase
- MRP missing or estimated
- Batch number missing
- Supplier missing and due is zero
- Memo missing
- Discount more than 20%
- Sale price below batch cost
- Duplicate product creation
- Stock adjustment quantity large

Never warn with long English text. Use short Bangla.

---

## 17. Empty, error, and recovery cases

- No product found: show `ওষুধ পাওয়া যায়নি`, button `নতুন ওষুধ যোগ করুন`, button `কেনার লিস্টে রাখুন`.
- No stock: show price, last purchase date if known, button `কেনার লিস্টে রাখুন`.
- No internet: show offline badge, continue work.
- Sync failed: keep pending events, retry button, sale continues.
- App closed during bill: held bill restored on reopen.
- App closed during save: transaction prevents half sale.
- Wrong date/time on phone: business date uses device date but warns if date jumps backward.
- Storage full: show warning, export backup suggestion, do not crash silently.
- Corrupt backup restore file: reject with simple error, current data unchanged.
- Duplicate tap: disable button and use UUID idempotency.
- Laptop browser refresh during sale: held bill restored from local database.

---

## 18. Build phases

### Phase 1: App shell and domain math

- React TypeScript Vite project
- Responsive layout Android + laptop
- Bangla UI labels
- Money, unit conversion, FEFO, loose-piece allocation functions
- Unit tests for sale allocation

Done when: domain tests pass for piece, strip, box, multi-batch, loose-first sale.

### Phase 2: Local database and catalog

- Dexie database schema
- Product, batch, stock movement, sale, purchase, supplier, cash ledger tables
- Seed demo catalog
- Product search with aliases
- Opening stock entry

Done when: app works offline, refresh/reopen keeps data.

### Phase 3: Sale screen

- Search, recent medicine, quantity buttons
- Cart, discount, rounding, cash received, change
- FEFO allocation, loose-piece update
- Bill hold, last sale undo/edit
- Antibiotic warning/register

Done when: normal sale can be completed in under 20 seconds in demo.

### Phase 4: Purchase and supplier due

- SR delivery mode
- Self-purchase mode
- Shopping list
- Bonus quantity
- Supplier due and later payment
- Pending purchase entry

Done when: part-paid purchase correctly updates stock, due, and drawer cash.

### Phase 5: Stock, expiry, cash day-close

- Stock list, sealed + loose display
- Near-expiry and expired quarantine
- Low-stock list
- Cash ledger, expense, owner in/out
- Day-close with note counting

Done when: expected cash formula matches test cases.

### Phase 6: Laptop polish and Android packaging

- Laptop keyboard shortcuts and wide layout
- Capacitor Android build
- PWA install for laptop
- Print receipt optional
- Backup export/import CSV/JSON

Done when: same demo data flow works on Android viewport and laptop viewport.

### Phase 7: Sync-ready and pilot hardening

- Event ledger with device_id and sync status
- Supabase sync if keys provided, otherwise export/import only
- Error states, empty states, recovery
- Pilot checklist and demo data delete

Done when: offline sale on Android and laptop can be exported/restored without data loss, and sync does not duplicate events.

---

## 19. Pilot plan

Before selling to many shops, pilot in one real shop for 14 days.

Pilot steps:

1. Count opening stock with owner.
2. Add supplier opening due.
3. Train owner on sale, purchase, day-close only.
4. Run app and paper khata in parallel for 14 days.
5. Every day check cash, loose piece count for top medicines, supplier due.
6. Fix only problems that block daily use.
7. After 14 days, ask owner if he wants to keep it and pay.

Pilot success:

- Normal sale entry under 20 seconds
- Owner can do sale, purchase, day-close without help after 2 days
- Stock mismatch under 2% for counted top items
- Cash difference explainable
- Supplier due matches owner memory/paper
- Owner says he wants to keep the app

Field research still needed:

- Interview 10–15 shop owners.
- Shadow 3 shops for full day.
- Count sale time, piece-sale percent, rush hour, supplier visit pattern.
- Collect sample supplier invoice/memo, baki note, order list with permission.
- Test monthly price willingness. Competitor public prices were about 300–1,500 taka/month, so price must be proven by value.

---

## 20. Acceptance tests

The coding agent must write tests or manual test proof for these cases.

### Sale and stock

1. 12 strip, 0 loose, sell 3 piece → 11 strip + 7 loose, total 117 piece.
2. 11 strip + 7 loose, sell 5 piece → 11 strip + 2 loose.
3. 11 strip + 2 loose, sell 5 piece → 10 strip + 7 loose.
4. Sell 1 sealed strip when loose exists → sealed strip decreases, loose unchanged.
5. Sell 1 box → stock decreases by strips_per_box * pieces_per_strip.
6. Multi-batch FEFO sale uses earliest expiry first.
7. Expired batch cannot be sold.
8. Near-expiry batch sells before later expiry batch.
9. Stock not enough sale with owner confirm creates mismatch alert.
10. Double tap Done creates one sale only.

### Price and cash

11. Strip MRP 12 taka, 10 piece, sell 3 piece → total 3.60 taka.
12. Customer gives 10 taka for 3.60 total → change 6.40 taka.
13. Rounding total 3.60 to 4.00 records +0.40 rounding adjustment.
14. Discount cannot make total below 0.
15. Customer pays less than total without baki note → save blocked.
16. Rare baki note: stock decreases, cash ledger records only cash received.

### Purchase and supplier

17. SR purchase bill 20,000, paid 12,000 → due 8,000, drawer cash decreases 12,000.
18. Later supplier payment 5,000 → due 3,000, drawer cash decreases 5,000.
19. Due more than 0 but supplier not selected → save blocked.
20. No memo purchase saves successfully.
21. Batch number empty but expiry month present → saves successfully.
22. Expiry month missing → save blocked or pending fix, never invent expiry.
23. Bonus: buy 10 strip, free 1 strip, cost 1000 taka → stock 11 strip, effective cost 90.91 taka/strip.
24. Self-purchase with transport expense → stock increases, expense reduces drawer cash.
25. Pending SR quick receive does not increase stock until lines entered.

### Return and adjustment

26. Customer sealed return goes back to same batch.
27. Customer loose return increases loose quantity.
28. Expired customer return does not go to sellable stock.
29. Supplier expiry return reduces stock and reduces due or increases cash.
30. Damage adjustment reduces stock with reason and history.

### Day-close and reports

31. Opening 2,000 + sale 14,350 - supplier 6,000 - expense 300 - owner took 5,000 = expected 5,050.
32. Counted cash difference creates reason record.
33. Closed day correction creates new event, old report history remains.
34. Antibiotic sale appears in antibiotic register.
35. Near-expiry report shows 30/60/90 day lists with value.

### Offline and devices

36. Sale works offline and remains after app reopen.
37. Held bill restored after refresh/reopen.
38. Backup export and restore keeps product, stock, sale, purchase, supplier due, cash.
39. Same event synced twice does not duplicate sale/stock/cash.
40. Android viewport and laptop viewport both complete sale, purchase, day-close.

---

## 21. Risks and how to handle them

Risk: Opening stock entry is too much work.  
Handle: catalog preload, fast-moving items first, shelf-wise count, add missing item at sale time.

Risk: Owner skips entry during rush.  
Handle: sale under 20 seconds, recent medicine, quantity buttons, no customer name, no print mandatory, bill hold.

Risk: Owner fears data will be seen by others or tax problem.  
Handle: local-first, export anytime, clear privacy, PIN lock, no data selling.

Risk: Competitors already exist.  
Handle: focus on one-man cash shop, cut-strip accuracy, simple Bangla screen, onboarding service, local support.

Risk: Catalog duplicate and wrong strength.  
Handle: product identity with strength/form/company, big strength text, duplicate warning.

Risk: Supplier due dispute because memo missing.  
Handle: supplier history record with date, bill, paid, due, memo photo optional.

Risk: Android and laptop sync conflict.  
Handle: append-only ledger events, UUID, duplicate event ignore, negative stock warning instead of deleting sale.

---

## 22. Final decision summary

Locked decisions:

- Target: Bangladesh local one-man dispensary
- Android first, laptop second, both in MVP
- Offline-first
- Cash-first, almost 99% cash
- No bKash/Nagad/card in MVP
- Supplier due with part cash payment is core
- SR delivery + self-purchase both supported
- Memo optional, batch optional, expiry month required
- Single-piece sale with sealed strip + loose piece tracking
- FEFO batch sale, expired sale blocked
- No multi-user/staff permission in MVP
- No AI diagnosis or medicine suggestion
- Sale under 20 seconds
- Daily cash drawer matching is main owner value

Build the smallest version that proves these four things in one real shop:

1. Cut-strip hisab matches.
2. Cash drawer hisab matches.
3. Supplier due matches.
4. Expiry warning comes before loss.

---

## 23. Sources used in research

- Retail private drug shops in Bangladesh: https://pmc.ncbi.nlm.nih.gov/articles/PMC5506600/
- Model pharmacies in Bangladesh: https://dujps.com/index.php/archive-dujps/category/28-volume-20-no-1?download=403:evaluation-of-current-status-of-newly-established-model-pharmacies-in-bangladesh
- Good Pharmacy Practice training in Bangladesh: https://pmc.ncbi.nlm.nih.gov/articles/PMC10370418/
- Antibiotic purchasing practices in Bangladesh: https://pubmed.ncbi.nlm.nih.gov/39318500/
- Antibiotic dispensing in Dhaka pharmacies: https://pmc.ncbi.nlm.nih.gov/articles/PMC12744235/
- WHO antimicrobial use in Bangladesh: https://www.who.int/news-room/articles-detail/utilizing-data-on-antimicrobial-use-in-bangladesh
- DGDA online pharmacy criteria: https://objectstorage.ap-dcc-gazipur-1.oraclecloud15.com/n/axvjbnqprylg/b/V2Ministry/o/office-dgda/2024/12/218cb88b2d104a5db9207bff70f04b17.pdf
- Pharmacy POS and DGDA rules discussion: https://bengaltechbd.com/blog/pharmacy-pos-software-prevent-medicine-expiry
- PharmaDesk: https://pharmadesk.jonakisoft.com/
- SharpMed: https://sharpcodeit.com/sharpmed.php?cur=bdt
- All Samadhan pharmacy pricing: https://allsamadhan.com/en/pharmacy-management-subscription
- MediStock: https://itagencybd.com/medistock.html
- MediPharma24 pricing: https://medipharma24.com/en/pricing/
- Pharmacy profit margin in Bangladesh: https://www.pharmlybd.com/en/blog/pharmacy-profit-margin-calculation/
- Bangladesh medicine directory: https://www.oshudalo.com/medicines/?view=brands&letter=n&pg=2
- Oushodh medicine API: https://oushodh.dev/
- Loose tablets and expiry control: https://hospify.pro/blog/pharmacy-loose-tablets-expiry-control/
- Bangladesh digital economy context: https://bdpolicylab.com/publications/digital_flagship

Note: Competitor price/feature and market numbers can change. Local decisions from Ahadul's area in Section 2.2 are the product truth for MVP. Field interview and pilot must verify price, sale time, SKU count, and daily workflow.
