import { tr } from './i18n';
import { ACTIONS, SERVICE_KEYS, type Bindings } from './input';

export const SKIP_AFTER_MS = 15000;
/** One physical press can send two signals. Ignore everything right after an assignment. */
export const SETTLE_MS = 400;

/** Asks for one button after the other. Has no clock of its own, so it can be tested. */
export class ButtonSetup {
  index = 0;
  bindings: Bindings = {};
  message = '';
  private since: number;
  private settledAt: number;

  constructor(now: number) {
    this.since = now;
    this.settledAt = now + SETTLE_MS;
  }

  get done() { return this.index >= ACTIONS.length; }
  get current() { return ACTIONS[Math.min(this.index, ACTIONS.length - 1)]; }

  /** Seconds until an optional button is skipped, or null if it is required. */
  remaining(now: number): number | null {
    if (this.done || !this.current.optional) return null;
    return Math.max(0, Math.ceil((this.since + SKIP_AFTER_MS - now) / 1000));
  }

  press(signal: string, now: number) {
    if (this.done || now < this.settledAt || SERVICE_KEYS.includes(signal)) return;
    const used = ACTIONS.find((a) => this.bindings[a.id] === signal);
    if (used) {
      this.message = tr(`Diese Taste ist schon „${used.label}“. Nimm eine andere.`, `This button is already “${used.label}”. Use another one.`);
      this.since = now;
      return;
    }
    this.bindings[this.current.id] = signal;
    this.next(now);
  }

  tick(now: number) {
    if (this.remaining(now) === 0) this.next(now);
  }

  private next(now: number) {
    this.index++;
    this.message = '';
    this.since = now;
    this.settledAt = now + SETTLE_MS;
  }
}
