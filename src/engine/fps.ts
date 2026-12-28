import type { FpsStats } from './bus';

/** Frame statistics over the last few seconds. */
export class FpsMeter {
  private times: number[] = [];

  constructor(private windowMs = 5000) {}

  frame(t: number) {
    this.times.push(t);
    while (this.times[0] < t - this.windowMs) this.times.shift();
  }

  reset() { this.times = []; }

  stats(): FpsStats | null {
    const n = this.times.length;
    if (n < 30) return null;
    let worst = 0;
    for (let i = 1; i < n; i++) worst = Math.max(worst, this.times[i] - this.times[i - 1]);
    const fps = ((n - 1) * 1000) / (this.times[n - 1] - this.times[0]);
    return { fps: Math.round(fps * 10) / 10, worstMs: Math.round(worst * 10) / 10 };
  }
}
