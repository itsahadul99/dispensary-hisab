/**
 * Thin platform layer: Capacitor (Android) vs plain browser/PWA.
 * Native plugins are imported lazily so the web build never depends on them.
 */

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
}

export function isNativeApp(): boolean {
  const cap = (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

export type PersistResult = "granted" | "denied" | "unsupported";

/**
 * Ask the browser not to evict shop data under storage pressure.
 * Without this Chrome may delete IndexedDB for a rarely-opened PWA.
 */
export async function requestPersistentStorage(): Promise<PersistResult> {
  const storage = navigator.storage;
  if (!storage?.persist) return "unsupported";
  try {
    if (storage.persisted && (await storage.persisted())) return "granted";
    return (await storage.persist()) ? "granted" : "denied";
  } catch {
    return "denied";
  }
}

export async function isStoragePersistent(): Promise<boolean | null> {
  const storage = navigator.storage;
  if (!storage?.persisted) return null;
  try {
    return await storage.persisted();
  } catch {
    return null;
  }
}

export type ShareOutcome = "shared" | "downloaded" | "cancelled";

function triggerDownload(filename: string, text: string, mime: string) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Save a text file somewhere the owner can keep it. On Android a WebView
 * "download" is unreliable, so write to the cache and open the share
 * sheet (WhatsApp / Drive / Files). In a browser, use the Web Share API
 * with a file when available, otherwise a normal download.
 */
export async function saveOrShareFile(
  filename: string,
  text: string,
  mime: string,
  shareTitle: string,
): Promise<ShareOutcome> {
  if (isNativeApp()) {
    try {
      const [{ Filesystem, Directory, Encoding }, { Share }] =
        await Promise.all([
          import("@capacitor/filesystem"),
          import("@capacitor/share"),
        ]);
      const written = await Filesystem.writeFile({
        path: filename,
        data: text,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
      });
      await Share.share({
        title: shareTitle,
        dialogTitle: shareTitle,
        url: written.uri,
      });
      return "shared";
    } catch (error) {
      if (isCancel(error)) return "cancelled";
      // fall through to the browser path as a last resort
    }
  }
  try {
    const file = new File([text], filename, { type: mime });
    if (navigator.canShare?.({ files: [file] }) && navigator.share) {
      await navigator.share({ files: [file], title: shareTitle });
      return "shared";
    }
  } catch (error) {
    if (isCancel(error)) return "cancelled";
  }
  triggerDownload(filename, text, mime);
  return "downloaded";
}

function isCancel(error: unknown): boolean {
  const message =
    error instanceof Error ? `${error.name} ${error.message}` : String(error);
  return /abort|cancel|dismiss/i.test(message);
}

/**
 * Android hardware back button. `handler` returns true when it handled
 * the press (e.g. went to the previous screen); otherwise the app
 * minimizes instead of closing mid-work. Returns an unsubscribe function.
 */
export function registerBackButton(
  handler: () => boolean,
): () => void {
  if (!isNativeApp()) return () => undefined;
  let remove: (() => void) | null = null;
  let cancelled = false;
  void import("@capacitor/app").then(({ App }) =>
    App.addListener("backButton", () => {
      if (!handler()) void App.minimizeApp();
    }).then((handle) => {
      if (cancelled) void handle.remove();
      else remove = () => void handle.remove();
    }),
  );
  return () => {
    cancelled = true;
    remove?.();
  };
}
