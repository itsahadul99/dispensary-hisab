import { useState } from "react";
import { addManualCashEntry } from "../db/cashService";
import { setMetaWithEvent } from "../db/eventService";
import { parseTaka } from "../domain/money";
import {
  activeShop,
  loadRegistry,
  syncActiveShopNames,
} from "../platform/shopRegistry";
import {
  modalBackdropCls,
  modalBodyCls,
  modalFooterCls,
  modalPanelCls,
} from "../ui/classes";
import { useEscape } from "../ui/useEscape";
import { ModalPortal } from "../ui/ModalPortal";

const inputCls =
  "min-h-14 w-full rounded-xl border-2 border-line bg-card px-4 text-lg font-semibold";
const labelCls = "block text-base font-bold text-ink2";

/**
 * First-launch wizard: shop name, owner name, today's opening cash.
 * Everything is skippable; skipping still marks onboarding done so it
 * never nags twice. Demo data stays until the owner deletes it.
 */
export function OnboardingWizard({ onDone }: { onDone: () => void }) {
  // A shop created from "নতুন দোকান" already gave its name — prefill it.
  const [shopName, setShopName] = useState(
    () => activeShop(loadRegistry()).name,
  );
  const [ownerName, setOwnerName] = useState(
    () => activeShop(loadRegistry()).ownerName,
  );
  const [openingCash, setOpeningCash] = useState("");
  const [saving, setSaving] = useState(false);
  useEscape(true, () => void finish(false));

  async function finish(save: boolean) {
    if (saving) return;
    setSaving(true);
    try {
      if (save) {
        if (shopName.trim())
          await setMetaWithEvent("shopName", shopName.trim());
        if (ownerName.trim())
          await setMetaWithEvent("ownerName", ownerName.trim());
        const cash = parseTaka(openingCash);
        if (openingCash.trim() && cash >= 0) {
          await addManualCashEntry({
            kind: "opening_cash",
            amountPaisa: cash,
            note: "শুরুর ক্যাশ",
          }).catch(() => {
            // Already entered (e.g. day-close carry-over): keep existing.
          });
        }
      }
      if (save) syncActiveShopNames(shopName.trim(), ownerName.trim());
      await setMetaWithEvent("onboardingDone", "1");
    } finally {
      setSaving(false);
      onDone();
    }
  }

  return (
    <ModalPortal>
    <div className={modalBackdropCls}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label="দোকান সেটআপ"
        className={`${modalPanelCls} max-w-xl`}
      >
        <div className="flex shrink-0 items-start justify-between gap-3">
          <h2 className="text-2xl font-bold text-ink">
            আসসালামু আলাইকুম! দোকানটা সাজিয়ে নিই
          </h2>
          <button type="button" aria-label="বন্ধ করুন" disabled={saving} onClick={() => void finish(false)} className="grid min-h-12 min-w-12 shrink-0 place-items-center rounded-xl border-2 border-line text-xl font-bold">×</button>
        </div>
        <div className="shrink-0">
          <p className="mt-1 text-base text-ink2">
            তিনটা জিনিস দিলেই শুরু করা যাবে। পরে সেটিংস থেকে বদলানো যাবে।
          </p>
        </div>
        <div className={modalBodyCls}>
        <label className={labelCls}>
          দোকানের নাম
          <input
            value={shopName}
            onChange={(e) => setShopName(e.target.value)}
            placeholder="যেমন: রহিম মেডিসিন কর্নার"
            className={inputCls}
            autoFocus
          />
        </label>
        <label className={labelCls}>
          মালিকের নাম (ঐচ্ছিক)
          <input
            value={ownerName}
            onChange={(e) => setOwnerName(e.target.value)}
            placeholder="আপনার নাম"
            className={inputCls}
          />
        </label>
        <label className={labelCls}>
          আজ ড্রয়ারে কত টাকা দিয়ে শুরু করছেন? (টাকা)
          <input
            value={openingCash}
            onChange={(e) => setOpeningCash(e.target.value)}
            inputMode="decimal"
            placeholder="0"
            className={inputCls}
          />
        </label>
        </div>
        <div className={modalFooterCls}>
          <button
            type="button"
            disabled={saving}
            onClick={() => void finish(true)}
            className="min-h-14 flex-1 rounded-xl bg-accent px-6 text-lg font-bold text-white disabled:opacity-50"
          >
            শুরু করুন
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void finish(false)}
            className="min-h-14 rounded-xl border-2 border-line bg-card px-6 text-lg font-bold text-ink disabled:opacity-50"
          >
            পরে দেব
          </button>
        </div>
      </section>
    </div>
    </ModalPortal>
  );
}

/** Daily opening-cash prompt (modal once, then Home banner after skip). */
export function OpeningCashPrompt({
  businessDate,
  onDone,
}: {
  businessDate: string;
  onDone: () => void;
}) {
  const [amount, setAmount] = useState("");
  const [saving, setSaving] = useState(false);
  useEscape(true, () => void skip());

  async function save() {
    if (saving) return;
    setSaving(true);
    try {
      await addManualCashEntry({
        kind: "opening_cash",
        amountPaisa: parseTaka(amount),
        note: "শুরুর ক্যাশ",
      });
    } catch {
      // Already entered elsewhere; nothing more to do.
    } finally {
      setSaving(false);
      onDone();
    }
  }

  async function skip() {
    await setMetaWithEvent("openingCashSkippedDate", businessDate).catch(
      () => {},
    );
    onDone();
  }

  return (
    <ModalPortal>
    <div className={modalBackdropCls}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label="আজকের শুরুর ক্যাশ"
        className={`${modalPanelCls} max-w-xl`}
      >
        <div className="flex shrink-0 items-start justify-between gap-3">
          <h2 className="text-2xl font-bold text-ink">
            আজ ড্রয়ারে কত টাকা দিয়ে শুরু করছেন?
          </h2>
          <button type="button" aria-label="বন্ধ করুন" disabled={saving} onClick={() => void skip()} className="grid min-h-12 min-w-12 shrink-0 place-items-center rounded-xl border-2 border-line text-xl font-bold">×</button>
        </div>
        <div className="shrink-0">
          <p className="mt-1 text-base text-ink2">
            শুরুর টাকা দিলে দিন শেষে হিসাব মিলবে। আগের দিনের শেষ ক্যাশ থাকলে
            এটা আর লাগবে না।
          </p>
        </div>
        <div className={modalBodyCls}>
        <label className={labelCls}>
          শুরুর ক্যাশ (টাকা)
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="decimal"
            placeholder="0"
            className={inputCls}
            autoFocus
          />
        </label>
        </div>
        <div className={modalFooterCls}>
          <button
            type="button"
            disabled={saving}
            onClick={() => void save()}
            className="min-h-14 flex-1 rounded-xl bg-accent px-6 text-lg font-bold text-white disabled:opacity-50"
          >
            সেভ করুন
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void skip()}
            className="min-h-14 rounded-xl border-2 border-line bg-card px-6 text-lg font-bold text-ink disabled:opacity-50"
          >
            পরে দেব
          </button>
        </div>
      </section>
    </div>
    </ModalPortal>
  );
}
