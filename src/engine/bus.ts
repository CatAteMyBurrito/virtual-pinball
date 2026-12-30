// Messages between the playfield window (owns the state) and the score window (draws only).
export type Message<S> =
  | { type: 'hello' }
  | { type: 'state'; state: S & { rev: number } }
  | { type: 'stats'; fps: FpsStats };

export interface FpsStats {
  fps: number;
  /** Longest gap between two pictures, in milliseconds. */
  worstMs: number;
}

export interface Bus<S> {
  send(msg: Message<S>): void;
  onMessage(fn: (msg: Message<S>) => void): void;
}

/** Electron relays messages; a plain browser uses BroadcastChannel with the same format. */
export function createBus<S>(): Bus<S> {
  const cab = window.cabinet;
  if (cab) {
    return { send: (m) => cab.send(m), onMessage: (fn) => cab.onMessage((m) => fn(m as Message<S>)) };
  }
  const ch = new BroadcastChannel('virtual-pinball');
  return {
    send: (m) => ch.postMessage(m),
    onMessage: (fn) => ch.addEventListener('message', (e) => fn(e.data as Message<S>)),
  };
}
