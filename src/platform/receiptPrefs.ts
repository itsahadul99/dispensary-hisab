/** Receipt paper and text size, remembered on this device. */
export type PaperKind = "thermal80" | "thermal58" | "a5" | "a4";
export type TextSize = "normal" | "large" | "xlarge";

export interface ReceiptPrefs {
  paper: PaperKind;
  size: TextSize;
}

const KEY = "hisab.receipt";
const DEFAULTS: ReceiptPrefs = { paper: "thermal80", size: "large" };

export function getReceiptPrefs(): ReceiptPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    const paper = ["thermal80", "thermal58", "a5", "a4"].includes(raw?.paper)
      ? raw.paper
      : DEFAULTS.paper;
    const size = ["normal", "large", "xlarge"].includes(raw?.size)
      ? raw.size
      : DEFAULTS.size;
    return { paper, size };
  } catch {
    return DEFAULTS;
  }
}

export function saveReceiptPrefs(prefs: ReceiptPrefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    /* private mode: the default is used */
  }
}

interface PaperSpec {
  /** CSS @page size */
  page: string;
  /** printable width of the receipt block */
  width: string;
  /** base text size in px at "normal" */
  basePx: number;
}

export const PAPERS: Record<PaperKind, PaperSpec & { label: string }> = {
  thermal80: { label: "থার্মাল ৮০ মিমি", page: "80mm auto", width: "74mm", basePx: 14 },
  thermal58: { label: "থার্মাল ৫৮ মিমি", page: "58mm auto", width: "52mm", basePx: 12 },
  a5: { label: "A5 কাগজ", page: "A5", width: "130mm", basePx: 17 },
  a4: { label: "A4 কাগজ", page: "A4", width: "180mm", basePx: 20 },
};

export const SIZE_FACTOR: Record<TextSize, number> = {
  normal: 1,
  large: 1.2,
  xlarge: 1.4,
};
