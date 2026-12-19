import {
  isValidPin,
  lockoutSeconds,
  normalizeRecoveryAnswer,
} from "../domain/pinLock";

/**
 * PIN storage. Kept in localStorage (per device), NOT in the database, so
 * the hash never travels inside backup files and a restore on a new phone
 * does not lock the owner out. This is a counter privacy lock, not
 * encryption: the shop data itself is not encrypted at rest.
 */
const KEY = "hisab.pin.v1";
const FAILS = "hisab.pin.fails";
const UNTIL = "hisab.pin.until";
const HIDE = "hisab.pin.hideSensitive";
const AUTOLOCK = "hisab.pin.autolockMinutes";
const MANUAL_LOCK = "hisab.pin.manualLock";
const ITERATIONS = 100_000;

interface StoredPin {
  salt: string;
  hash: string;
}

function toHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function derive(pin: string, salt: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error("PIN_UNSUPPORTED");
  const enc = new TextEncoder();
  const key = await subtle.importKey("raw", enc.encode(pin), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await subtle.deriveBits(
    { name: "PBKDF2", salt: enc.encode(salt), iterations: ITERATIONS, hash: "SHA-256" },
    key,
    256,
  );
  return toHex(new Uint8Array(bits));
}

export function pinSupported(): boolean {
  return Boolean(globalThis.crypto?.subtle);
}

export function isPinEnabled(): boolean {
  return Boolean(localStorage.getItem(KEY));
}

export async function setPin(pin: string): Promise<void> {
  if (!isValidPin(pin)) throw new Error("INVALID_PIN");
  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  const salt = toHex(saltBytes);
  const stored: StoredPin = { salt, hash: await derive(pin, salt) };
  localStorage.setItem(KEY, JSON.stringify(stored));
  resetFailures();
}

export function clearPin(): void {
  localStorage.removeItem(KEY);
  localStorage.removeItem(HIDE);
  localStorage.removeItem(MANUAL_LOCK);
  resetFailures();
}

/**
 * Manual lock ("লক করুন / Logout"). Persisted in localStorage so the lock
 * survives a reload — unlike the session unlock, which only skips the
 * PIN on refresh. Cleared on successful unlock.
 */
export function setManualLock(): void {
  localStorage.setItem(MANUAL_LOCK, "1");
}
export function clearManualLock(): void {
  localStorage.removeItem(MANUAL_LOCK);
}
export function isManuallyLocked(): boolean {
  return localStorage.getItem(MANUAL_LOCK) === "1";
}

export type PinCheck =
  | { ok: true }
  | { ok: false; reason: "wrong"; failedAttempts: number; waitSeconds: number }
  | { ok: false; reason: "locked_out"; waitSeconds: number };

export function lockoutRemainingSeconds(now = Date.now()): number {
  const until = Number(localStorage.getItem(UNTIL) ?? 0);
  return until > now ? Math.ceil((until - now) / 1000) : 0;
}

export async function verifyPin(pin: string): Promise<PinCheck> {
  const wait = lockoutRemainingSeconds();
  if (wait > 0) return { ok: false, reason: "locked_out", waitSeconds: wait };
  const raw = localStorage.getItem(KEY);
  if (!raw) return { ok: true };
  const stored = JSON.parse(raw) as StoredPin;
  const hash = await derive(pin, stored.salt);
  if (hash === stored.hash) {
    resetFailures();
    return { ok: true };
  }
  const fails = Number(localStorage.getItem(FAILS) ?? 0) + 1;
  localStorage.setItem(FAILS, String(fails));
  const waitSeconds = lockoutSeconds(fails);
  if (waitSeconds > 0) {
    localStorage.setItem(UNTIL, String(Date.now() + waitSeconds * 1000));
  }
  return { ok: false, reason: "wrong", failedAttempts: fails, waitSeconds };
}

export function failedAttempts(): number {
  return Number(localStorage.getItem(FAILS) ?? 0);
}

function resetFailures() {
  localStorage.removeItem(FAILS);
  localStorage.removeItem(UNTIL);
}

/**
 * Forgot-PIN recovery: the owner types the shop name saved in Settings.
 * Weak by design (it is a privacy lock for the counter), and honest about
 * it. Setting a shop name is therefore required before enabling a PIN.
 */
export function recoverWithShopName(
  typed: string,
  savedShopName: string | null,
): boolean {
  const saved = normalizeRecoveryAnswer(savedShopName ?? "");
  if (!saved) return false;
  if (normalizeRecoveryAnswer(typed) !== saved) return false;
  clearPin();
  return true;
}

export function getHideSensitive(): boolean {
  return localStorage.getItem(HIDE) === "1";
}
export function setHideSensitive(value: boolean): void {
  if (value) localStorage.setItem(HIDE, "1");
  else localStorage.removeItem(HIDE);
}

export function getAutoLockMinutes(): number {
  const raw = localStorage.getItem(AUTOLOCK);
  return raw === null ? 5 : Number(raw);
}
export function setAutoLockMinutes(minutes: number): void {
  localStorage.setItem(AUTOLOCK, String(minutes));
}
