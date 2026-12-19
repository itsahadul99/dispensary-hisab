/** Wrong phone clock detection (spec 17). Business date comes from the
 * device clock, so a clock that jumps backward corrupts day-close. */

export const CLOCK_BACK_TOLERANCE_MS = 10 * 60 * 1000;

export interface ClockCheck {
  suspicious: boolean;
  messageBangla: string;
}

/**
 * `lastSeenIso` is the latest time this device has ever recorded (heartbeat
 * or newest ledger row). If "now" is meaningfully earlier, the clock moved
 * backward.
 */
export function checkClock(lastSeenIso: string | null, now: Date): ClockCheck {
  if (!lastSeenIso) return { suspicious: false, messageBangla: "" };
  const last = Date.parse(lastSeenIso);
  if (Number.isNaN(last)) return { suspicious: false, messageBangla: "" };
  const behind = last - now.getTime();
  if (behind <= CLOCK_BACK_TOLERANCE_MS) {
    return { suspicious: false, messageBangla: "" };
  }
  const sameDay =
    new Date(last).toDateString() === now.toDateString();
  return {
    suspicious: true,
    messageBangla: sameDay
      ? "ফোনের সময় আগের চেয়ে পিছনে চলে গেছে। সময় ঠিক না হলে হিসাব ও দিন-শেষ ভুল হবে।"
      : "ফোনের তারিখ পিছনে চলে গেছে! তারিখ ঠিক না করলে আজকের হিসাব ও দিন-শেষ ভুল হবে।",
  };
}

/** Never move the heartbeat backward. */
export function nextHeartbeat(
  previousIso: string | null,
  now: Date,
): string {
  const prev = previousIso ? Date.parse(previousIso) : NaN;
  return Number.isNaN(prev) || prev < now.getTime()
    ? now.toISOString()
    : (previousIso as string);
}
