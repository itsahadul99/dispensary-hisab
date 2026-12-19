import { useState } from "react";
import { addProduct } from "../../db/repositories";
import { takaToPaisa } from "../../domain/money";
import type { Product } from "../../domain/types";

const inputCls =
  "min-h-14 w-full rounded-xl border-2 border-line bg-card px-4 text-lg font-semibold";
const labelCls = "text-base font-bold text-ink2";

/**
 * Quick add when search finds nothing: name (prefilled from the search),
 * pieces per strip and strip MRP are enough to keep selling/buying;
 * details can be corrected later from the stock screen.
 */
export function AddMedicineMini({
  initialName,
  onCreated,
}: {
  initialName: string;
  onCreated: (product: Product) => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(initialName);
  const [pieces, setPieces] = useState("10");
  const [mrp, setMrp] = useState("");
  const [errorText, setErrorText] = useState("");

  if (!open) {
    return (
      <div className="rounded-2xl bg-card p-5 text-center">
        <p className="font-bold">ওষুধ পাওয়া যায়নি</p>
        <button
          type="button"
          onClick={() => {
            setName(initialName);
            setOpen(true);
          }}
          className="mt-3 min-h-12 rounded-xl bg-accent px-5 font-bold text-white"
        >
          এই নামে নতুন ওষুধ যোগ করুন
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-2xl border-2 border-accent bg-card p-4">
      <h3 className="text-lg font-bold">নতুন ওষুধ যোগ করুন</h3>
      <label className={labelCls}>
        ওষুধের নাম
        <input
          className={inputCls}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className={labelCls}>
          প্রতি স্ট্রিপে পিস
          <input
            type="number"
            min="1"
            className={inputCls}
            value={pieces}
            onChange={(e) => setPieces(e.target.value)}
          />
        </label>
        <label className={labelCls}>
          স্ট্রিপের দাম (টাকা)
          <input
            inputMode="decimal"
            className={inputCls}
            placeholder="120"
            value={mrp}
            onChange={(e) => setMrp(e.target.value)}
          />
        </label>
      </div>
      <p className="text-base font-semibold text-ink2">
        বাকি তথ্য (জেনেরিক, মেয়াদ, স্টক) পরে স্টক স্ক্রিন থেকে ঠিক করা যাবে।
      </p>
      {errorText ? (
        <p className="rounded-xl bg-dangerbg p-3 font-bold text-dangerink">
          {errorText}
        </p>
      ) : null}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => {
            const piecesNum = Math.max(1, Number(pieces) || 1);
            let mrpPaisa = 0;
            try {
              mrpPaisa = Math.max(0, takaToPaisa(mrp || "0"));
            } catch {
              mrpPaisa = 0;
            }
            void addProduct({
              brandName: name,
              genericName: "",
              strength: "",
              dosageForm: "Tablet",
              company: "",
              piecesPerStrip: piecesNum,
              stripsPerBox: 10,
              mrpPerStripPaisa: piecesNum > 1 ? mrpPaisa : null,
              mrpPerBaseUnitPaisa:
                piecesNum > 1 ? Math.round(mrpPaisa / piecesNum) : mrpPaisa,
              aliases: [],
            })
              .then((product) => {
                setOpen(false);
                setName("");
                setPieces("10");
                setMrp("");
                setErrorText("");
                onCreated(product);
              })
              .catch((e) =>
                setErrorText(
                  e instanceof Error ? e.message : "যোগ হয়নি",
                ),
              );
          }}
          className="min-h-14 flex-1 rounded-xl bg-accent px-5 text-lg font-bold text-white"
        >
          যোগ করুন
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="min-h-14 rounded-xl border-2 border-line bg-card px-5 font-bold"
        >
          বাদ দিন
        </button>
      </div>
    </div>
  );
}
