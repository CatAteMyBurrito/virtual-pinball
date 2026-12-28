import { describe, expect, it } from 'vitest';
import { closestPoint, BALL_R, layerBit } from '../src/engine/physics';
import { Sim } from '../src/engine/sim';
import { DEFAULT_TUNING, LIMITS, type Tuning } from '../src/engine/tuning';
import { layout } from '../src/tables/bootsektor/layout';

const off = { flipperL: false, flipperR: false, plunger: false };
const free = (x: number, y: number) =>
  layout.colliders.every((c) => {
    if (!(c.layers & layerBit(0))) return true;
    const p = closestPoint(c.shape, x, y);
    return Math.hypot(x - p.x, y - p.y) > c.shape.r + BALL_R;
  });
/** Outlines of closed bodies a ball can never enter in play. */
const mirror = (o: number[][]) => o.map(([x, y]) => [505 - x, y]);
const roof = layout.colliders.map((c) => c.shape).find((c) => c.kind === 'segment' && c.a.x === 56 && c.a.y === 345);
if (roof?.kind !== 'segment') throw new Error('ramp roof not found');
const sling = [[86, 665], [86, 741], [150, 778]];
const underRamp = [[56, 345], [roof.b.x, roof.b.y], [56, roof.b.y]];
const BODIES = [
  sling, mirror(sling), underRamp, mirror(underRamp),
  [[10, 500], [36, 632], [10, 660]], [[495, 488], [469, 632], [495, 660]],
  [[192, 450], [192, 387], [240, 366], [289, 387], [289, 450]],
];
const inside = (o: number[][], x: number, y: number) => {
  let odd = false;
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
    const [ax, ay] = o[i];
    const [bx, by] = o[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
  }
  return odd;
};
const insideBody = (x: number, y: number) => BODIES.some((o) => inside(o, x, y));

/** Plays by itself with random buttons. Returns a trace to compare runs. */
function play(seconds: number, seed: number, tuning: Partial<Tuning> = {}) {
  const s = new Sim(layout, { ...DEFAULT_TUNING, ...tuning });
  let r = seed;
  const rnd = () => (r = (r * 48271) % 2147483647) / 2147483647;
  const input = { ...off };
  let trace = 0;
  let served = 0;
  let searches = 0;
  for (let i = 0; i < seconds * 1000; i++) {
    if (!s.balls.length) { s.serve(); served++; }
    if (i % 40 === 0) {
      input.flipperL = rnd() < 0.3;
      input.flipperR = rnd() < 0.3;
      if (rnd() < 0.04) input.plunger = !input.plunger;
      if (rnd() < 0.02) s.nudge(rnd() < 0.5 ? 1 : -1);
      if (rnd() < 0.05) s.magnet(rnd() < 0.5 ? 'L' : 'R');
    }
    s.step(input);
    for (const b of s.balls) {
      if (!(b.x > 10 && b.x < 530 && b.y > 14) || (b.layer === 0 && b.x > 495)) throw new Error(`ball left the table at ${b.x}, ${b.y}, layer ${b.layer}`);
      if (b.layer === 0 && !b.held && insideBody(b.x, b.y)) throw new Error(`ball inside a body at ${b.x}, ${b.y}`);
      trace = (trace * 31 + b.x * 1000 + b.y) % 1e9;
    }
    for (const e of s.events) if (e.type === 'search') searches++;
    s.events.length = 0;
  }
  return { trace, served, searches };
}

describe('long run', () => {
  it('gives the same result for the same input', () => {
    expect(play(60, 7)).toEqual(play(60, 7));
    expect(play(60, 7).trace).not.toBe(play(60, 8).trace);
  });
  it('keeps the ball on the table for 30 minutes of random play', () => {
    for (let seed = 1; seed <= 6; seed++) expect(play(300, seed).served).toBeGreaterThan(5);
  });
  it('stays intact with every value at its limit', () => {
    for (const i of [0, 1]) {
      const t = Object.fromEntries(Object.entries(LIMITS).map(([k, v]) => [k, v[i]])) as Tuning;
      play(120, 3, t);
    }
    play(120, 4, { gravity: 300, flipperSpeed: 60, flipperAccel: 8000, bounceWall: 0.9, bounceRubber: 0.95, bumperKick: 2000, slingKick: 2000 });
  });
  it('never leaves a ball lying anywhere', () => {
    for (let y = 40; y < 830; y += 26) {
      for (let x = 25; x < 485; x += 22) {
        if (!free(x, y) || insideBody(x, y)) continue;
        const s = new Sim(layout, { ...DEFAULT_TUNING });
        s.addBall(x, y);
        for (let i = 0; i < 25000 && s.balls.length; i++) s.step(off);
        expect(s.events.filter((e) => e.type === 'search'), `from ${x}, ${y}`).toEqual([]);
        expect(s.balls, `from ${x}, ${y}`).toHaveLength(0);
      }
    }
  });
});
