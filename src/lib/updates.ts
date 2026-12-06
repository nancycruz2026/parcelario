type Refresh = () => void;

const listeners = new Set<(refresh: Refresh) => void>();
let pending: Refresh | null = null;

export function subscribeUpdate(listener: (refresh: Refresh) => void): () => void {
  listeners.add(listener);
  if (pending) listener(pending);
  return () => listeners.delete(listener);
}

export function publishUpdate(refresh: Refresh): void {
  pending = refresh;
  for (const listener of listeners) listener(refresh);
}
