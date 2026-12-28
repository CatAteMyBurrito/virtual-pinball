import { describe, expect, it } from 'vitest';
import { MAX_SPEED } from '../src/engine/physics';
import { Sim, type Inputs } from '../src/engine/sim';
import { DEFAULT_TUNING, LIMITS, type Tuning } from '../src/engine/tuning';
import { layout } from '../src/tables/bootsektor/layout';

const off: Inputs = { flipperL: false, flipperR: false, plunger: false };
const make = (t: Partial<Tuning> = {}) => new Sim(layout, { ...DEFAULT_TUNING, ...t });
const run = (s: Sim, steps: number, input = off) => { for (let i = 0; i < steps; i++) s.step(input); };
const ids = (s: Sim) => s.events.map((e) => e.id || e.type);

describe('flippers', () => {
  it('never let a ball through at top speed, at rest, moving or raised', () => {
    for (const flipperSpeed of [DEFAULT_TUNING.flipperSpeed, LIMITS.flipperSpeed[1]]) {
      for (let along = 5; along <= 64; along += 6) {
        for (let start = 0; start < 60; start += 4) {
          const s = make({ flipperSpeed, flipperAccel: LIMITS.flipperAccel[1] });
          const f = s.flippers[0];
          run(s, start, { ...off, flipperL: true });
          const x = 170 + along * Math.cos(f.angle);
          const b = s.addBall(x, 842 + along * Math.sin(f.angle) - 60, 0, MAX_SPEED);
          for (let i = 0; i < 40 && s.balls.length; i++) {
            s.step({ ...off, flipperL: true });
            const dx = b.x - 170;
            const dy = b.y - 842;
            const u = dx * Math.cos(f.angle) + dy * Math.sin(f.angle);
            const side = -dx * Math.sin(f.angle) + dy * Math.cos(f.angle);
            if (u > 0 && u < 67) expect(side).toBeLessThan(0);
          }
        }
      }
    }
  });

  /** Catches a ball on the raised flipper, lets it roll and shoots after some time. */
  let up = false;
  function shoot(key: 'flipperL' | 'flipperR', ms: number): string[] {
    const s = make();
    s.addBall(key === 'flipperL' ? 63 : 442, 740);
    run(s, 3000, { ...off, [key]: true });
    expect(s.balls).toHaveLength(1);
    run(s, ms);
    s.events = [];
    run(s, 700, { ...off, [key]: true });
    up ||= s.events.some((e) => e.id.startsWith('orbit') && e.dir === 1);
    return ids(s);
  }
  it('reach all main shots, and each ramp with a fair time window', () => {
    for (const [key, ramp, orbit] of [['flipperL', 'rampRMade', 'orbitR'], ['flipperR', 'rampLMade', 'orbitL']] as const) {
      let window = 0;
      up = false;
      const all = new Set<string>();
      for (let ms = 150; ms < 560; ms += 6) {
        const got = shoot(key, ms);
        if (got.includes(ramp)) window += 6;
        got.forEach((g) => all.add(g));
      }
      expect(window).toBeGreaterThanOrEqual(30);
      expect(all).toContain(orbit);
      expect(up).toBe(true);
      expect(all).toContain('virus');
    }
  });
});

describe('launch lane', () => {
  const launch = (pull: number) => {
    const s = make();
    s.serve();
    run(s, 300);
    run(s, pull, { ...off, plunger: true });
    s.events = [];
    run(s, 3000);
    return s;
  };
  it('brings a weak launch back to the plunger', () => {
    const s = launch(100);
    expect(ids(s)).toEqual(['launch']);
    expect(s.balls[0].layer).toBe(layout.plunger.layer);
  });
  it('reaches the top lanes with skill and the orbit at full power', () => {
    expect(ids(launch(450)).some((i) => /^lane[BIT]$/.test(i))).toBe(true);
    const orbit = launch(1200).events.find((e) => e.id === 'orbitL');
    expect(orbit?.dir).toBe(-1); // Downwards, so it does not count as a shot.
  });
});

describe('ramps', () => {
  it.each([['rampL', 1, 442], ['rampR', 2, 63]] as const)('%s carries the ball to the opposite inlane', (id, layer, x) => {
    const s = make();
    const path = layout.ramps.find((r) => r.id === id)!.path;
    const dx = path[1].x - path[0].x;
    const dy = path[1].y - path[0].y;
    const k = 1900 / Math.hypot(dx, dy);
    const b = s.addBall(path[0].x - dx * 3, path[0].y - dy * 3, dx * k, dy * k);
    let seen = false;
    for (let i = 0; i < 5000 && !ids(s).includes(`${id}Exit`); i++) { s.step(off); seen ||= b.layer === layer; }
    expect(seen).toBe(true);
    expect(b.layer).toBe(0);
    expect(Math.abs(b.x - x)).toBeLessThan(10);
  });
});

describe('nudge, tilt and magnets', () => {
  it('nudges sideways with a pause between two nudges, then tilts', () => {
    const s = make();
    const b = s.addBall(250, 550);
    expect(s.nudge(1)).toBe(true);
    expect(b.vx).toBe(DEFAULT_TUNING.nudge);
    expect(s.nudge(1)).toBe(false);
    for (let i = 0; i < 3; i++) { run(s, 260); s.nudge(-1); }
    expect(s.tilted).toBe(true);
    run(s, 200, { ...off, flipperL: true });
    expect(s.flippers[0].angle).toBe(s.flippers[0].spec.rest);
    s.serve();
    expect(s.tilted).toBe(false);
  });
  it.each(['L', 'R'] as const)('magnet %s saves a ball once and brings it back into play', (side) => {
    const s = make();
    s.serve();
    s.balls = [];
    const x = side === 'L' ? 26 : 479;
    const b = s.addBall(x, 700, 0, 300);
    run(s, 30);
    s.magnet(side);
    run(s, 100);
    expect(b.held).not.toBeNull();
    expect(s.charges[side]).toBe(0);
    let back = false;
    for (let i = 0; i < 2000 && s.balls.length; i++) { s.step(off); back ||= b.x > 60 && b.x < 445; }
    expect(back).toBe(true);
    const lost = s.addBall(x, 700, 0, 300);
    s.magnet(side);
    run(s, 1500);
    expect(s.balls).not.toContain(lost);
  });
  it('keeps the charge if no ball was there', () => {
    const s = make();
    s.serve();
    s.magnet('L');
    run(s, 2000);
    expect(s.charges.L).toBe(1);
  });
});
