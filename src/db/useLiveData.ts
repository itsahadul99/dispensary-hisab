import { liveQuery } from 'dexie';
import { useEffect, useState } from 'react';

export function useLiveData<T>(query: () => Promise<T>, deps: unknown[] = []): { data: T | null; error: string | null } {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const sub = liveQuery(query).subscribe({
      next: (value) => { setData(value); setError(null); },
      error: (err) => setError(err instanceof Error ? err.message : 'ডাটা লোড হয়নি'),
    });
    return () => sub.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { data, error };
}
