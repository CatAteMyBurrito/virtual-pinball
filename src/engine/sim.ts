// One table in motion: balls, flippers, plunger, hole, nudge and magnets.
// Has no clock and no real randomness, so the same input always gives the same result.
import {
  BALL_R, DT, limit, move, resolve, World,
  type Ball, type Collider, type Contact, type Gate, type Sensor, type Vec,
} from './physics';
import type { Tuning } from './tuning';

export interface FlipperSpec { side: 'L' | 'R'; pivot: Vec; length: number; r0: number; r1: number; rest: number; up: number }
export interface MagnetSpec { side: 'L' | 'R'; at: Vec; x0: number; x1: number; y0: number; y1: number }
export interface HoleSpec { id: string; at: Vec; radius: number; maxSpeed: number; seconds: number; eject: Vec }
/** Ramp path for drawing: centre line with half width and height above the table. */
export interface RampSpec { id: string; layer: number; path: (Vec & { half: number; h: number })[] }

export interface Layout {
  colliders: Collider[];
  gates: Gate[];
  sensors: Sensor[];
  flippers: FlipperSpec[];
  magnets: MagnetSpec[];
  holes: HoleSpec[];
  ramps: RampSpec[];
  plunger: { x: number; y: number; layer: number };
  drainY: number;
}

export type SimEvent = { type: 'hit' | 'cross' | 'hole' | 'launch' | 'drain' | 'tilt' | 'magnet' | 'search'; id: string; x: number; y: number; dir: 1 | -1 };

export interface Inputs { flipperL: boolean; flipperR: boolean; plunger: boolean }

/** Round cone from pivot to tip, as real flippers are thicker at the pivot. */
export class Flipper {
  angle: number;
  speed = 0;
  constructor(readonly spec: FlipperSpec) { this.angle = spec.rest; }

  step(pressed: boolean, t: Tuning) {
    const { rest, up } = this.spec;
    const target = pressed ? up : rest;
    const dir = Math.sign(target - this.angle);
    // The return spring is weaker than the coil.
    const max = pressed ? t.flipperSpeed : t.flipperSpeed * 0.5;
    if (dir === 0) { this.speed = 0; return; }
    if (Math.sign(this.speed) !== dir) this.speed = 0;
    this.speed = dir * Math.min(max, Math.abs(this.speed) + t.flipperAccel * DT);
    const next = this.angle + this.speed * DT;
    if ((target - next) * dir <= 0) { this.angle = target; this.arrived = true; } else { this.angle = next; this.arrived = false; }
  }

  /** The speed still counts in the step in which the flipper reaches its stop. */
  private arrived = false;
  settle() { if (this.arrived) { this.speed = 0; this.arrived = false; } }

  touch(x: number, y: number): Contact | null {
    const { pivot, length, r0, r1 } = this.spec;
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    const dx = x - pivot.x;
    const dy = y - pivot.y;
    const along = dx * c + dy * s;
    const across = -dx * s + dy * c;
    const slope = (r0 - r1) / length;
    const u = Math.max(0, Math.min(length, along - Math.abs(across) * (slope / Math.sqrt(1 - slope * slope))));
    const reach = r0 - slope * u + BALL_R;
    const ex = along - u;
    const d = Math.hypot(ex, across);
    if (d >= reach || d === 0) return null;
    return { nx: (ex * c - across * s) / d, ny: (ex * s + across * c) / d, depth: reach - d };
  }
}

export interface LiveBall extends Ball {
  id: number;
  held: { until: number; vx: number; vy: number } | null;
  /** Place and time of the last real movement, to find stuck balls. */
  still: { x: number; y: number; since: number };
}

const SEARCH_AFTER = 5;
const NUDGE_PAUSE = 0.25;
/** Impact speed from which an active body reacts. Bumpers always do. */
const SLING_TRIGGER = 90;
const BALL_BOUNCE = 0.8;
/** Small steps apart, so no ball is pushed through a wall. */
const MAX_PUSH = 2;

export class Sim {
  readonly world: World;
  readonly flippers: Flipper[];
  balls: LiveBall[] = [];
  time = 0;
  tilted = false;
  /** 0 to 1 while the plunger is pulled. */
  pull = 0;
  /** Rises with every nudge and falls by one per second. */
  shake = 0;
  charges = { L: 0, R: 0 };
  /** Magnet saves per side for each new ball. */
  saves = 1;
  magnetOn = { L: 0, R: 0 };
  events: SimEvent[] = [];
  private steps = 0;
  private nextId = 1;
  private lastNudge = -1;
  private seed = 1;

  constructor(readonly layout: Layout, public tuning: Tuning) {
    this.world = new World(layout.colliders, layout.gates, layout.sensors);
    this.flippers = layout.flippers.map((f) => new Flipper(f));
  }

  /** New ball on the plunger. Clears tilt and recharges the magnets. */
  serve() {
    const p = this.layout.plunger;
    this.tilted = false;
    this.shake = 0;
    this.charges = { L: this.saves, R: this.saves };
    return this.addBall(p.x, p.y - BALL_R, 0, 0, p.layer);
  }

  /** Extra ball that the machine launches by itself. Tilt and magnets stay as they are. */
  autoLaunch() {
    const p = this.layout.plunger;
    return this.addBall(p.x, p.y - BALL_R, 0, -this.tuning.launchMax, p.layer);
  }

  addBall(x: number, y: number, vx = 0, vy = 0, layer = 0): LiveBall {
    const b: LiveBall = { id: this.nextId++, x, y, vx, vy, px: x, py: y, layer, held: null, still: { x, y, since: this.time } };
    this.balls.push(b);
    return b;
  }

  nudge(direction: 1 | -1) {
    if (this.tilted || this.time - this.lastNudge < NUDGE_PAUSE) return false;
    this.lastNudge = this.time;
    for (const b of this.balls) {
      if (b.held) continue;
      b.vx += direction * this.tuning.nudge;
      b.vy -= this.tuning.nudge * 0.35;
      limit(b);
    }
    this.shake += 1;
    if (this.shake > this.tuning.nudgeLimit) {
      this.tilted = true;
      this.emit('tilt', '', 0, 0);
    }
    return true;
  }

  /** Switches the magnet on for a moment. The charge is only used up when it catches a ball. */
  magnet(side: 'L' | 'R') {
    if (!this.tilted && this.charges[side] > 0) this.magnetOn[side] = this.time + this.tuning.magnetSeconds;
  }

  step(input: Inputs) {
    // Counting steps avoids rounding drift over long games.
    this.time = ++this.steps * DT;
    const t = this.tuning;
    this.shake = Math.max(0, this.shake - DT);
    for (const f of this.flippers) f.step(!this.tilted && (f.spec.side === 'L' ? input.flipperL : input.flipperR), t);
    this.plunge(input.plunger);

    const moving: LiveBall[] = [];
    for (const b of this.balls) {
      if (b.held) {
        b.px = b.x;
        b.py = b.y;
        if (this.time < b.held.until) continue;
        b.vx = b.held.vx;
        b.vy = b.held.vy;
        b.held = null;
      }
      move(b, t.gravity, t.drag);
      moving.push(b);
    }
    this.collideBalls(moving);
    for (const b of moving) {
      // Two passes, because leaving one body can push the ball into the next.
      for (let pass = 0; pass < 2; pass++) this.collide(b, pass === 0);
      limit(b);
      this.world.crossings(b, (id, dir) => this.emit('cross', id, b.x, b.y, dir));
      this.holes(b);
      this.magnets(b);
      this.search(b, input);
    }
    for (const f of this.flippers) f.settle();
    for (const b of this.balls) if (b.y > this.layout.drainY) this.emit('drain', '', b.x, b.y);
    this.balls = this.balls.filter((b) => b.y <= this.layout.drainY);
  }

  /** Balls push each other away. They stay within reach of the walls, which are checked afterwards. */
  private collideBalls(balls: LiveBall[]) {
    for (let i = 1; i < balls.length; i++) {
      for (let j = 0; j < i; j++) {
        const a = balls[i];
        const b = balls[j];
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const d = Math.hypot(dx, dy);
        if (a.layer !== b.layer || d >= BALL_R * 2 || d === 0) continue;
        const nx = dx / d;
        const ny = dy / d;
        const push = Math.min(MAX_PUSH, (BALL_R * 2 - d) / 2);
        a.x += nx * push;
        a.y += ny * push;
        b.x -= nx * push;
        b.y -= ny * push;
        const v = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (v >= 0) continue;
        const k = (-(1 + BALL_BOUNCE) * v) / 2;
        a.vx += k * nx;
        a.vy += k * ny;
        b.vx -= k * nx;
        b.vy -= k * ny;
      }
    }
  }

  private collide(b: LiveBall, first: boolean) {
    const t = this.tuning;
    this.world.contacts(b, (c, k) => {
      const speed = resolve(b, k, c.material === 'wall' ? t.bounceWall : c.material === 'target' ? t.bounceWall : t.bounceRubber, t.friction);
      if (!first) return;
      if (c.kick && speed > (c.kick === 'slingKick' ? SLING_TRIGGER : 0)) this.kick(b, k, t[c.kick], c.kick === 'slingKick' ? 0.5 : 0.15);
      if (c.id && speed > 0) this.emit('hit', c.id, b.x, b.y);
    });
    if (b.layer !== 0) return;
    for (const f of this.flippers) {
      const k = f.touch(b.x, b.y);
      if (!k) continue;
      const rx = b.x - k.nx * (BALL_R - k.depth) - f.spec.pivot.x;
      const ry = b.y - k.ny * (BALL_R - k.depth) - f.spec.pivot.y;
      resolve(b, k, t.bounceFlipper, t.friction, -f.speed * ry, f.speed * rx);
    }
  }

  /** Raises the speed away from the body to at least the kick. The spread (radians) avoids endless loops. */
  private kick(b: LiveBall, k: Contact, power: number, spread: number) {
    const a = (this.random() - 0.5) * spread;
    const nx = k.nx * Math.cos(a) - k.ny * Math.sin(a);
    const ny = k.nx * Math.sin(a) + k.ny * Math.cos(a);
    const add = Math.max(0, power - (b.vx * nx + b.vy * ny));
    b.vx += nx * add;
    b.vy += ny * add;
  }

  private plunge(pressed: boolean) {
    const t = this.tuning;
    if (pressed) {
      this.pull = Math.min(1, this.pull + DT / t.launchSeconds);
      return;
    }
    if (this.pull === 0) return;
    const p = this.layout.plunger;
    const speed = t.launchMin + (t.launchMax - t.launchMin) * this.pull;
    this.pull = 0;
    for (const b of this.balls) {
      if (b.layer !== p.layer || Math.abs(b.x - p.x) > 20 || p.y - b.y > BALL_R + 4 || Math.abs(b.vy) > 60) continue;
      b.vy = -speed;
      this.emit('launch', '', b.x, b.y);
    }
  }

  private holes(b: LiveBall) {
    if (b.layer !== 0) return;
    for (const h of this.layout.holes) {
      if (Math.hypot(b.x - h.at.x, b.y - h.at.y) > h.radius || Math.hypot(b.vx, b.vy) > h.maxSpeed) continue;
      // A ball that was just thrown out moves in the eject direction: let it go.
      if (b.vx * h.eject.x + b.vy * h.eject.y > 0.9 * Math.hypot(b.vx, b.vy) * Math.hypot(h.eject.x, h.eject.y)) continue;
      const spread = 1 + (this.random() - 0.5) * 0.1;
      this.hold(b, h.at, h.seconds, h.eject.x * spread, h.eject.y);
      this.emit('hole', h.id, b.x, b.y);
    }
  }

  private magnets(b: LiveBall) {
    if (b.layer !== 0 || b.held) return;
    for (const m of this.layout.magnets) {
      if (this.magnetOn[m.side] < this.time || this.charges[m.side] === 0) continue;
      if (b.x < m.x0 || b.x > m.x1 || b.y < m.y0 || b.y > m.y1) continue;
      this.charges[m.side]--;
      this.magnetOn[m.side] = 0;
      this.hold(b, m.at, 0.4, 0, -this.tuning.magnetKick);
      this.emit('magnet', m.side, b.x, b.y);
    }
  }

  private hold(b: LiveBall, at: Vec, seconds: number, vx: number, vy: number) {
    b.x = b.px = at.x;
    b.y = b.py = at.y;
    b.vx = b.vy = 0;
    b.held = { until: this.time + seconds, vx, vy };
    b.still = { x: at.x, y: at.y, since: this.time + seconds };
  }

  /** Frees a ball that has not moved for a while, unless the player holds it on purpose. */
  private search(b: LiveBall, input: Inputs) {
    const waiting = b.layer === this.layout.plunger.layer || input.flipperL || input.flipperR;
    if (waiting || Math.hypot(b.x - b.still.x, b.y - b.still.y) > 6) {
      b.still = { x: b.x, y: b.y, since: this.time };
      return;
    }
    if (this.time - b.still.since < SEARCH_AFTER) return;
    this.emit('search', '', b.x, b.y);
    b.vx = (this.random() - 0.5) * 600;
    b.vy = -500;
    b.still = { x: b.x, y: b.y, since: this.time };
  }

  private emit(type: SimEvent['type'], id: string, x: number, y: number, dir: 1 | -1 = 1) {
    this.events.push({ type, id, x, y, dir });
  }

  /** Repeatable pseudo random number from 0 to 1. */
  private random() {
    this.seed = (this.seed * 48271) % 2147483647;
    return this.seed / 2147483647;
  }
}
