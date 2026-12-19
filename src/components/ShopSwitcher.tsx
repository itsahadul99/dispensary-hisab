import { useState } from "react";
import { Lock, Plus, Store } from "lucide-react";
import { confirmLeave } from "../app/dirtyGuard";
import { isPinEnabled } from "../platform/pinStore";
import {
  activeShop,
  addShop,
  loadRegistry,
  switchShop,
} from "../platform/shopRegistry";
import { confirmDialog } from "../ui/dialogs";
import { useEscape } from "../ui/useEscape";
import { toast } from "../ui/toast";
import { ModalPortal } from "../ui/ModalPortal";
import {
  modalBackdropCls,
  modalBodyCls,
  modalFooterCls,
  modalPanelCls,
} from "../ui/classes";

const inputCls =
  "min-h-14 w-full rounded-xl border-2 border-line bg-card px-4 text-lg font-semibold";

/**
 * Header shop switcher + lock/logout.
 * Switching or creating a shop reloads the app: each shop has its own
 * database, and the reload rebinds the app to that shop cleanly.
 */
export function ShopSwitcher({
  onNeedPin,
}: {
  /** Called when lock is tapped but no PIN is set yet. */
  onNeedPin: () => void;
}) {
  const [registry] = useState(loadRegistry);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const current = activeShop(registry);
  useEscape(creating, () => setCreating(false));

  async function onSwitch(shopId: string) {
    if (shopId === current.id) return;
    if (!(await confirmLeave())) return;
    if (switchShop(shopId)) window.location.reload();
  }

  async function createShop() {
    if (!name.trim()) {
      toast("নতুন দোকানের নাম দিন", "error");
      return;
    }
    if (!(await confirmLeave())) return;
    addShop({ name, ownerName });
    // Land on Home so the first-launch wizard for the new shop shows at
    // once, instead of staying on whatever screen the owner was on.
    window.location.hash = "#/home";
    window.location.reload();
  }

  async function lockNow() {
    if (!isPinEnabled()) {
      const ok = await confirmDialog({
        title: "আগে পিন সেট করুন",
        message:
          "লক করতে হলে আগে ৪ সংখ্যার পিন দিতে হবে, না হলে অ্যাপ আবার খুললেই সব দেখা যাবে। সেটিংসে গিয়ে পিন সেট করুন।",
        confirmLabel: "সেটিংসে যাই",
      });
      if (ok) onNeedPin();
      return;
    }
    if (!(await confirmLeave())) return;
    window.dispatchEvent(new Event("hisab:lock"));
  }

  return (
    <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:flex-none sm:gap-2">
      <label className="flex min-w-0 flex-1 items-center gap-1 sm:flex-none">
        <Store className="hidden h-5 w-5 shrink-0 text-ink2 sm:block" aria-hidden="true" />
        <select
          aria-label="দোকান বেছে নিন"
          value={current.id}
          onChange={(e) => void onSwitch(e.target.value)}
          className="min-h-12 w-full min-w-0 truncate rounded-xl border border-line bg-card px-2 text-base font-bold text-ink sm:w-auto sm:max-w-[13rem]"
        >
          {registry.shops.map((shop) => (
            <option key={shop.id} value={shop.id}>
              {shop.name || "নতুন দোকান"}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        aria-label="নতুন দোকান খুলুন"
        title="নতুন দোকান খুলুন"
        onClick={() => setCreating(true)}
        className="flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-xl border border-line bg-card text-ink"
      >
        <Plus className="h-6 w-6" aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label="লক করুন"
        title="লক করুন / Logout"
        onClick={() => void lockNow()}
        className="flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-xl border border-line bg-card text-ink"
      >
        <Lock className="h-6 w-6" aria-hidden="true" />
      </button>

      {creating ? (
        <ModalPortal>
        <div className={modalBackdropCls} onClick={() => setCreating(false)}>
          <section
            role="dialog"
            aria-modal="true"
            aria-label="নতুন দোকান"
            onClick={(e) => e.stopPropagation()}
            className={`${modalPanelCls} max-w-xl`}
          >
            <div className="flex shrink-0 items-start justify-between gap-2">
              <div>
              <h2 className="text-2xl font-bold text-ink">নতুন দোকান খুলুন</h2>
              <p className="mt-1 text-base text-ink2">
                নতুন দোকানের হিসাব একদম আলাদা থাকবে — আগের দোকানের ওষুধ,
                বিক্রি, বাকি কিছুই মিশবে না। উপরের তালিকা থেকে যেকোনো সময়
                দোকান বদলাতে পারবেন।
              </p>
              </div>
              <button
                type="button"
                aria-label="বন্ধ করুন"
                onClick={() => setCreating(false)}
                className="grid min-h-12 min-w-12 shrink-0 place-items-center rounded-xl border-2 border-line text-xl font-bold"
              >
                ×
              </button>
            </div>
            <div className={modalBodyCls}>
            <label className="block text-base font-bold text-ink2">
              দোকানের নাম
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="যেমন: করিম ফার্মেসি"
                className={inputCls}
                autoFocus
              />
            </label>
            <label className="block text-base font-bold text-ink2">
              মালিকের নাম (ঐচ্ছিক)
              <input
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                placeholder="আপনার নাম"
                className={inputCls}
              />
            </label>
            </div>
            <div className={modalFooterCls}>
              <button
                type="button"
                onClick={() => void createShop()}
                className="min-h-14 flex-1 rounded-xl bg-accent px-6 text-lg font-bold text-white"
              >
                দোকান খুলুন
              </button>
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="min-h-14 rounded-xl border-2 border-line bg-card px-6 text-lg font-bold text-ink"
              >
                বাতিল
              </button>
            </div>
          </section>
        </div>
        </ModalPortal>
      ) : null}
    </div>
  );
}
