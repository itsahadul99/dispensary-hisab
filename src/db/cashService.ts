import {
  countNotesToPaisa,
  nextBusinessDate,
  planDayClose,
  planManualCashEntry,
  summarizeCashLedger,
  type CashDifferenceReason,
  type CashSummary,
  type ManualCashEntryKind,
  type NoteCounts,
} from "../domain/cashLedger";
import type { CashLedgerEvent } from "../domain/types";
import {
  db,
  getDeviceId,
  newId,
  type DayCloseRecord,
  type DispensaryDb,
} from "./database";
import { recordEvent } from "./eventService";
import { businessDateOf } from "./saleService";

export interface CashDayView {
  businessDate: string;
  events: CashLedgerEvent[];
  summary: CashSummary;
  hasOpeningCash: boolean;
  dayClose: DayCloseRecord | null;
  recentDayCloses: DayCloseRecord[];
}

export async function getCashDayView(
  database: DispensaryDb = db,
  asOfDate: Date = new Date(),
): Promise<CashDayView> {
  const businessDate = businessDateOf(asOfDate);
  const [events, closes] = await Promise.all([
    database.cashLedger.where("businessDate").equals(businessDate).toArray(),
    database.dayCloses.orderBy("businessDate").reverse().limit(7).toArray(),
  ]);
  events.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return {
    businessDate,
    events,
    summary: summarizeCashLedger(events),
    hasOpeningCash: events.some((e) => e.type === "opening_cash"),
    dayClose: closes.find((c) => c.businessDate === businessDate) ?? null,
    recentDayCloses: closes,
  };
}

export interface ManualCashEntryInput {
  kind: ManualCashEntryKind;
  amountPaisa: number;
  note?: string | null;
  /** Client id: double-tap save creates one entry. */
  entryId?: string;
  asOfDate?: Date;
}

export async function addManualCashEntry(
  input: ManualCashEntryInput,
  database: DispensaryDb = db,
): Promise<CashLedgerEvent> {
  const plan = planManualCashEntry(input.kind, input.amountPaisa, input.note);
  const now = input.asOfDate ?? new Date();
  const businessDate = businessDateOf(now);
  const deviceId = await getDeviceId(database);
  return database.transaction("rw", database.cashLedger, database.events, async () => {
    if (input.entryId) {
      const existing = await database.cashLedger.get(input.entryId);
      if (existing) return existing;
    }
    if (plan.type === "opening_cash") {
      const todays = await database.cashLedger
        .where("businessDate")
        .equals(businessDate)
        .toArray();
      if (todays.some((e) => e.type === "opening_cash")) {
        throw new Error("আজকের শুরুর ক্যাশ আগেই দেওয়া আছে");
      }
    }
    const event: CashLedgerEvent = {
      id: input.entryId ?? newId("cash"),
      type: plan.type,
      amountPaisa: plan.amountPaisa,
      referenceType: "manual_cash",
      referenceId: null,
      note: plan.note,
      deviceId,
      createdAt: now.toISOString(),
      businessDate,
    };
    await database.cashLedger.add(event);
    await recordEvent(database, {
      deviceId,
      type: "cash_entry_added",
      entityType: "cashLedger",
      entityId: event.id,
      payload: { kind: event.type, amountPaisa: event.amountPaisa, businessDate },
    });
    return event;
  });
}

/**
 * Correct today's opening cash to a new amount. The original entry stays;
 * a signed adjustment for the difference keeps the ledger auditable.
 * With no opening entry yet this simply records it.
 */
export async function correctOpeningCash(
  newAmountPaisa: number,
  database: DispensaryDb = db,
  asOfDate: Date = new Date(),
): Promise<{ previousPaisa: number; adjustmentPaisa: number }> {
  if (!Number.isInteger(newAmountPaisa) || newAmountPaisa < 0)
    throw new Error("শুরুর ক্যাশ সঠিক নয়");
  const businessDate = businessDateOf(asOfDate);
  const deviceId = await getDeviceId(database);
  return database.transaction(
    "rw",
    database.cashLedger,
    database.events,
    async () => {
      const todays = await database.cashLedger
        .where("businessDate")
        .equals(businessDate)
        .toArray();
      const previousPaisa = todays
        .filter(
          (e) =>
            e.type === "opening_cash" ||
            (e.type === "cash_difference_adjustment" &&
              e.note === "শুরুর ক্যাশ সংশোধন"),
        )
        .reduce((s, e) => s + e.amountPaisa, 0);
      const hasOpening = todays.some((e) => e.type === "opening_cash");
      const adjustmentPaisa = newAmountPaisa - previousPaisa;
      if (hasOpening && adjustmentPaisa === 0)
        return { previousPaisa, adjustmentPaisa: 0 };
      await database.cashLedger.add({
        id: newId("cash"),
        type: hasOpening ? "cash_difference_adjustment" : "opening_cash",
        amountPaisa: hasOpening ? adjustmentPaisa : newAmountPaisa,
        referenceType: "manual_cash",
        referenceId: null,
        note: hasOpening ? "শুরুর ক্যাশ সংশোধন" : "শুরুর ক্যাশ",
        deviceId,
        createdAt: asOfDate.toISOString(),
        businessDate,
      });
      await recordEvent(database, {
        deviceId,
        type: "cash_entry_added",
        entityType: "cashLedger",
        entityId: businessDate,
        payload: { kind: "opening_cash_correction", previousPaisa, newAmountPaisa },
      });
      return { previousPaisa, adjustmentPaisa };
    },
  );
}

export interface CloseDayInput {
  /** Counted cash in paisa; or pass noteCounts and it is derived. */
  countedPaisa?: number;
  noteCounts?: NoteCounts;
  reason?: CashDifferenceReason | null;
  /** Client id: double-tap close creates one day-close. */
  closeId?: string;
  asOfDate?: Date;
}

/**
 * Closes the business day (Section 11.3). The closed report is immutable:
 * closing an already-closed date returns the existing record unchanged, and
 * later corrections are new ledger events. A non-zero difference records a
 * signed cash_difference_adjustment so expected cash matches the drawer, and
 * counted cash becomes next day opening cash.
 */
export async function closeDay(
  input: CloseDayInput,
  database: DispensaryDb = db,
): Promise<DayCloseRecord> {
  const countedPaisa = input.noteCounts
    ? countNotesToPaisa(input.noteCounts)
    : (input.countedPaisa ?? 0);
  const now = input.asOfDate ?? new Date();
  const businessDate = businessDateOf(now);
  const deviceId = await getDeviceId(database);
  return database.transaction(
    "rw",
    database.cashLedger,
    database.dayCloses,
    database.events,
    async () => {
      if (input.closeId) {
        const byId = await database.dayCloses.get(input.closeId);
        if (byId) return byId;
      }
      const existing = await database.dayCloses
        .where("businessDate")
        .equals(businessDate)
        .first();
      if (existing) return existing;

      const events = await database.cashLedger
        .where("businessDate")
        .equals(businessDate)
        .toArray();
      const summary = summarizeCashLedger(events);
      const plan = planDayClose(summary, countedPaisa, input.reason);

      const record: DayCloseRecord = {
        id: input.closeId ?? newId("dayclose"),
        businessDate,
        expectedPaisa: plan.expectedPaisa,
        countedPaisa: plan.countedPaisa,
        differencePaisa: plan.differencePaisa,
        reason: plan.reason,
        noteCountsJson: input.noteCounts
          ? JSON.stringify(input.noteCounts)
          : null,
        summaryJson: JSON.stringify(summary),
        nextOpeningPaisa: plan.nextOpeningPaisa,
        status: "closed",
        deviceId,
        createdAt: now.toISOString(),
      };
      await database.dayCloses.add(record);

      if (plan.adjustmentPaisa !== 0) {
        await database.cashLedger.add({
          id: newId("cash"),
          type: "cash_difference_adjustment",
          amountPaisa: plan.adjustmentPaisa,
          referenceType: "day_close",
          referenceId: record.id,
          note: plan.reason,
          deviceId,
          createdAt: now.toISOString(),
          businessDate,
        });
      }
      // Closing cash becomes next day opening cash.
      await database.cashLedger.add({
        id: newId("cash"),
        type: "opening_cash",
        amountPaisa: plan.nextOpeningPaisa,
        referenceType: "day_close",
        referenceId: record.id,
        note: "আগের দিনের শেষ ক্যাশ",
        deviceId,
        createdAt: now.toISOString(),
        businessDate: nextBusinessDate(businessDate),
      });
      await recordEvent(database, {
        deviceId,
        type: "day_closed",
        entityType: "dayClose",
        entityId: record.id,
        payload: {
          businessDate,
          expectedPaisa: record.expectedPaisa,
          countedPaisa: record.countedPaisa,
          differencePaisa: record.differencePaisa,
        },
      });
      return record;
    },
  );
}

/**
 * Corrects a wrong manual cash entry (expense / owner in-out / opening)
 * with a reversing adjustment event — the original entry stays in the
 * ledger, expected cash becomes right. Sale/supplier/day-close entries are
 * corrected through their own flows, not here. Idempotent per entry.
 */
export async function voidManualCashEntry(
  entryId: string,
  database: DispensaryDb = db,
  asOfDate: Date = new Date(),
): Promise<CashLedgerEvent> {
  const deviceId = await getDeviceId(database);
  return database.transaction("rw", database.cashLedger, database.events, async () => {
    const entry = await database.cashLedger.get(entryId);
    if (!entry) throw new Error("এন্ট্রি পাওয়া যায়নি");
    if (entry.referenceType !== "manual_cash") {
      throw new Error("এই এন্ট্রি এখান থেকে বদলানো যাবে না");
    }
    const existing = await database.cashLedger
      .where("referenceId")
      .equals(entryId)
      .toArray();
    const reversal = existing.find(
      (e) => e.referenceType === "manual_cash_void",
    );
    if (reversal) return reversal;
    const now = asOfDate;
    const event: CashLedgerEvent = {
      id: newId("cash"),
      type: "cash_difference_adjustment",
      amountPaisa: -entry.amountPaisa,
      referenceType: "manual_cash_void",
      referenceId: entryId,
      note: `ভুল এন্ট্রি বাতিল: ${entry.note ?? entry.type}`,
      deviceId,
      createdAt: now.toISOString(),
      businessDate: businessDateOf(now),
    };
    await database.cashLedger.add(event);
    await recordEvent(database, {
      deviceId,
      type: "cash_entry_voided",
      entityType: "cashLedger",
      entityId: entryId,
      payload: { amountPaisa: event.amountPaisa },
    });
    return event;
  });
}

export async function listVoidedManualEntryIds(
  database: DispensaryDb = db,
): Promise<Set<string>> {
  const voids = (await database.cashLedger.toArray()).filter(
    (e) => e.referenceType === "manual_cash_void",
  );
  return new Set(
    voids.map((e) => e.referenceId).filter((id): id is string => Boolean(id)),
  );
}
