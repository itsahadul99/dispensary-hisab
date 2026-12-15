import { useState, type ReactNode } from "react";
import type { StockRow } from "../db/repositories";
import { MedicineEditPanel } from "./MedicineEditPanel";

export interface MedicineEditTarget {
  productId: string;
  batchId?: string;
}

/**
 * One wiring for "edit this medicine" on any screen:
 *
 *   const editor = useMedicineEditor();
 *   <ProductStockCard row={row} onEdit={() => editor.open(row.product.id)} />
 *   {editor.messageBanner}
 *   {editor.sheet(rows)}
 *
 * The panel is the same MedicineEditPanel everywhere; after save the
 * live query refreshes the list in place and a saved message shows.
 */
export function useMedicineEditor() {
  const [target, setTarget] = useState<MedicineEditTarget | null>(null);
  const [message, setMessage] = useState("");

  const open = (productId: string, batchId?: string) => {
    setMessage("");
    setTarget({ productId, batchId });
  };
  const close = () => setTarget(null);

  const messageBanner: ReactNode = message ? (
    <p className="rounded-xl bg-accentsoft p-3 font-bold text-accentdark">
      {message}
    </p>
  ) : null;

  const sheet = (rows: StockRow[] | null | undefined): ReactNode => {
    if (!target) return null;
    const row = (rows ?? []).find((r) => r.product.id === target.productId);
    if (!row) return null;
    return (
      <MedicineEditPanel
        key={`${row.product.id}-${target.batchId ?? ""}`}
        row={row}
        initialBatchId={target.batchId}
        onClose={close}
        onSaved={setMessage}
      />
    );
  };

  return { target, open, close, message, setMessage, messageBanner, sheet };
}
