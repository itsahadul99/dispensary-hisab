import { useState } from "react";
import { Printer } from "lucide-react";
import type { SaleItemRecord, SaleRecord } from "../../db/database";
import {
  PAPERS,
  getReceiptPrefs,
  saveReceiptPrefs,
  type PaperKind,
  type TextSize,
} from "../../platform/receiptPrefs";
import { ReceiptPrint } from "../sale/ReceiptPrint";
import { Button } from "../../ui/Button";

const SIZES: { key: TextSize; label: string }[] = [
  { key: "normal", label: "মাঝারি" },
  { key: "large", label: "বড়" },
  { key: "xlarge", label: "আরো বড়" },
];

const NOW = new Date().toISOString();
const SAMPLE_SALE: SaleRecord = {
  id: "sample-000000",
  businessDate: NOW.slice(0, 10),
  subtotalPaisa: 15000,
  discountPaisa: 500,
  roundingAdjustmentPaisa: 0,
  totalPaisa: 14500,
  cashReceivedPaisa: 20000,
  changePaisa: 5500,
  bakiPaisa: 0,
  bakiName: null,
  prescriptionReference: null,
  status: "completed",
  receiptNo: 1,
  stockMismatch: false,
  deviceId: "sample",
  createdAt: NOW,
  updatedAt: NOW,
};
const SAMPLE_ITEMS: SaleItemRecord[] = [
  { id: "i1", saleId: "sample-000000", productId: "p", batchId: null, productNameSnapshot: "Napa 500 mg", quantityBaseUnits: 10, soldAs: "piece", unitPricePaisa: 120, lineTotalPaisa: 1200, costTotalPaisa: null },
  { id: "i2", saleId: "sample-000000", productId: "p", batchId: null, productNameSnapshot: "Seclo 20 mg", quantityBaseUnits: 14, soldAs: "piece", unitPricePaisa: 986, lineTotalPaisa: 13800, costTotalPaisa: null },
];

/** Paper + text size for the printed receipt, with a test print. */
export function ReceiptSettings() {
  const [prefs, setPrefs] = useState(getReceiptPrefs());

  function update(next: Partial<typeof prefs>) {
    const merged = { ...prefs, ...next };
    saveReceiptPrefs(merged);
    setPrefs(merged);
  }

  return (
    <div className="space-y-4">
      <div>
        <p className="mb-2 text-lg font-bold">কোন কাগজে প্রিন্ট করেন?</p>
        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(PAPERS) as PaperKind[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => update({ paper: key })}
              className={`min-h-14 rounded-xl border-2 px-3 text-base font-bold ${
                prefs.paper === key
                  ? "border-accent bg-accent text-white"
                  : "border-line bg-card text-ink"
              }`}
            >
              {PAPERS[key].label}
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-2 text-lg font-bold">লেখার সাইজ</p>
        <div className="grid grid-cols-3 gap-2">
          {SIZES.map((size) => (
            <button
              key={size.key}
              type="button"
              onClick={() => update({ size: size.key })}
              className={`min-h-14 rounded-xl border-2 px-3 text-base font-bold ${
                prefs.size === size.key
                  ? "border-accent bg-accent text-white"
                  : "border-line bg-card text-ink"
              }`}
            >
              {size.label}
            </button>
          ))}
        </div>
      </div>
      <Button
        variant="primary"
        size="lg"
        full
        icon={<Printer className="h-6 w-6" aria-hidden="true" />}
        onClick={() => window.print()}
      >
        টেস্ট রসিদ প্রিন্ট করুন
      </Button>
      <p className="text-base text-ink2">
        প্রিন্ট বক্সে Scale 100% রাখলে সাইজ ঠিক আসে।
      </p>
      <ReceiptPrint sale={SAMPLE_SALE} items={SAMPLE_ITEMS} />
    </div>
  );
}
