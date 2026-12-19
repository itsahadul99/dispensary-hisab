import { useState } from "react";
import { confirmLeave } from "../../app/dirtyGuard";
import { setMetaWithEvent } from "../../db/eventService";
import { resetAllShopsData, resetCurrentShopData } from "../../db/shopService";
import { clearPin, isPinEnabled } from "../../platform/pinStore";
import {
  activeShop,
  loadRegistry,
  removeShop,
  renameShop,
  switchShop,
  type ShopEntry,
} from "../../platform/shopRegistry";
import { confirmDialog } from "../../ui/dialogs";

const btnCls =
  "min-h-12 rounded-xl px-5 font-bold transition-colors active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 disabled:saturate-0";

/**
 * Shop management: switch, rename, delete (double confirm + type the
 * name), factory reset of this shop or of everything.
 */
export function ShopsCard() {
  const [registry, setRegistry] = useState(loadRegistry);
  const [renameDraft, setRenameDraft] = useState<Record<string, string>>({});
  const [deleteTyped, setDeleteTyped] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [resetTyped, setResetTyped] = useState("");
  const [resetAllTyped, setResetAllTyped] = useState("");
  const current = activeShop(registry);

  async function doSwitch(shop: ShopEntry) {
    if (shop.id === current.id) return;
    if (!(await confirmLeave())) return;
    if (switchShop(shop.id)) window.location.reload();
  }

  async function doRename(shop: ShopEntry) {
    const name = (renameDraft[shop.id] ?? "").trim();
    if (!name) return;
    if (!renameShop(shop.id, name)) return;
    if (shop.id === current.id) {
      // The open shop's own records carry the name too (receipts, backup).
      await setMetaWithEvent("shopName", name).catch(() => {});
      window.location.reload();
      return;
    }
    setRegistry(loadRegistry());
  }

  async function doDelete(shop: ShopEntry) {
    const typed = (deleteTyped[shop.id] ?? "").trim();
    if (typed !== (shop.name || "দোকান মুছুন")) return;
    const first = await confirmDialog({
      title: `"${shop.name}" দোকান মুছবেন?`,
      message:
        "এই দোকানের সব ওষুধ, স্টক, বিক্রি, কেনা, বাকি আর হিসাব চিরদিনের জন্য মুছে যাবে। অন্য দোকানের কিছু হবে না। ব্যাকআপ না থাকলে ফিরে পাওয়া যাবে না।",
      confirmLabel: "হ্যাঁ, মুছতে চাই",
      tone: "danger",
    });
    if (!first) return;
    const second = await confirmDialog({
      title: "একদম নিশ্চিত তো?",
      message: `"${shop.name}" এর সব ডাটা এখনই মুছে যাবে।`,
      confirmLabel: "মুছে ফেলুন",
      tone: "danger",
    });
    if (!second) return;
    setBusy(true);
    const result = removeShop(shop.id);
    if (!result) {
      setBusy(false);
      return;
    }
    // Reload: if the deleted shop was open we land in another shop, and
    // startup deletes the queued database.
    window.location.reload();
  }

  async function resetThisShop() {
    const name = current.name || "এই দোকান";
    if (current.name && resetTyped.trim() !== current.name) return;
    const first = await confirmDialog({
      title: "সব ডাটা মুছে নতুন করে শুরু করবেন?",
      message: `"${name}" এর সব ওষুধ, স্টক, বিক্রি, কেনা, সরবরাহকারী বাকি আর ক্যাশ হিসাব মুছে যাবে। অন্য দোকানের ডাটা থাকবে। ব্যাকআপ না থাকলে ফিরে পাওয়া যাবে না।`,
      confirmLabel: "হ্যাঁ, মুছতে চাই",
      tone: "danger",
    });
    if (!first) return;
    const second = await confirmDialog({
      title: "একদম নিশ্চিত তো?",
      message: "মুছলে আর ফেরানো যাবে না। তারপর নতুন করে দোকান সাজানোর ধাপ আসবে।",
      confirmLabel: "সব মুছে ফেলুন",
      tone: "danger",
    });
    if (!second) return;
    setBusy(true);
    try {
      await resetCurrentShopData();
    } catch {
      setBusy(false);
      await confirmDialog({
        title: "রিসেট হয়নি",
        message: "কিছু একটা সমস্যা হয়েছে — ডাটা আগের মতোই আছে। আবার চেষ্টা করুন।",
        confirmLabel: "ঠিক আছে",
      });
      return;
    }
    window.location.reload();
  }

  async function resetEverything() {
    if (resetAllTyped.trim() !== "সব মুছুন") return;
    const first = await confirmDialog({
      title: "সব দোকানের সব ডাটা মুছবেন?",
      message:
        "এই ডিভাইসের সব দোকান, সব হিসাব আর পিন লক মুছে যাবে। অ্যাপ একদম নতুনের মতো হবে। ব্যাকআপ না থাকলে কিছুই ফিরে পাওয়া যাবে না।",
      confirmLabel: "হ্যাঁ, সব মুছতে চাই",
      tone: "danger",
    });
    if (!first) return;
    const second = await confirmDialog({
      title: "একদম নিশ্চিত তো?",
      message: "সব দোকানের সব ডাটা এখনই মুছে যাবে।",
      confirmLabel: "সব মুছে ফেলুন",
      tone: "danger",
    });
    if (!second) return;
    setBusy(true);
    try {
      await resetAllShopsData();
    } catch {
      setBusy(false);
      await confirmDialog({
        title: "রিসেট হয়নি",
        message: "কিছু একটা সমস্যা হয়েছে — আবার চেষ্টা করুন।",
        confirmLabel: "ঠিক আছে",
      });
      return;
    }
    if (isPinEnabled()) clearPin();
    sessionStorage.removeItem("hisab.unlocked");
    window.location.reload();
  }

  return (
    <div className="space-y-4">
      <p className="text-base text-ink2">
        প্রতিটা দোকানের হিসাব একদম আলাদা। উপরের তালিকা থেকেও দোকান বদলানো
        যায়, নতুন দোকান খোলা যায়।
      </p>
      <ul className="space-y-3">
        {registry.shops.map((shop) => {
          const isCurrent = shop.id === current.id;
          return (
            <li
              key={shop.id}
              className="space-y-2 rounded-xl border border-line bg-raised p-3"
            >
              <p className="text-lg font-bold text-ink">
                {shop.name || "নতুন দোকান"}
                {isCurrent ? (
                  <span className="ml-2 rounded-lg bg-accentsoft px-2 py-0.5 text-base font-bold text-accentdark">
                    এখন খোলা আছে
                  </span>
                ) : null}
              </p>
              {shop.ownerName ? (
                <p className="text-base text-ink2">মালিক: {shop.ownerName}</p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {!isCurrent ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void doSwitch(shop)}
                    className={`${btnCls} bg-accent text-white`}
                  >
                    এই দোকানে যান
                  </button>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  aria-label={`${shop.name} এর নতুন নাম`}
                  value={renameDraft[shop.id] ?? ""}
                  onChange={(e) =>
                    setRenameDraft((d) => ({ ...d, [shop.id]: e.target.value }))
                  }
                  placeholder="নতুন নাম"
                  className="min-h-12 flex-1 rounded-xl border border-line bg-card px-3 text-base"
                />
                <button
                  type="button"
                  disabled={busy || !(renameDraft[shop.id] ?? "").trim()}
                  onClick={() => void doRename(shop)}
                  className={`${btnCls} border border-line bg-card`}
                >
                  নাম বদলান
                </button>
              </div>
              {registry.shops.length > 1 ? (
                <div className="flex flex-wrap gap-2">
                  <input
                    aria-label="মুছতে দোকানের নাম লিখুন"
                    value={deleteTyped[shop.id] ?? ""}
                    onChange={(e) =>
                      setDeleteTyped((d) => ({
                        ...d,
                        [shop.id]: e.target.value,
                      }))
                    }
                    placeholder={`মুছতে লিখুন: ${shop.name || "দোকান মুছুন"}`}
                    className="min-h-12 flex-1 rounded-xl border border-line bg-card px-3 text-base"
                  />
                  <button
                    type="button"
                    disabled={
                      busy ||
                      (deleteTyped[shop.id] ?? "").trim() !==
                      (shop.name || "দোকান মুছুন")
                    }
                    onClick={() => void doDelete(shop)}
                    className={`${btnCls} bg-red-700 text-white`}
                  >
                    দোকান মুছুন
                  </button>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>

      <div className="space-y-2 border-t border-line pt-3">
        <p className="font-bold text-ink">নতুন করে শুরু</p>
        <p className="text-base text-ink2">
          ডেমো মুছলে শুধু নমুনা ডাটা যায়। নিচের বাটনে এই দোকানের আসল সব
          ডাটা মুছে একদম নতুন করে শুরু হবে।
        </p>
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <input
              aria-label="রিসেট করতে দোকানের নাম লিখুন"
              value={resetTyped}
              onChange={(e) => setResetTyped(e.target.value)}
              placeholder={`রিসেট করতে দোকানের নাম লিখুন: ${current.name || "দোকানের নাম"}`}
              className="min-h-12 flex-1 rounded-xl border border-line bg-card px-3 text-base"
            />
            <button
              type="button"
              disabled={busy || (Boolean(current.name) && resetTyped.trim() !== current.name)}
              onClick={() => void resetThisShop()}
              className={`${btnCls} bg-red-700 text-white`}
            >
              সব ডাটা মুছে নতুন করে শুরু করুন
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              aria-label="সব মুছতে নিশ্চিতকরণ লিখুন"
              value={resetAllTyped}
              onChange={(e) => setResetAllTyped(e.target.value)}
              placeholder="সব মুছতে লিখুন: সব মুছুন"
              className="min-h-12 flex-1 rounded-xl border border-line bg-card px-3 text-base"
            />
            <button
              type="button"
              disabled={busy || resetAllTyped.trim() !== "সব মুছুন"}
              onClick={() => void resetEverything()}
              className={`${btnCls} border-2 border-red-700 bg-card text-red-700`}
            >
              সব দোকান ও পিনসহ সব মুছুন
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
