const pending = new Set<() => Promise<boolean>>();

export function registerPendingEdits(flush: () => Promise<boolean>) {
  pending.add(flush);
  return () => pending.delete(flush);
}

export async function flushPendingEdits() {
  const results = await Promise.all([...pending].map((flush) => flush()));
  return results.every(Boolean);
}
