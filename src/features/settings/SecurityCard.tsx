import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { PinPad } from "../../components/PinPad";
import { getMetaValue } from "../../db/eventService";
import { isWeakPin } from "../../domain/pinLock";
import {
  clearPin,
  getAutoLockMinutes,
  getHideSensitive,
  isPinEnabled,
  pinSupported,
  setAutoLockMinutes,
  setHideSensitive,
  setPin,
  verifyPin,
} from "../../platform/pinStore";

type Step = "idle" | "verify_old" | "new" | "confirm" | "verify_disable";

const btnCls =
  "min-h-12 rounded-xl px-5 font-bold transition-colors active:scale-[0.98] disabled:opacity-40";

/** App-lock PIN (spec 15): optional, per device, with auto-lock. */
export function SecurityCard() {
  const [enabled, setEnabled] = useState(isPinEnabled());
  const [step, setStep] = useState<Step>("idle");
  const [firstPin, setFirstPin] = useState("");
  const [hide, setHide] = useState(getHideSensitive());
  const [minutes, setMinutes] = useState(getAutoLockMinutes());
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [padKey, setPadKey] = useState(0);

  function reset(msg = "") {
    setStep("idle");
    setFirstPin("");
    setError("");
    setMessage(msg);
    setEnabled(isPinEnabled());
    setPadKey((k) => k + 1);
  }

  async function startEnable() {
    setError("");
    setMessage("");
    // The shop name is the "forgot PIN" recovery answer, so require it.
    const shop = (await getMetaValue("shopName"))?.trim();
    if (!shop) {
      setError(
        "আগে নিচে \"দোকান ও ডিভাইস\" অংশে দোকানের নাম সেভ করুন — পিন ভুলে গেলে ওই নাম দিয়েই খুলতে পারবেন।",
      );
      return;
    }
    setStep("new");
  }

  async function onPin(pin: string) {
    setError("");
    if (step === "verify_old" || step === "verify_disable") {
      const result = await verifyPin(pin);
      if (!result.ok) {
        setError(
          result.reason === "locked_out"
            ? `অপেক্ষা করুন (${result.waitSeconds} সেকেন্ড)`
            : "পিন ভুল হয়েছে",
        );
        setPadKey((k) => k + 1);
        return;
      }
      if (step === "verify_disable") {
        clearPin();
        reset("পিন বন্ধ করা হয়েছে");
      } else setStep("new");
      setPadKey((k) => k + 1);
    } else if (step === "new") {
      if (isWeakPin(pin)) {
        setError("সহজ পিন (১২৩৪, ১১১১) দেবেন না — অন্য পিন দিন");
        setPadKey((k) => k + 1);
        return;
      }
      setFirstPin(pin);
      setStep("confirm");
      setPadKey((k) => k + 1);
    } else if (step === "confirm") {
      if (pin !== firstPin) {
        setError("দুইবারের পিন মেলেনি, আবার প্রথম থেকে দিন");
        setFirstPin("");
        setStep("new");
        setPadKey((k) => k + 1);
        return;
      }
      await setPin(pin);
      reset("পিন চালু হয়েছে। অ্যাপ বন্ধ করে খুললে বা কিছুক্ষণ না ব্যবহার করলে পিন চাইবে।");
    }
  }

  const prompt: Record<Exclude<Step, "idle">, string> = {
    verify_old: "বর্তমান পিন দিন",
    new: "নতুন ৪ ঘরের পিন দিন",
    confirm: "আবার একই পিন দিন",
    verify_disable: "পিন বন্ধ করতে বর্তমান পিন দিন",
  };

  return (
    <section className="space-y-3 rounded-2xl border border-line bg-card p-4">
      <h3 className="flex items-center gap-2 text-lg font-bold">
        <ShieldCheck className="h-6 w-6 text-accentdark" aria-hidden="true" />
        অ্যাপ লক (পিন)
      </h3>
      <p className="text-base text-ink2">
        ফোন অন্য কারো হাতে গেলে হিসাব দেখা আটকাতে। এটা কাউন্টারের গোপনীয়তার লক,
        ডাটা এনক্রিপ্ট করে না — তাই ব্যাকআপ ফাইলও সাবধানে রাখুন।
      </p>
      {!pinSupported() ? (
        <p className="rounded-xl bg-warnbg p-3 font-bold text-warnink">
          এই ব্রাউজারে (নিরাপদ HTTPS ছাড়া) পিন চালু করা যাবে না।
        </p>
      ) : null}
      {message ? (
        <p className="rounded-xl bg-accentsoft p-3 font-bold text-accentdark">{message}</p>
      ) : null}
      {error ? (
        <p role="alert" className="rounded-xl bg-dangerbg p-3 font-bold text-dangerink">
          {error}
        </p>
      ) : null}

      {step !== "idle" ? (
        <div className="space-y-3">
          <p className="text-center text-lg font-bold">{prompt[step]}</p>
          <PinPad onComplete={(p) => void onPin(p)} resetKey={padKey} />
          <button
            type="button"
            onClick={() => reset()}
            className={`${btnCls} w-full border border-line bg-card`}
          >
            বাতিল
          </button>
        </div>
      ) : enabled ? (
        <div className="space-y-3">
          <p className="font-bold text-accentdark">পিন চালু আছে</p>
          <label className="flex min-h-12 items-center gap-3 font-bold">
            <input
              type="checkbox"
              className="h-6 w-6"
              checked={hide}
              onChange={(e) => {
                setHideSensitive(e.target.checked);
                setHide(e.target.checked);
              }}
            />
            লাভ ও সরবরাহকারীর বাকি পিন ছাড়া দেখাবে না
          </label>
          <label className="block">
            <span className="mb-1 block font-bold">অ্যাপ বন্ধ থাকলে কতক্ষণ পরে লক হবে</span>
            <select
              value={minutes}
              onChange={(e) => {
                const value = Number(e.target.value);
                setAutoLockMinutes(value);
                setMinutes(value);
              }}
              className="w-full rounded-xl border border-line bg-card px-3"
            >
              <option value={0}>কখনো না (শুধু অ্যাপ খুললে)</option>
              <option value={1}>১ মিনিট</option>
              <option value={5}>৫ মিনিট</option>
              <option value={15}>১৫ মিনিট</option>
              <option value={60}>১ ঘণ্টা</option>
            </select>
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event("hisab:lock"))}
              className={`${btnCls} bg-accent text-white`}
            >
              এখনই লক করুন / Logout
            </button>
            <button
              type="button"
              onClick={() => setStep("verify_old")}
              className={`${btnCls} border border-line bg-card`}
            >
              পিন বদলান
            </button>
            <button
              type="button"
              onClick={() => setStep("verify_disable")}
              className={`${btnCls} border-2 border-warnink bg-card text-warnink`}
            >
              পিন বন্ধ করুন
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={!pinSupported()}
          onClick={() => void startEnable()}
          className={`${btnCls} bg-accent text-white`}
        >
          পিন চালু করুন
        </button>
      )}
    </section>
  );
}
