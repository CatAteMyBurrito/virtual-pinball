import { describe, expect, it } from 'vitest';
import { BALL_R, closestPoint, DT, layerBit, MAX_SPEED, move, resolve, seg, World, type Arc, type Ball, type Collider } from '../src/engine/physics';

const ball = (x: number, y: number, vx = 0, vy = 0, layer = 0): Ball => ({ x, y, vx, vy, px: x, py: y, layer });
const wall = (s: Collider['shape'], layers = 1): Collider => ({ shape: s, layers, material: 'wall' });

function run(w: World, b: Ball, seconds: number, gravity = 0, bounce = 0.5) {
  for (let i = 0; i < seconds / DT; i++) {
    move(b, gravity, 0);
    w.contacts(b, (_c, k) => resolve(b, k, bounce, 0));
    w.crossings(b, () => {});
  }
}

describe('physics core', () => {
  it('cannot tunnel: one step is shorter than half the ball radius', () => {
    expect(MAX_SPEED * DT).toBeLessThan(BALL_R / 2);
  });
  it('stops a ball at top speed on a hair-thin wall, from any angle', () => {
    for (let deg = -80; deg <= 80; deg += 5) {
      const w = new World([wall(seg(-9000, 0, 9000, 0, 0.5))], [], []);
      const a = (deg * Math.PI) / 180;
      const b = ball(0, -200, Math.sin(a) * MAX_SPEED, Math.cos(a) * MAX_SPEED);
      run(w, b, 0.4);
      expect(b.y).toBeLessThan(0);
      expect(b.vy).toBeLessThan(0);
    }
  });
  it('reflects with the given bounce', () => {
    const w = new World([wall(seg(-100, 0, 100, 0, 2))], [], []);
    const b = ball(0, -40, 0, 1000);
    run(w, b, 0.1, 0, 0.4);
    expect(b.vy).toBeCloseTo(-400, 5);
  });
  it('comes to rest instead of trembling', () => {
    const w = new World([wall(seg(-100, 0, 100, 0, 2))], [], []);
    const b = ball(0, -100);
    run(w, b, 4, 1000);
    expect(b.y).toBeCloseTo(-13, 1);
    expect(Math.abs(b.vy)).toBeLessThan(2);
  });
  it('keeps most of its speed along a curve', () => {
    const arc: Arc = { kind: 'arc', c: { x: 0, y: 0 }, radius: 136, a0: Math.PI, a1: Math.PI * 1.5, r: 3.5 };
    const w = new World([wall(arc)], [], []);
    const b = ball(-(136 - 14.5), 100, 0, -1500);
    run(w, b, 0.25);
    expect(b.vx).toBeGreaterThan(1450);
    expect(Math.abs(b.vy)).toBeLessThan(100);
  });
  it('finds the nearest end of an arc', () => {
    const arc: Arc = { kind: 'arc', c: { x: 0, y: 0 }, radius: 10, a0: Math.PI, a1: Math.PI * 1.5, r: 1 };
    expect(closestPoint(arc, 20, -5).y).toBeCloseTo(-10);
    expect(closestPoint(arc, -5, 20).x).toBeCloseTo(-10);
  });
  it('only touches bodies on its own layer and changes layer at a gate, one way', () => {
    const w = new World([wall(seg(-50, -100, 50, -100, 2), layerBit(0)), wall(seg(-50, -200, 50, -200, 2), layerBit(1))],
      [{ a: { x: -50, y: 0 }, b: { x: 50, y: 0 }, n: { x: 0, y: -1 }, from: 0, to: 1 }], []);
    const up = ball(0, 50, 0, -1000);
    run(w, up, 0.3, 0, 0);
    expect(up.layer).toBe(1);
    expect(up.y).toBeCloseTo(-187, 0);
    const down = ball(0, -50, 0, 1000);
    run(w, down, 0.1);
    expect(down.layer).toBe(0);
  });
});
