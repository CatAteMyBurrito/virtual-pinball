// Buttons arrive as "signals" (plain strings), either from a keyboard encoder or a gamepad.
// Examples: "key:ShiftLeft", "pad:USB Gamepad#0:b3", "pad:USB Gamepad#0:a1+"

export const ACTIONS = [
  { id: 'flipperL', label: 'Flipper links', where: 'Linke Seite, erste Taste', optional: false },
  { id: 'flipperR', label: 'Flipper rechts', where: 'Rechte Seite, erste Taste', optional: false },
  { id: 'magnetL', label: 'Magnet links', where: 'Linke Seite, zweite Taste', optional: true },
  { id: 'magnetR', label: 'Magnet rechts', where: 'Rechte Seite, zweite Taste', optional: true },
  { id: 'nudgeL', label: 'Rütteln links', where: 'Vorne links, gelb', optional: true },
  { id: 'nudgeR', label: 'Rütteln rechts', where: 'Vorne rechts, gelb', optional: true },
  { id: 'plunger', label: 'Abschuss', where: 'Vorne rechts, grün', optional: false },
  { id: 'coin', label: 'COIN', where: 'Vorne rechts, weiß mit COIN', optional: true },
  { id: 'player', label: 'Männchen', where: 'Vorne rechts, weiß mit Männchen', optional: true },
] as const;

export type Action = (typeof ACTIONS)[number]['id'];
export type Bindings = Partial<Record<Action, string>>;
export interface SignalEvent { signal: string; down: boolean }

/** Service keys for a normal keyboard. They can never be assigned to a button. */
export const SERVICE_KEYS = ['key:F2', 'key:F3', 'key:F4', 'key:F8', 'key:F9', 'key:F10'];

export function describeSignal(signal: string | undefined): string {
  if (!signal) return 'nicht belegt';
  if (signal.startsWith('key:')) return `Tastatur: ${signal.slice(4)}`;
  const m = /^pad:(.*)#(\d+):(?:b(\d+)|a(\d+)([+-]))$/.exec(signal);
  if (!m) return signal;
  const pad = `Gamepad ${Number(m[2]) + 1}`;
  return m[3] !== undefined ? `${pad}: Taste ${m[3]}` : `${pad}: Achse ${m[4]}${m[5]}`;
}

export function actionFor(bindings: Bindings, signal: string): Action | null {
  for (const a of ACTIONS) if (bindings[a.id] === signal) return a.id;
  return null;
}

export function setupComplete(bindings: Bindings): boolean {
  return ACTIONS.every((a) => a.optional || bindings[a.id] !== undefined);
}

export interface PadLike {
  id: string;
  connected: boolean;
  buttons: readonly { pressed: boolean }[];
  axes: readonly number[];
}

const AXIS_ON = 0.6;
const AXIS_OFF = 0.4;

/** Turns gamepad snapshots into press and release events. */
export class PadScanner {
  private down = new Set<string>();
  private rest = new Map<string, number[]>();
  /** Connected gamepads by stable name. */
  names: string[] = [];

  scan(pads: readonly (PadLike | null)[]): SignalEvent[] {
    const now = new Set<string>();
    const count = new Map<string, number>();
    this.names = [];
    for (const pad of pads) {
      if (!pad?.connected) continue;
      // Two identical encoders are common, so number equal names.
      const n = count.get(pad.id) ?? 0;
      count.set(pad.id, n + 1);
      const name = `pad:${pad.id}#${n}`;
      this.names.push(name);
      pad.buttons.forEach((b, i) => { if (b.pressed) now.add(`${name}:b${i}`); });
      // Some encoders rest at -1 or 1, so compare with the first value seen.
      let rest = this.rest.get(name);
      if (!rest || rest.length !== pad.axes.length) this.rest.set(name, (rest = [...pad.axes]));
      pad.axes.forEach((v, i) => {
        const d = v - rest[i];
        for (const [sign, value] of [['+', d], ['-', -d]] as const) {
          const s = `${name}:a${i}${sign}`;
          if (value > (this.down.has(s) ? AXIS_OFF : AXIS_ON)) now.add(s);
        }
      });
    }
    for (const name of this.rest.keys()) if (!this.names.includes(name)) this.rest.delete(name);
    const events: SignalEvent[] = [];
    for (const s of this.down) if (!now.has(s)) events.push({ signal: s, down: false });
    for (const s of now) if (!this.down.has(s)) events.push({ signal: s, down: true });
    this.down = now;
    return events;
  }
}

/** True if a bound button belongs to a gamepad that is no longer connected. */
export function padMissing(bindings: Bindings, names: readonly string[]): boolean {
  return Object.values(bindings).some(
    (s) => s.startsWith('pad:') && !names.includes(s.slice(0, s.lastIndexOf(':'))),
  );
}

/** Reads keyboard and gamepads. Gamepads are polled every 4 ms, faster than the picture. */
export class InputSource {
  readonly scanner = new PadScanner();
  private keys = new Set<string>();
  private lastPoll = performance.now();
  /** Longest gap between two gamepad polls since the last read. */
  worstPollMs = 0;

  /** The second value is the exact time of the press, on the clock of performance.now(). */
  constructor(private emit: (e: SignalEvent, time: number) => void) {
    window.addEventListener('keydown', (e) => {
      e.preventDefault();
      const signal = `key:${e.code || e.key}`;
      if (e.repeat || this.keys.has(signal)) return;
      this.keys.add(signal);
      emit({ signal, down: true }, e.timeStamp);
    });
    window.addEventListener('keyup', (e) => {
      e.preventDefault();
      const signal = `key:${e.code || e.key}`;
      if (this.keys.delete(signal)) emit({ signal, down: false }, e.timeStamp);
    });
    // Without focus no release arrives, so release everything.
    window.addEventListener('blur', () => {
      for (const signal of this.keys) emit({ signal, down: false }, performance.now());
      this.keys.clear();
    });
    setInterval(() => this.poll(), 4);
  }

  private poll() {
    const now = performance.now();
    this.worstPollMs = Math.max(this.worstPollMs, now - this.lastPoll);
    this.lastPoll = now;
    for (const e of this.scanner.scan(navigator.getGamepads())) this.emit(e, now);
  }
}
