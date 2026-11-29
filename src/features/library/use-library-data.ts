import { liveQuery } from 'dexie';
import { useEffect, useState } from 'react';

export function useLibraryData<T>(read: () => Promise<T>) {
  const [result, setResult] = useState<{
    read: typeof read;
    data?: T;
    failed?: boolean;
  }>();
  useEffect(() => {
    const subscription = liveQuery(read).subscribe({
      next: (data) => setResult({ read, data }),
      error: () => setResult({ read, failed: true }),
    });
    return () => subscription.unsubscribe();
  }, [read]);

  return result?.read === read ? result : undefined;
}
