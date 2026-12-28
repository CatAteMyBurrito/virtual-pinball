import { describe, expect, it } from 'vitest';
import { cleanTuning, DEFAULT_TUNING, LIMITS, SLIDERS, stepTuning } from '../src/engine/tuning';

describe('table values', () => {
  it('has every default within its limits', () => {
    expect(cleanTuning(DEFAULT_TUNING)).toEqual(DEFAULT_TUNING);
    expect(Object.keys(LIMITS).sort()).toEqual(Object.keys(DEFAULT_TUNING).sort());
  });
  it('replaces wrong values and keeps others within the limits', () => {
    expect(cleanTuning(null)).toEqual(DEFAULT_TUNING);
    const t = cleanTuning({ gravity: '5', flipperSpeed: 999, bounceWall: -1, other: 3 });
    expect(t).toEqual({ ...DEFAULT_TUNING, flipperSpeed: LIMITS.flipperSpeed[1], bounceWall: 0 });
  });
  it('steps without rounding noise and stops at the limits', () => {
    let t = { ...DEFAULT_TUNING };
    for (let i = 0; i < 3; i++) t = stepTuning(t, 'bounceWall', 1);
    expect(t.bounceWall).toBe(0.5);
    for (const s of SLIDERS) for (let i = 0; i < 200; i++) t = stepTuning(t, s.key, 1);
    for (const s of SLIDERS) expect(t[s.key]).toBe(LIMITS[s.key][1]);
  });
});
