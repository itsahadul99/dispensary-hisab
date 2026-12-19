import { useRef, useState } from "react";
import { useEscape } from "../ui/useEscape";
import { ModalPortal } from "../ui/ModalPortal";
import { Camera, ImagePlus, Trash2 } from "lucide-react";

/** Downscale a memo photo so IndexedDB/backup stay small (~1280px JPEG). */
export async function fileToMemoDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("ছবি পড়া যাচ্ছে না");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.8);
}

export function MemoPhotoField({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (dataUrl: string | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [full, setFull] = useState(false);
  useEscape(full, () => setFull(false));

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      onChange(await fileToMemoDataUrl(file));
    } catch {
      setError("ছবি পড়া যাচ্ছে না — আবার তুলুন");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <span className="mb-1 block text-base font-semibold text-ink2">
        মেমোর ছবি (ঐচ্ছিক — না থাকলেও সেভ হবে)
      </span>
      <span className="mb-2 block text-base text-ink3">
        ছবি এই ডিভাইসেই ছোট করে রাখা হয়; পরে সরবরাহকারীর ইতিহাসে দেখা যাবে।
      </span>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          void handleFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <input
        ref={galleryRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          void handleFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {value ? (
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => setFull(true)}>
            <img
              src={value}
              alt="মেমোর ছবি"
              className="h-20 w-20 rounded-xl border border-line object-cover"
            />
          </button>
          <button
            type="button"
            onClick={() => onChange(null)}
            className="flex min-h-12 items-center gap-2 rounded-xl border border-line bg-raised px-4 font-bold text-dangerink"
          >
            <Trash2 size={18} /> ছবি বাদ দিন
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            className="flex min-h-14 items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line bg-raised px-4 text-lg font-bold text-ink2 disabled:opacity-40"
          >
            <Camera size={20} /> {busy ? "ছবি নেওয়া হচ্ছে…" : "মেমোর ছবি তুলুন"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => galleryRef.current?.click()}
            className="flex min-h-14 items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line bg-raised px-4 text-lg font-bold text-ink2 disabled:opacity-40"
          >
            <ImagePlus size={20} /> গ্যালারি থেকে ছবি
          </button>
        </div>
      )}
      {error && <p className="mt-1 font-semibold text-dangerink">{error}</p>}
      {full && value && (
        <ModalPortal>
        <button
          type="button"
          onClick={() => setFull(false)}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 p-4"
          aria-label="ছবি বন্ধ করুন"
        >
          <img src={value} alt="মেমোর ছবি বড়" className="max-h-full max-w-full rounded-xl" />
        </button>
        </ModalPortal>
      )}
    </div>
  );
}
