import { useEffect, useState } from "react";
import { HardDrive } from "lucide-react";
import {
  isStoragePersistent,
  requestPersistentStorage,
} from "../../platform/platform";

const btnCls =
  "min-h-12 rounded-xl px-5 font-bold transition-colors active:scale-[0.98] disabled:opacity-40";

export function StorageCard({ storageText }: { storageText: string }) {
  const [persistent, setPersistent] = useState<boolean | null>(null);
  useEffect(() => {
    void isStoragePersistent().then(setPersistent);
  }, []);
  async function ask() {
    await requestPersistentStorage();
    setPersistent(await isStoragePersistent());
  }
  return (
    <section className="space-y-2 rounded-2xl border border-line bg-card p-4">
      <h3 className="flex items-center gap-2 text-lg font-bold">
        <HardDrive className="h-6 w-6 text-accentdark" aria-hidden="true" />
        ডাটা সুরক্ষা ও অ্যাপের তথ্য
      </h3>
      {storageText ? <p className="text-base text-ink2">{storageText}</p> : null}
      {persistent === null ? null : persistent ? (
        <p className="font-bold text-accentdark">
          ✓ ব্রাউজার ডাটা স্থায়ীভাবে রাখার অনুমতি দিয়েছে
        </p>
      ) : (
        <div className="space-y-2">
          <p className="font-bold text-warnink">
            ব্রাউজার জায়গা কমলে ডাটা মুছে ফেলতে পারে। নিয়মিত ব্যাকআপ নিন।
          </p>
          <button
            type="button"
            onClick={() => void ask()}
            className={`${btnCls} border border-line bg-card`}
          >
            স্থায়ী স্টোরেজের অনুমতি চান
          </button>
        </div>
      )}
      <p className="text-base text-ink3">
        ভার্সন {__APP_VERSION__} • বিল্ড {__BUILD_DATE__}
      </p>
    </section>
  );
}
