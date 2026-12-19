import { useRef, useState } from "react";
import { FileUp } from "lucide-react";
import { importCatalogRows } from "../../db/catalogService";
import { db } from "../../db/database";
import {
  CATALOG_COLUMNS,
  CATALOG_TEMPLATE_CSV,
  previewCatalogCsv,
  type CatalogPreview,
} from "../../domain/catalogImport";
import { downloadTextFile } from "../../db/backupService";

const btnCls =
  "min-h-12 rounded-xl px-5 font-bold transition-colors active:scale-[0.98] disabled:opacity-40";

/** Catalog CSV import with a preview before anything is saved (spec 12.3). */
export function CatalogImportCard() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<CatalogPreview | null>(null);
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function onFile(file: File) {
    setError("");
    setMessage("");
    try {
      const text = await file.text();
      const existing = await db.products.toArray();
      setFileName(file.name);
      setPreview(previewCatalogCsv(text, existing));
    } catch {
      setPreview(null);
      setError("ফাইলটি পড়া যায়নি");
    }
  }

  async function save() {
    if (!preview || preview.valid.length === 0) return;
    setBusy(true);
    setError("");
    try {
      const count = await importCatalogRows(preview.valid);
      setMessage(`${count}টি ওষুধ যোগ হয়েছে। সেগুলোর স্টক এখন ০ — কেনা বা শুরুর স্টক দিন।`);
      setPreview(null);
    } catch {
      setError("সেভ হয়নি — কিছুই যোগ হয়নি, আবার চেষ্টা করুন");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-2xl border border-line bg-card p-4">
      <h3 className="flex items-center gap-2 text-lg font-bold">
        <FileUp className="h-6 w-6 text-accentdark" aria-hidden="true" />
        ওষুধের তালিকা Excel ফাইল থেকে যোগ করুন
      </h3>
      <p className="text-base text-ink2">
        অনেক ওষুধ একসাথে যোগ করতে। সেভ করার আগে প্রিভিউ দেখাবে। ফাইলের দাম শুধু
        আন্দাজ — ব্যাচের গায়ে ছাপা দামই আসল। কলাম: {CATALOG_COLUMNS.join(", ")}
      </p>
      {message ? (
        <p className="rounded-xl bg-accentsoft p-3 font-bold text-accentdark">{message}</p>
      ) : null}
      {error ? (
        <p role="alert" className="rounded-xl bg-dangerbg p-3 font-bold text-dangerink">
          {error}
        </p>
      ) : null}
      <input
        ref={fileRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void onFile(file);
        }}
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className={`${btnCls} bg-accent text-white`}
        >
          তালিকার ফাইল বেছে নিন
        </button>
        <button
          type="button"
          onClick={() =>
            downloadTextFile(
              "medicine-catalog-template.csv",
              CATALOG_TEMPLATE_CSV,
              "text/csv;charset=utf-8",
            )
          }
          className={`${btnCls} border border-line bg-card`}
        >
          নমুনা ফাইল নামান
        </button>
      </div>
      {preview ? (
        <div className="space-y-2 rounded-xl bg-raised p-3">
          <p className="font-bold">{fileName}</p>
          <p className="text-lg font-bold text-accentdark">
            যোগ হবে: {preview.valid.length}টি
          </p>
          {preview.duplicates.length > 0 ? (
            <p className="font-semibold text-warnink">
              আগেই আছে (বাদ): {preview.duplicates.length}টি
            </p>
          ) : null}
          {preview.errors.length > 0 ? (
            <div className="rounded-lg bg-dangerbg p-2">
              <p className="font-bold text-dangerink">
                ভুল লাইন (বাদ): {preview.errors.length}টি
              </p>
              <ul className="mt-1 max-h-40 list-disc overflow-auto pl-5 text-base text-dangerink">
                {preview.errors.slice(0, 50).map((e, i) => (
                  <li key={i}>
                    {e.rowNumber > 0 ? `লাইন ${e.rowNumber}: ` : ""}
                    {e.messageBangla}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy || preview.valid.length === 0}
              onClick={() => void save()}
              className={`${btnCls} bg-accent text-white`}
            >
              {preview.valid.length}টি ওষুধ সেভ করুন
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setPreview(null)}
              className={`${btnCls} border border-line bg-card`}
            >
              বাতিল
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
