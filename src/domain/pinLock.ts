/** App-lock rules (pure; storage and hashing live in platform/pinStore). */

export const PIN_LENGTH = 4;
export const MAX_FREE_ATTEMPTS = 3;

export function isValidPin(pin: string): boolean {
  return new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin);
}

/** Obvious PINs that a customer glancing at the phone would try first. */
export function isWeakPin(pin: string): boolean {
  if (!isValidPin(pin)) return true;
  if (/^(\d)\1+$/.test(pin)) return true;
  return ["1234", "4321", "0123", "1212", "2580"].includes(pin);
}

/** Seconds to wait after `failedAttempts` wrong tries in a row. */
export function lockoutSeconds(failedAttempts: number): number {
  if (failedAttempts < MAX_FREE_ATTEMPTS) return 0;
  const step = failedAttempts - MAX_FREE_ATTEMPTS; // 0,1,2...
  return Math.min(300, 15 * 2 ** step);
}

export function shouldAutoLock(
  hiddenSinceMs: number | null,
  nowMs: number,
  timeoutMinutes: number,
): boolean {
  if (hiddenSinceMs === null || timeoutMinutes <= 0) return false;
  return nowMs - hiddenSinceMs >= timeoutMinutes * 60 * 1000;
}

export function normalizeRecoveryAnswer(text: string): string {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}
