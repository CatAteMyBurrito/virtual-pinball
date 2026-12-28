import { describe, expect, it } from 'vitest';
import { Sim, type SimEvent } from '../src/engine/sim';
import { BALL_R } from '../src/engine/physics';
import { DEFAULT_TUNING } from '../src/engine/tuning';
import { layout } from '../src/tables/bootsektor/layout';
import { BOSS_HEALTH, POINTS, Rules, VIRUS_HITS } from '../src/tables/bootsektor/rules';

/** Rules with a clock that moves on between two hits. */
function game(count = 1) {
  const r = new Rules(count);
  let time = 0;
  r.startBall(0);
  r.skill = null;
  const hit = (id: string, n = 1, type: SimEvent['type'] = 'cross') => {
    for (let i = 0; i < n; i++) r.event({ type, id, x: 0, y: 0, dir: 1 }, (time += 1));
  };
  return { r, hit, virus: (n = 1) => hit('virus', n, 'hit'), wait: (s: number) => { for (let i = 0; i < s * 10; i++) r.tick(0.1, true); } };
}

describe('points and progress', () => {
  it('counts a ball rolling along a target once', () => {
    const { r } = game();
    for (let i = 0; i < 100; i++) r.event({ type: 'hit', id: 'virus', x: 0, y: 0, dir: 1 }, 5 + i / 1000);
    expect(r.p.score).toBe(POINTS.virus);
  });
  it('gives the skill shot only for the blinking lane and only as the first hit', () => {
    const { r, hit } = game();
    r.skill = 1;
    hit('laneI');
    expect(r.p.score).toBe(POINTS.skill + POINTS.lane);
    r.skill = 1;
    hit('laneB');
    expect(r.p.score).toBe(POINTS.skill + 2 * POINTS.lane);
  });
  it('raises the bonus for B, I and T, and the flippers move the lit lanes', () => {
    const { r, hit } = game();
    hit('laneB');
    r.shiftLanes(1);
    expect(r.p.lanes).toEqual([false, true, false]);
    r.shiftLanes(-1);
    hit('laneI'); hit('laneT');
    expect(r.p.bonusX).toBe(2);
    hit('orbitL');
    const before = r.p.score;
    r.endBall(false);
    expect(r.p.score).toBe(before + 2 * POINTS.bonusShot);
  });
  it('loses the bonus after a tilt', () => {
    const { r, hit } = game();
    hit('orbitL');
    const before = r.p.score;
    r.endBall(true);
    expect(r.p.score).toBe(before);
  });
  it('doubles everything for 30 seconds after T-U-R-B-O', () => {
    const { r, hit, wait } = game();
    for (const l of 'TURBO') hit(`turbo${l}`);
    const before = r.p.score;
    hit('rampRExit');
    expect(r.p.score - before).toBe(2 * POINTS.rampR);
    r.tick(100, false); // Waiting for the launch costs no time.
    expect(r.turboLeft).toBe(30);
    wait(31);
    expect(r.turboLeft).toBe(0);
  });
  it('keeps the progress of every player apart', () => {
    const { r, hit } = game(2);
    hit('rampLExit', 2);
    r.endBall(false);
    r.startBall(1);
    expect(r.p.floppies).toBe(0);
    r.startBall(0);
    expect(r.p.floppies).toBe(2);
  });
});

describe('games, multiball and the final fight', () => {
  it('runs from the first floppy to the beaten virus and starts again', () => {
    const { r, hit, virus, wait } = game();
    hit('cd', 1, 'hole');
    expect(r.mode).toBeNull();
    hit('rampLExit', 3);
    expect(r.goal()).toContain('CD-Laufwerk');
    hit('cd', 1, 'hole');
    expect(r.mode?.id).toBe('raumflug');
    for (let i = 0; i < 5; i++) hit(`turbo${'TURBO'[(r.mode as { letter: number }).letter]}`);
    expect([r.mode, r.p.played]).toEqual([null, 1]);
    hit('rampLExit', 3);
    hit('cd', 1, 'hole');
    expect(r.mode?.id).toBe('rennen');
    wait(41);
    expect([r.mode, r.p.played, r.bossReady]).toEqual([null, 2, true]);
    virus();
    expect([r.mode?.id, r.extra]).toEqual(['boss', 2]);
    virus(BOSS_HEALTH / 2);
    expect(r.p).toMatchObject({ wins: 1, played: 0, installed: 0, boss: BOSS_HEALTH });
    expect(r.goal()).toContain('Disketten');
  });
  it('starts three balls after enough virus hits and reloads the jackpot with a ramp', () => {
    const { r, hit, virus } = game();
    virus(VIRUS_HITS);
    expect([r.mode?.id, r.extra]).toEqual(['absturz', 2]);
    let before = r.p.score;
    virus();
    expect(r.p.score - before).toBe(POINTS.virus + POINTS.jackpot);
    before = r.p.score;
    virus();
    expect(r.p.score - before).toBe(POINTS.virus);
    hit('rampRExit');
    before = r.p.score;
    virus();
    expect(r.p.score - before).toBe(POINTS.virus + POINTS.jackpot);
  });
  it('returns lost balls only in the first seconds and ends with the last but one', () => {
    const { r, virus, wait } = game();
    expect(r.drained()).toBe(false);
    virus(VIRUS_HITS);
    r.extra = 0;
    expect(r.drained()).toBe(true);
    wait(13);
    expect(r.drained()).toBe(false);
    r.balls(2);
    expect(r.mode?.id).toBe('absturz');
    r.balls(1);
    expect(r.mode).toBeNull();
  });
  it('keeps the health of the virus for the next try', () => {
    const { r, virus } = game();
    Object.assign(r.p, { installed: 2, played: 2 });
    virus(2);
    r.balls(1);
    r.startBall(0);
    expect(r.p.boss).toBe(BOSS_HEALTH - 2);
    virus();
    expect(r.mode?.id).toBe('boss');
  });
});

it('keeps several balls apart, on the table and out of the walls', () => {
  const s = new Sim(layout, { ...DEFAULT_TUNING });
  let overlap = 0;
  let served = 0;
  for (let i = 0; i < 240_000; i++) {
    if (s.balls.length < 3 && i % 900 === 0) { s.autoLaunch(); served++; }
    const up = i % 700 < 200;
    s.step({ flipperL: up, flipperR: up, plunger: false });
    for (const [k, b] of s.balls.entries()) {
      if (!(b.x > 10 && b.x < 530 && b.y > 14) || (b.layer === 0 && b.x > 495)) throw new Error(`ball left the table at ${b.x}, ${b.y}`);
      for (const c of s.balls.slice(0, k)) if (b.layer === c.layer && !b.held && !c.held && Math.hypot(b.x - c.x, b.y - c.y) < BALL_R) overlap++;
    }
    s.events.length = 0;
  }
  expect(served).toBeGreaterThan(10);
  expect(overlap / 240_000).toBeLessThan(0.001);
});
