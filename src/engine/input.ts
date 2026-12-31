// Buttons arrive as "signals" (plain strings), either from a keyboard encoder or a gamepad.
// Examples: "key:ShiftLeft", "pad:USB Gamepad#0:b3", "pad:USB Gamepad#0:a1+"
import { tr } from './i18n';

export const ACTIONS = [
  { id: 'flipperL', get label() { return tr('Flipper links', 'Left flipper'); }, get where() { return tr('Linke Seite, erste Taste', 'Left side, first button'); }, optional: false },
  { id: 'flipperR', get label() { return tr('Flipper rechts', 'Right flipper'); }, get where() { return tr('Rechte Seite, erste Taste', 'Right side, first button'); }, optional: false },
  { id: 'magnetL', get label() { return tr('Magnet links', 'Left magnet'); }, get where() { return tr('Linke Seite, zweite Taste', 'Left side, second button'); }, optional: true },
  { id: 'magnetR', get label() { return tr('Magnet rechts', 'Right magnet'); }, get where() { return tr('Rechte Seite, zweite Taste', 'Right side, second button'); }, optional: true },
  { id: 'nudgeL', get label() { return tr('Rütteln links', 'Nudge left'); }, get where() { return tr('Vorne links, gelb', 'Front left, yellow'); }, optional: true },
  { id: 'nudgeR', get label() { return tr('Rütteln rechts', 'Nudge right'); }, get where() { return tr('Vorne rechts, gelb', 'Front right, yellow'); }, optional: true },
  { id: 'plunger', get label() { return tr('Abschuss', 'Launch'); }, get where() { return tr('Vorne rechts, grün', 'Front right, green'); }, optional: false },
  { id: 'coin', label: 'COIN', get where() { return tr('Vorne rechts, weiß mit COIN', 'Front right, white with COIN'); }, optional: true },
  { id: 'player', get label() { return tr('Männchen', 'Player'); }, get where() { return tr('Vorne rechts, weiß mit Männchen', 'Front right, white with a figure'); }, optional: true },
] as const;

export type Action = (typeof ACTIONS)[number]['id'];
export type Bindings = Partial<Record<Action, string>>;
export interface SignalEvent { signal: string; down: boolean }

/** Service keys for a normal keyboard. They can never be assigned to a button. */
export const SERVICE_KEYS = ['key:F2', 'key:F3', 'key:F4', 'key:F8', 'key:F9', 'key:F10'];

export function describeSignal(signal: string | undefined): string {
  if (!signal) return tr('nicht belegt', 'not assigned');
  if (signal.startsWith('key:')) return `${tr('Tastatur', 'Keyboard')}: ${signal.slice(4)}`;
  const m = /^pad:(.*)#(\d+):(?:b(\d+)|a(\d+)([+-]))$/.exec(signal);
  if (!m) return signal;
  const pad = `Gamepad ${Number(m[2]) + 1}`;
  return m[3] !== undefined ? `${pad}: ${tr('Taste', 'button')} ${m[3]}` : `${pad}: ${tr('Achse', 'axis')} ${m[4]}${m[5]}`;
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
