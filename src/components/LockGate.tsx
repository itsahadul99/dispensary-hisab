import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Lock } from "lucide-react";
import { getMetaValue } from "../db/eventService";
import { MAX_FREE_ATTEMPTS, shouldAutoLock } from "../domain/pinLock";
import {
  clearManualLock,
  failedAttempts,
  getAutoLockMinutes,
  isManuallyLocked,
  isPinEnabled,
  lockoutRemainingSeconds,
  recoverWithShopName,
  setManualLock,
  verifyPin,
} from "../platform/pinStore";
import { PinPad } from "./PinPad";

// sessionStorage survives a refresh but is cleared when the tab / Android
// app is closed, so a reload does not ask again but a fresh open does.
const SESSION_KEY = "hisab.unlocked";

// Tabs of the same browser share one unlock: a new tab asks the open tabs
// ("are you unlocked?") instead of asking for the PIN again, a manual lock
// locks every tab, and unlocking one locked tab unlocks the rest.
// Closing the browser still relocks (no tab is left to answer).
const CHANNEL = "hisab-lock";
type LockMsg = "ask" | "unlocked" | "lock";

function openChannel(): BroadcastChannel | null {
  return typeof BroadcastChannel === "undefined"
    ? null
    : new BroadcastChannel(CHANNEL);
}

function lockedAtStart(): boolean {
  if (!isPinEnabled()) return false;
  // A manual "লক করুন / Logout" survives reload; the session unlock only
  // skips the PIN on a plain refresh.
  if (isManuallyLocked()) return true;
  return sessionStorage.getItem(SESSION_KEY) !== "1";
}

/** Shows the PIN screen on a fresh open and after the app sat in the background. */
export function LockGate({ children }: { children: ReactNode }) {
  const [locked, setLocked] = useState<boolean>(lockedAtStart);

  function lock() {
    sessionStorage.removeItem(SESSION_KEY);
    setLocked(true);
  }

  useEffect(() => {
    const channel = openChannel();
    if (!channel) return;
    const isUnlocked = () => sessionStorage.getItem(SESSION_KEY) === "1";
    channel.onmessage = (e: MessageEvent<LockMsg>) => {
      if (!isPinEnabled()) return;
      if (e.data === "ask" && isUnlocked()) channel.postMessage("unlocked");
      if (e.data === "unlocked" && !isUnlocked()) {
        sessionStorage.setItem(SESSION_KEY, "1");
        setLocked(false);
      }
      if (e.data === "lock" && isUnlocked()) lock();
    };
    const onManualLock = () => channel.postMessage("lock");
    window.addEventListener("hisab:lock", onManualLock);
    // A freshly opened (locked) tab asks the others once.
    if (!isUnlocked() && isPinEnabled()) channel.postMessage("ask");
    return () => {
      window.removeEventListener("hisab:lock", onManualLock);
      channel.close();
    };
  }, []);

  useEffect(() => {
    let hiddenAt: number | null = null;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
      } else {
        if (
          isPinEnabled() &&
          shouldAutoLock(hiddenAt, Date.now(), getAutoLockMinutes())
        ) {
          lock();
        }
        hiddenAt = null;
      }
    };
    const onManualLock = () => {
      if (isPinEnabled()) {
        setManualLock();
        lock();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("hisab:lock", onManualLock);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("hisab:lock", onManualLock);
    };
  }, []);

  if (locked) {
    return (
      <LockScreen
        onUnlock={() => {
          clearManualLock();
          sessionStorage.setItem(SESSION_KEY, "1");
          const channel = openChannel();
          channel?.postMessage("unlocked");
          channel?.close();
          setLocked(false);
        }}
      />
    );
  }
  return <>{children}</>;
}

export function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const [message, setMessage] = useState("");
  const [resetKey, setResetKey] = useState(0);
  const [wait, setWait] = useState(() => lockoutRemainingSeconds());
  const [fails, setFails] = useState(() => failedAttempts());
  const [recovering, setRecovering] = useState(false);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = window.setInterval(() => {
      const left = lockoutRemainingSeconds();
      setWait(left);
      if (left <= 0) setMessage("");
    }, 1000);
    return () => window.clearInterval(timer);
  }, [wait]);

  const attempt = useCallback(
    async (pin: string) => {
      const result = await verifyPin(pin);
      if (result.ok) {
        onUnlock();
        return;
      }
      setResetKey((k) => k + 1);
      setWait(lockoutRemainingSeconds());
      setFails(failedAttempts());
      setMessage(
        result.reason === "wrong"
          ? "পিন ভুল হয়েছে"
          : "অনেকবার ভুল হয়েছে, একটু অপেক্ষা করুন",
      );
    },
    [onUnlock],
  );

  if (recovering) {
    return <RecoverScreen onBack={() => setRecovering(false)} onDone={onUnlock} />;
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 p-6">
      <div className="text-center">
        <span className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent text-white">
          <Lock className="h-7 w-7" aria-hidden="true" />
        </span>
        <h1 className="text-2xl font-bold text-ink">পিন দিন</h1>
        <p className="mt-1 text-lg text-ink2">দোকানের হিসাব লক করা আছে</p>
      </div>
      <PinPad onComplete={attempt} disabled={wait > 0} resetKey={resetKey} />
      <p
        role="alert"
        className="min-h-7 text-center text-lg font-semibold text-dangerink"
      >
        {wait > 0 ? `${message} (${wait} সেকেন্ড)` : message}
      </p>
      {fails >= MAX_FREE_ATTEMPTS ? (
        <button
          type="button"
          onClick={() => setRecovering(true)}
          className="min-h-12 text-lg font-semibold text-accentdark underline"
        >
          পিন ভুলে গেছি
        </button>
      ) : null}
    </main>
  );
}

function RecoverScreen({
  onBack,
  onDone,
}: {
  onBack: () => void;
  onDone: () => void;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  async function submit() {
    const saved = await getMetaValue("shopName");
    if (recoverWithShopName(name, saved)) onDone();
    else setError("দোকানের নাম মেলেনি");
  }
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-bold text-ink">পিন ভুলে গেছেন?</h1>
      <p className="text-lg text-ink2">
        সেটিংসে যে দোকানের নাম সেভ করা আছে সেটা লিখুন। মিললে পিন বন্ধ হয়ে যাবে,
        পরে নতুন পিন দিতে পারবেন। আপনার হিসাব মুছবে না।
      </p>
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="দোকানের নাম"
        className="min-h-14 rounded-xl border-2 border-line bg-card px-4 text-lg font-semibold"
      />
      {error ? (
        <p role="alert" className="text-lg font-semibold text-dangerink">
          {error}
        </p>
      ) : null}
      <button
        type="button"
        onClick={() => void submit()}
        className="min-h-14 rounded-xl bg-accent px-6 text-lg font-bold text-white"
      >
        পিন বন্ধ করুন
      </button>
      <button
        type="button"
        onClick={onBack}
        className="min-h-12 text-lg font-semibold text-ink2"
      >
        ফিরে যান
      </button>
    </main>
  );
}
