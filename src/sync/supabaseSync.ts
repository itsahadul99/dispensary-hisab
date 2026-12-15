import {
  supabaseSyncConfig,
  type SupabaseSyncConfig,
  type SyncEventRecord,
} from "./eventLedger";

/**
 * Optional Supabase sync adapter — OFF by default.
 *
 * No keys are bundled with the app and none are invented here. Online sync
 * only becomes possible when the shop owner/developer provides, at build
 * time, VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY for their own Supabase
 * project (see README "Supabase sync (optional)" for the table + RLS setup
 * they must create first). Until then the app is export/import only and
 * this module performs no network calls at all.
 */

export function currentSupabaseConfig(): SupabaseSyncConfig {
  return supabaseSyncConfig({
    VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL as
      | string
      | undefined,
    VITE_SUPABASE_ANON_KEY: import.meta.env.VITE_SUPABASE_ANON_KEY as
      | string
      | undefined,
  });
}

export interface SupabasePushResult {
  pushed: number;
  skippedReasonBangla: string | null;
}

/**
 * Push pending events to the owner's Supabase `sync_events` table.
 * Event ids are the primary key and inserts ignore conflicts, so pushing
 * the same events twice duplicates nothing. Without keys this is a no-op.
 */
export async function pushPendingEvents(
  events: SyncEventRecord[],
  fetchFn: typeof fetch = fetch,
): Promise<SupabasePushResult> {
  const config = currentSupabaseConfig();
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (!config.enabled || !config.url || !anonKey) {
    return { pushed: 0, skippedReasonBangla: config.reasonBangla };
  }
  const pending = events.filter((e) => e.syncStatus === "pending");
  if (pending.length === 0) return { pushed: 0, skippedReasonBangla: null };
  const response = await fetchFn(`${config.url}/rest/v1/sync_events`, {
    method: "POST",
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${anonKey}`,
      "Content-Type": "application/json",
      Prefer: "resolution=ignore-duplicates",
    },
    body: JSON.stringify(
      pending.map((e) => ({
        id: e.id,
        device_id: e.deviceId,
        type: e.type,
        entity_type: e.entityType,
        entity_id: e.entityId,
        payload: e.payload,
        created_at: e.createdAt,
      })),
    ),
  });
  if (!response.ok) {
    throw new Error(
      "অনলাইন সিঙ্ক হয়নি — ইন্টারনেট/সার্ভার দেখে আবার চেষ্টা করুন। ডাটা এই ডিভাইসে নিরাপদ আছে",
    );
  }
  return { pushed: pending.length, skippedReasonBangla: null };
}
