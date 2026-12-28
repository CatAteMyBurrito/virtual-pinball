import type { Action } from './input';

export const HOLD_MS = 3000;
/** USB encoders may report short gaps while a button is held. */
export const GAP_MS = 250;

export interface HoldRule { id: string; actions: Action[] }

/** Fires a rule once when its buttons have been held long enough. Other buttons do not matter. */
export class HoldDetector {
  private held = new Map<Action, { since: number; released: number | null }>();
  private fired = false;
  private rules: HoldRule[];

  constructor(rules: HoldRule[]) {
    // Two buttons together win over one of them alone.
    this.rules = [...rules].sort((a, b) => b.actions.length - a.actions.length);
  }

  set(action: Action, down: boolean, now: number) {
    const h = this.held.get(action);
    if (!down) { if (h && h.released === null) h.released = now; return; }
    if (h && (h.released === null || now - h.released <= GAP_MS)) { h.released = null; return; }
    this.held.set(action, { since: now, released: null });
    this.fired = false;
  }

  clear() { this.held.clear(); this.fired = true; }

  private since(action: Action, now: number): number | null {
    const h = this.held.get(action);
    return h && (h.released === null || now - h.released <= GAP_MS) ? h.since : null;
  }

  /** Rule being held and its progress from 0 to 1. */
  progress(now: number): { id: string; value: number } | null {
    if (this.fired) return null;
    for (const rule of this.rules) {
      const times = rule.actions.map((a) => this.since(a, now));
      if (times.includes(null)) continue;
      return { id: rule.id, value: Math.min(1, (now - Math.max(...(times as number[]))) / HOLD_MS) };
    }
    return null;
  }

  check(now: number): string | null {
    const p = this.progress(now);
    if (!p || p.value < 1) return null;
    this.fired = true;
    return p.id;
  }
}
