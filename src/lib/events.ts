type Listener = () => void;

const listeners = new Set<Listener>();

/** Screens subscribe to learn that medicines, stock or dose logs changed. */
export function onDataChanged(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifyDataChanged(): void {
  for (const l of listeners) l();
}
