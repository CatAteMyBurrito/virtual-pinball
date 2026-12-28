// 2D ball physics on layers. Units: 1 = 1/540 of the playfield width; y points down the table.
//
// Nothing can tunnel: the step is so short that a ball at MAX_SPEED moves less than
// half its radius, and every body is pushed out on the side its centre is on.

export interface Vec { x: number; y: number }

export const BALL_R = 11;
export const DT = 1 / 1000;
export const MAX_SPEED = 4500;

/** Rounded line from a to b. Equal points make a circle. */
export interface Segment { kind: 'segment'; a: Vec; b: Vec; r: number }
/** Rounded arc around c, from angle a0 clockwise (screen direction) to a1, in radians. */
export interface Arc { kind: 'arc'; c: Vec; radius: number; a0: number; a1: number; r: number }
export type Shape = Segment | Arc;

export type Material = 'wall' | 'rubber' | 'target';

export interface Collider {
  shape: Shape;
  /** Bit mask of the layers this body exists on. */
  layers: number;
  material: Material;
  /** Reported on contact. */
  id?: string;
  /** Active body: throws the ball away with at least this tuning value. */
  kick?: 'bumperKick' | 'slingKick';
}

/** Line that moves a ball between layers when crossed in direction n. */
export interface Gate { a: Vec; b: Vec; n: Vec; from: number; to: number; id?: string }
/** Line that only reports a crossing: 1 if a is on the left of the moving ball, otherwise -1. */
export interface Sensor { a: Vec; b: Vec; layer: number; id: string }

export interface Ball { x: number; y: number; vx: number; vy: number; px: number; py: number; layer: number }

export const layerBit = (layer: number) => 1 << layer;
export const seg = (ax: number, ay: number, bx: number, by: number, r: number): Segment =>
  ({ kind: 'segment', a: { x: ax, y: ay }, b: { x: bx, y: by }, r });

const TAU = Math.PI * 2;

export function closestPoint(s: Shape, x: number, y: number): Vec {
  if (s.kind === 'segment') {
    const dx = s.b.x - s.a.x;
    const dy = s.b.y - s.a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - s.a.x) * dx + (y - s.a.y) * dy) / len2));
    return { x: s.a.x + dx * t, y: s.a.y + dy * t };
  }
  const span = s.a1 - s.a0;
  const rel = (((Math.atan2(y - s.c.y, x - s.c.x) - s.a0) % TAU) + TAU) % TAU;
  // Outside the span, use the nearer end.
  const a = rel <= span ? s.a0 + rel : rel - span < TAU - rel ? s.a1 : s.a0;
  return { x: s.c.x + Math.cos(a) * s.radius, y: s.c.y + Math.sin(a) * s.radius };
}

export interface Contact { nx: number; ny: number; depth: number }

export function touch(s: Shape, x: number, y: number): Contact | null {
  const p = closestPoint(s, x, y);
  const dx = x - p.x;
  const dy = y - p.y;
  const reach = s.r + BALL_R;
  const d2 = dx * dx + dy * dy;
  if (d2 >= reach * reach || d2 === 0) return null;
  const d = Math.sqrt(d2);
  return { nx: dx / d, ny: dy / d, depth: reach - d };
}

/** Below this impact speed a ball does not bounce, so it can come to rest. */
const REST_SPEED = 25;

/**
 * Pushes the ball out and reflects it, relative to a surface moving with (sx, sy).
 * Returns the impact speed, or 0 if the ball was already leaving.
 */
export function resolve(ball: Ball, c: Contact, bounce: number, friction: number, sx = 0, sy = 0): number {
  ball.x += c.nx * c.depth;
  ball.y += c.ny * c.depth;
  const rx = ball.vx - sx;
  const ry = ball.vy - sy;
  const vn = rx * c.nx + ry * c.ny;
  if (vn >= 0) return 0;
  const jn = -(1 + (vn < -REST_SPEED ? bounce : 0)) * vn;
  ball.vx += jn * c.nx;
  ball.vy += jn * c.ny;
  // Friction acts along the surface and never reverses the sliding direction.
  const tx = -c.ny;
  const ty = c.nx;
  const vt = rx * tx + ry * ty;
  const jt = Math.sign(vt) * Math.min(Math.abs(vt), friction * jn);
  ball.vx -= jt * tx;
  ball.vy -= jt * ty;
  return -vn;
}

export function move(ball: Ball, gravity: number, drag: number, dt = DT) {
  ball.px = ball.x;
  ball.py = ball.y;
  ball.vy += gravity * dt;
  const keep = 1 - drag * dt;
  ball.vx *= keep;
  ball.vy *= keep;
  limit(ball);
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
}

export function limit(ball: Ball) {
  const v = Math.hypot(ball.vx, ball.vy);
  if (v > MAX_SPEED) {
    ball.vx *= MAX_SPEED / v;
    ball.vy *= MAX_SPEED / v;
  }
}

/** +1 or -1 if the last move crossed line a-b (along or against its normal n), otherwise 0. */
export function crossed(ball: Ball, a: Vec, b: Vec, n: Vec): -1 | 0 | 1 {
  const before = (ball.px - a.x) * n.x + (ball.py - a.y) * n.y;
  const after = (ball.x - a.x) * n.x + (ball.y - a.y) * n.y;
  if (before < 0 === after < 0) return 0;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = ((ball.x - a.x) * dx + (ball.y - a.y) * dy) / (dx * dx + dy * dy);
  if (t < 0 || t > 1) return 0;
  return after >= 0 ? 1 : -1;
}

interface Box { x0: number; y0: number; x1: number; y1: number }

/** The fixed bodies of a table, with a cheap box test in front of the exact one. */
export class World {
  private boxes: Box[];

  constructor(readonly colliders: readonly Collider[], readonly gates: readonly Gate[], readonly sensors: readonly Sensor[]) {
    this.boxes = colliders.map(({ shape: s }) => {
      const m = s.r + BALL_R;
      const [x0, x1, y0, y1] = s.kind === 'segment'
        ? [Math.min(s.a.x, s.b.x), Math.max(s.a.x, s.b.x), Math.min(s.a.y, s.b.y), Math.max(s.a.y, s.b.y)]
        : [s.c.x - s.radius, s.c.x + s.radius, s.c.y - s.radius, s.c.y + s.radius];
      return { x0: x0 - m, x1: x1 + m, y0: y0 - m, y1: y1 + m };
    });
  }

  /** Calls hit for every body the ball touches. */
  contacts(ball: Ball, hit: (c: Collider, contact: Contact) => void) {
    const bit = layerBit(ball.layer);
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      const b = this.boxes[i];
      if (!(c.layers & bit) || ball.x < b.x0 || ball.x > b.x1 || ball.y < b.y0 || ball.y > b.y1) continue;
      const contact = touch(c.shape, ball.x, ball.y);
      if (contact) hit(c, contact);
    }
  }

  /** Changes the layer at gates and reports crossings. */
  crossings(ball: Ball, report: (id: string, dir: 1 | -1) => void) {
    for (const g of this.gates) {
      if (g.from !== ball.layer || crossed(ball, g.a, g.b, g.n) !== 1) continue;
      ball.layer = g.to;
      if (g.id) report(g.id, 1);
      break;
    }
    for (const s of this.sensors) {
      if (s.layer !== ball.layer) continue;
      const n = { x: s.b.y - s.a.y, y: s.a.x - s.b.x };
      const dir = crossed(ball, s.a, s.b, n);
      if (dir !== 0) report(s.id, dir);
    }
  }
}
