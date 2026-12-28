import type { Action } from './input';

export const HOLD_MS = 3000;

export interface HoldRule { id: string; actions: Action[] }

/** Fires a rule once when exactly its buttons have been held long enough. */
export class HoldDetector {
  private pressed = new Set<Action>();
  private since = 0;
  private fired = false;

  constructor(private rules: HoldRule[]) {}

  set(action: Action, down: boolean, now: number) {
    if (down === this.pressed.has(action)) return;
    if (down) this.pressed.add(action);
    else this.pressed.delete(action);
    this.since = now;
    this.fired = false;
  }

  clear() { this.pressed.clear(); this.fired = true; }

  /** Rule being held and its progress from 0 to 1. */
  progress(now: number): { id: string; value: number } | null {
    if (this.fired) return null;
    const rule = this.rules.find(
      (r) => r.actions.length === this.pressed.size && r.actions.every((a) => this.pressed.has(a)),
    );
    return rule ? { id: rule.id, value: Math.min(1, (now - this.since) / HOLD_MS) } : null;
  }

  check(now: number): string | null {
    const p = this.progress(now);
    if (!p || p.value < 1) return null;
    this.fired = true;
    return p.id;
  }
}
