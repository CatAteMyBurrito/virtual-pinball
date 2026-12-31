// Rules and points of Bootsektor. Knows nothing about drawing or physics: it gets the events of
// the simulation and says what is lit, what counts and when extra balls are due.
import { num, tr } from '../../engine/i18n';
import type { SimEvent } from '../../engine/sim';

/** What a message of the rules sounds like. */
export type Cue = 'crash' | 'win' | 'upgrade' | 'cd' | 'floppy' | 'tick';

export const gameNames = () => [tr('Raumflug', 'Space flight'), tr('Rennen', 'Race')];
/** Games to install: one per name. */
export const GAME_COUNT = 2;
export const MODEM = ['14.4k', '28.8k', '56k'] as const;
export const RAM = [4, 8, 16, 32] as const;
export const COLOURS = [4, 16, 256] as const;
export const LANES = ['B', 'I', 'T'] as const;
export const TURBO = ['T', 'U', 'R', 'B', 'O'] as const;
export const BOSS_HEALTH = 10;
export const FLOPPIES = 3;
export const VIRUS_HITS = 5;
const GAME_SECONDS = 40;
const LANDING_SECONDS = 10;
const TURBO_SECONDS = 30;
const MULTIBALL_SAVE_SECONDS = 12;
const BUMPS_PER_RAM = 12;
/** A ball that rolls along a target counts as one hit. */
const SAME_HIT_SECONDS = 0.25;

export const POINTS = {
  sling: 500, bumper: 1_000, lane: 10_000, skill: 100_000, lanes: 100_000,
  orbit: [25_000, 50_000, 100_000], rampL: 50_000, rampR: 75_000, virus: 25_000, cd: 20_000,
  letter: 10_000, turbo: 50_000, install: 100_000,
  attacker: 100_000, gear: 50_000, gameWon: 500_000,
  jackpot: 500_000, bossHit: 100_000, bossWon: 5_000_000,
  /** End-of-ball bonus for each ramp, orbit and disc drive shot. */
  bonusShot: 10_000,
} as const;

/** What one player has reached. Stays from ball to ball, except the bonus. */
export interface Progress {
  score: number;
  lanes: boolean[];
  bonusX: number;
  bonus: number;
  turbo: boolean[];
  modem: number;
  ram: number;
  bumps: number;
  graphics: number;
  floppies: number;
  /** Number of games installed and played. */
  installed: number;
  played: number;
  virus: number;
  boss: number;
  wins: number;
}

export type Mode =
  | { id: 'raumflug'; left: number; letter: number; landing: number; hits: number }
  | { id: 'rennen'; left: number; gear: number }
  | { id: 'absturz'; jackpot: boolean }
  | { id: 'boss' };

/** 0 = off, 1 = on, 2 = blinking: shoot here. */
export type Lamps = Record<string, 0 | 1 | 2>;

const newProgress = (): Progress => ({
  score: 0, lanes: [false, false, false], bonusX: 1, bonus: 0, turbo: Array(5).fill(false), modem: 0, ram: 0, bumps: 0, graphics: 0,
  floppies: 0, installed: 0, played: 0, virus: 0, boss: BOSS_HEALTH, wins: 0,
});

export class Rules {
  readonly players: Progress[];
  index = 0;
  mode: Mode | null = null;
  turboLeft = 0;
  message = '';
  cue: Cue | null = null;
  /** Counts the messages, so the same one twice in a row is still noticed. */
  said = 0;
  /** Lane that blinks until the first hit after the launch. */
  skill: number | null = null;
  /** Extra balls to be launched. The table takes them and sets this back. */
  extra = 0;
  private messageLeft = 0;
  private saveLeft = 0;
  private served = 0;
  private lastHit = new Map<string, number>();

  constructor(count: number) { this.players = Array.from({ length: count }, newProgress); }

  get p(): Progress { return this.players[this.index]; }

  startBall(index: number) {
    this.index = index;
    this.p.bonus = 0;
    this.p.bonusX = 1;
    this.mode = null;
    this.turboLeft = this.saveLeft = this.extra = 0;
    this.skill = this.served++ % LANES.length;
    this.lastHit.clear();
  }

  /** The clocks stand still while the ball waits for its launch. */
  tick(dt: number, inPlay: boolean) {
    if (this.messageLeft > 0 && (this.messageLeft -= dt) <= 0) this.message = '';
    if (!inPlay) return;
    this.turboLeft = Math.max(0, this.turboLeft - dt);
    this.saveLeft = Math.max(0, this.saveLeft - dt);
    const m = this.mode;
    if (m?.id === 'raumflug' && (m.landing -= dt) <= 0) this.nextAttacker(m);
    if ((m?.id === 'raumflug' || m?.id === 'rennen') && (m.left -= dt) <= 0) this.endGame(false);
  }

  /** A lost ball in the first seconds of a multiball comes back. */
  drained(): boolean {
    if (this.saveLeft <= 0) return false;
    this.extra++;
    return true;
  }

  /** Balls on the table, including those still to be launched. */
  balls(n: number) {
    if ((this.mode?.id === 'absturz' || this.mode?.id === 'boss') && n <= 1) {
      if (this.mode.id === 'boss') this.say(tr('VIRUS ENTKOMMEN', 'VIRUS ESCAPED'), null);
      this.mode = null;
      this.saveLeft = 0;
    }
  }

  /** Counts the bonus. A tilt loses it. */
  endBall(tilted: boolean) {
    const bonus = tilted ? 0 : this.p.bonus * this.p.bonusX;
    this.p.score += bonus;
    this.mode = null;
    this.turboLeft = 0;
    if (bonus) this.say(`BONUS ${num(bonus)}`, null, 2.5);
  }

  /** The flippers move the lit lanes, so a missing letter can be steered under the ball. */
  shiftLanes(dir: 1 | -1) {
    const n = LANES.length;
    if (this.skill !== null) { this.skill = (this.skill + dir + n) % n; return; }
    this.p.lanes = this.p.lanes.map((_, i) => this.p.lanes[(i - dir + n) % n]);
  }

  event(e: SimEvent, time: number) {
    const { id } = e;
    if (e.type !== 'hit' && e.type !== 'cross' && e.type !== 'hole') return;
    if (e.type === 'hit') {
      const last = this.lastHit.get(id) ?? -Infinity;
      this.lastHit.set(id, time);
      if (time - last < SAME_HIT_SECONDS) return;
    }
    if (id === 'lane') return; // Only the way out of the launch lane.
    const skill = this.skill;
    this.skill = null;
    if (id.startsWith('lane')) return this.lane(LANES.indexOf(id[4] as 'B'), skill);
    if (id === 'slingL' || id === 'slingR') return this.add(POINTS.sling);
    if (id === 'cpu' || id === 'ram1' || id === 'ram2') return this.bumper();
    if (id.startsWith('turbo')) return this.letter(TURBO.indexOf(id[5] as 'T'));
    if (id === 'virus') return this.virus();
    if (id === 'cd') return this.drive();
    if ((id === 'orbitL' || id === 'orbitR') && e.dir === 1) return this.orbit();
    if (id === 'rampLExit') return this.ramp('L');
    if (id === 'rampRExit') return this.ramp('R');
  }

  private add(points: number) { this.p.score += points * (this.turboLeft > 0 ? 2 : 1); }
  private say(text: string, cue: Cue | null, seconds = 1.8) { this.message = text; this.cue = cue; this.messageLeft = seconds; this.said++; }

  private lane(i: number, skill: number | null) {
    const { p } = this;
    if (skill === i) { this.add(POINTS.skill); this.say('SKILLSHOT', 'win'); }
    this.add(POINTS.lane);
    p.lanes[i] = true;
    if (!p.lanes.every(Boolean)) return;
    p.lanes = [false, false, false];
    p.bonusX = Math.min(6, p.bonusX + 1);
    this.add(POINTS.lanes);
    this.say(`BONUS ${p.bonusX}X`, 'upgrade');
  }

  private bumper() {
    const { p } = this;
    this.add(POINTS.bumper * 2 ** p.ram);
    if (p.ram === RAM.length - 1 || ++p.bumps < BUMPS_PER_RAM) return;
    p.bumps = 0;
    p.ram++;
    this.say(`${RAM[p.ram]} MB RAM`, 'upgrade');
  }

  private letter(i: number) {
    const { p, mode } = this;
    if (mode?.id === 'raumflug' && mode.letter === i) {
      this.add(POINTS.attacker);
      if (++mode.hits === TURBO.length) return this.endGame(true);
      this.say(`${tr('TREFFER', 'HIT')} ${mode.hits}/${TURBO.length}`, 'tick', 1);
      this.nextAttacker(mode);
    } else this.add(POINTS.letter);
    p.turbo[i] = true;
    if (!p.turbo.every(Boolean)) return;
    p.turbo = p.turbo.map(() => false);
    this.add(POINTS.turbo);
    this.turboLeft = TURBO_SECONDS;
    this.say('TURBO: 2X', 'upgrade');
  }

  private nextAttacker(m: Extract<Mode, { id: 'raumflug' }>) {
    m.letter = (m.letter + 2) % TURBO.length;
    m.landing = LANDING_SECONDS;
  }

  private orbit() {
    const { p } = this;
    this.add(POINTS.orbit[p.modem]);
    p.modem = Math.min(MODEM.length - 1, p.modem + 1);
    p.bonus += POINTS.bonusShot;
    this.shot();
    if (this.mode?.id === 'rennen') this.mode.left += 5;
  }

  private ramp(side: 'L' | 'R') {
    const { p, mode } = this;
    this.add(side === 'L' ? POINTS.rampL : POINTS.rampR);
    p.bonus += POINTS.bonusShot;
    if (mode?.id === 'absturz' && !mode.jackpot) { mode.jackpot = true; this.say(tr('JACKPOT BEREIT', 'JACKPOT LIT'), 'floppy', 1.2); }
    this.shot();
    if (side === 'R' && p.graphics < COLOURS.length - 1) {
      p.graphics++;
      this.say(`${COLOURS[p.graphics]} ${tr('FARBEN', 'COLOURS')}`, 'upgrade');
    }
    if (side === 'L' && p.installed < GAME_COUNT && ++p.floppies === FLOPPIES) {
      p.floppies = 0;
      this.add(POINTS.install);
      this.say(`${gameNames()[p.installed++].toUpperCase()} ${tr('BEREIT', 'READY')}`, 'floppy');
    }
  }

  /** Ramps and orbits also drive the race and the final fight. */
  private shot() {
    const m = this.mode;
    if (m?.id === 'boss') this.hurt(1);
    if (m?.id !== 'rennen') return;
    this.add(POINTS.gear * ++m.gear);
    if (m.gear === 6) this.endGame(true);
    else this.say(`${tr('GANG', 'GEAR')} ${m.gear}`, 'tick', 1);
  }

  private drive() {
    const { p } = this;
    this.add(POINTS.cd);
    p.bonus += POINTS.bonusShot;
    if (this.mode || p.played >= p.installed) return;
    this.mode = p.played === 0
      ? { id: 'raumflug', left: GAME_SECONDS, letter: 0, landing: LANDING_SECONDS, hits: 0 }
      : { id: 'rennen', left: GAME_SECONDS, gear: 0 };
    this.say(gameNames()[p.played].toUpperCase(), 'cd');
  }

  /** Each installed game counts as played after one try, so everybody reaches the final fight. */
  private endGame(won: boolean) {
    this.mode = null;
    this.p.played++;
    if (won) this.add(POINTS.gameWon);
    this.say(won ? tr('GEWONNEN', 'YOU WIN') : tr('ZEIT VORBEI', 'TIME UP'), won ? 'win' : null);
  }

  private virus() {
    const { p, mode } = this;
    this.add(POINTS.virus);
    if (mode?.id === 'boss') return this.hurt(2);
    if (mode?.id === 'absturz' && mode.jackpot) {
      mode.jackpot = false;
      this.add(POINTS.jackpot);
      return this.say('JACKPOT', 'win');
    }
    if (mode) return;
    if (this.bossReady) return this.multiball({ id: 'boss' }, tr('ENDKAMPF', 'FINAL FIGHT'));
    if (++p.virus < VIRUS_HITS) return this.say(`VIRUS ${p.virus}/${VIRUS_HITS}`, 'tick', 1);
    p.virus = 0;
    this.multiball({ id: 'absturz', jackpot: true }, tr('ABSTURZ', 'CRASH'));
  }

  get bossReady() { return this.p.played === GAME_COUNT; }

  private multiball(mode: Mode, text: string) {
    this.mode = mode;
    this.extra += 2;
    this.saveLeft = MULTIBALL_SAVE_SECONDS;
    this.say(text, 'crash');
  }

  private hurt(damage: number) {
    const { p } = this;
    this.add(POINTS.bossHit * damage);
    p.boss = Math.max(0, p.boss - damage);
    if (p.boss) return this.say(`${tr('NOCH', 'LEFT')} ${p.boss}`, 'tick', 1);
    this.add(POINTS.bossWon);
    this.say(tr('VIRUS BESIEGT', 'VIRUS BEATEN'), 'win', 4);
    this.mode = null;
    this.saveLeft = 0;
    // The next round starts from the first floppy. The upgrades of the computer stay.
    Object.assign(p, { boss: BOSS_HEALTH, floppies: 0, installed: 0, played: 0, virus: 0, wins: p.wins + 1 });
  }

  /** The one thing to do now, for the score screen. */
  goal(): string {
    const { p, mode } = this;
    if (mode?.id === 'raumflug') return tr(`Triff das ${TURBO[mode.letter]} rechts, bevor es landet!`, `Hit the ${TURBO[mode.letter]} on the right before it lands!`);
    if (mode?.id === 'rennen') return tr('Rampen und Außenbahnen schalten hoch!', 'Ramps and orbits shift up!');
    if (mode?.id === 'absturz') return mode.jackpot ? tr('Jackpot: Triff den Virus!', 'Jackpot: hit the virus!') : tr('Eine Rampe lädt den Jackpot!', 'A ramp lights the jackpot!');
    if (mode?.id === 'boss') return tr('Triff den Virus, Rampen und Außenbahnen!', 'Hit the virus, ramps and orbits!');
    if (this.bossReady) return tr('Triff den Virus: Endkampf!', 'Hit the virus: final fight!');
    if (p.installed > p.played) return tr(`Ins CD-Laufwerk: ${gameNames()[p.played]} starten!`, `Into the CD drive: start ${gameNames()[p.played]}!`);
    const n = FLOPPIES - p.floppies;
    return tr(`Linke Rampe: noch ${n} ${n === 1 ? 'Diskette' : 'Disketten'} für ${gameNames()[p.installed]}`,
      `Left ramp: ${n} more ${n === 1 ? 'floppy' : 'floppies'} for ${gameNames()[p.installed]}`);
  }

  lamps(): Lamps {
    const { p, mode } = this;
    const free = mode === null;
    const boss = mode?.id === 'boss';
    const race = mode?.id === 'rennen';
    const needRamp = mode?.id === 'absturz' && !mode.jackpot;
    const out: Lamps = {
      rampL: race || boss || needRamp || (free && p.installed < GAME_COUNT) ? 2 : 0,
      rampR: race || boss || needRamp ? 2 : free && p.graphics < COLOURS.length - 1 ? 1 : 0,
      orbitL: race || boss ? 2 : 0,
      orbitR: race || boss ? 2 : 0,
      virus: boss || (mode?.id === 'absturz' && mode.jackpot) || (free && this.bossReady) ? 2 : free ? 1 : 0,
      cd: free && p.installed > p.played ? 2 : 0,
    };
    LANES.forEach((l, i) => { out[`lane${l}`] = this.skill === null ? (p.lanes[i] ? 1 : 0) : this.skill === i ? 2 : 0; });
    TURBO.forEach((l, i) => { out[`turbo${l}`] = mode?.id === 'raumflug' ? (mode.letter === i ? 2 : 0) : p.turbo[i] || this.turboLeft > 0 ? 1 : 0; });
    for (let i = 0; i < FLOPPIES; i++) out[`floppy${i}`] = p.floppies > i || p.installed === GAME_COUNT ? 1 : 0;
    gameNames().forEach((_, i) => { out[`game${i}`] = p.played > i ? 1 : p.installed > i ? 2 : 0; });
    return out;
  }
}
