// The grey test table: runs the simulation, draws it and handles the value strip.
import type { Action } from '../engine/input';
import { Sim } from '../engine/sim';
import { cleanTuning, formatValue, DEFAULT_TUNING, SLIDERS, stepTuning, LIMITS, RESET_ROW, type Tuning } from '../engine/tuning';
import { layout } from '../tables/bootsektor/layout';
import { turn } from './turn';
import { TableView } from './view';

/** A real game: players take turns, one ball each. Without it the table gives endless test balls. */
export interface Game {
  /** Names in playing order. */
  players: string[];
  balls: number;
  ballSave: number;
}
export interface Shots { made: number; missed: number }
/** What the score window shows. Never contains the ball position. */
export interface TableState {
  game: Game | null;
  /** Balls served so far. A saved ball does not count again. */
  ball: number;
  saved: boolean;
  over: boolean;
  inLane: boolean;
  seconds: number;
  bestSeconds: number;
  shots: { rampL: Shots; rampR: Shots; orbitL: number; orbitR: number; virus: number; cd: number; turbo: number };
  charges: { L: number; R: number };
  tilted: boolean;
  searches: number;
  tuning: Tuning;
  /** Selected line of the value strip, or null while it is closed. */
  selected: number | null;
  notice: string;
}

const OVER_SECONDS = 3;
const noShots = (): TableState['shots'] => ({ rampL: { made: 0, missed: 0 }, rampR: { made: 0, missed: 0 }, orbitL: 0, orbitR: 0, virus: 0, cd: 0, turbo: 0 });

const STEP_MS = 1;
/** After a hitch the game continues slower instead of jumping. */
const MAX_CATCH_UP_MS = 50;

export class TableScreen {
  readonly sim = new Sim(layout, { ...DEFAULT_TUNING });
  readonly state: TableState;
  private view: TableView;
  private queue: { time: number; action: Action; down: boolean }[] = [];
  private input = { flipperL: false, flipperR: false, plunger: false };
  private clock = 0;
  private done = false;
  private emptySince = -Infinity;
  private strip: HTMLElement;
  private message: HTMLElement;
  private saveTimer = 0;

  constructor(private root: HTMLElement, private changed: () => void, private save: (text: string) => void, private finished: () => void) {
    this.state = {
      game: null, saved: false, over: false, ball: 0, inLane: true, seconds: 0, bestSeconds: 0, charges: { L: 1, R: 1 }, tilted: false, searches: 0,
      shots: noShots(),
      tuning: this.sim.tuning, selected: null, notice: '',
    };
    this.view = new TableView(this.sim);
    root.append(this.view.canvas);
    root.insertAdjacentHTML('beforeend', '<p class="d" id="message"></p><div id="strip"><span></span><input type="range"><b></b></div>');
    this.strip = root.querySelector('#strip')!;
    this.message = root.querySelector('#message')!;
    this.slider.addEventListener('input', () => {
      const s = SLIDERS[this.state.selected ?? -1];
      if (s) this.setTuning(cleanTuning({ ...this.sim.tuning, [s.key]: Number(this.slider.value) }), true);
    });
    // The arrow keys may be cabinet buttons, so the slider must not react to them.
    this.slider.tabIndex = -1;
    this.drawStrip();
  }

  private get slider() { return this.strip.querySelector('input')!; }

  resize(scale: number) { this.view.resize(scale); }

  /** Clears the table and starts a game, or test balls without one. */
  start(now: number, game: Game | null, magnetSaves: number) {
    this.sim.balls = [];
    this.sim.pull = 0;
    this.done = false;
    this.sim.events.length = 0;
    this.sim.saves = magnetSaves;
    this.emptySince = -Infinity;
    Object.assign(this.state, { game, saved: false, over: false, ball: 0, seconds: 0, bestSeconds: 0, searches: 0, shots: noShots(), selected: null });
    this.drawStrip();
    this.clock = now;
    this.queue = [];
    this.input = { flipperL: false, flipperR: false, plunger: false };
  }

  /** Buttons are applied at the exact millisecond they were pressed, not at the next picture. */
  press(action: Action, down: boolean, time: number) { this.queue.push({ time, action, down }); }

  frame(now: number) {
    this.clock = Math.max(this.clock, now - MAX_CATCH_UP_MS);
    while (this.clock + STEP_MS <= now) {
      this.clock += STEP_MS;
      while (this.queue.length && this.queue[0].time <= this.clock) this.apply(this.queue.shift()!, now);
      this.advance(now);
    }
    this.view.render(now);
    if (this.done) { this.done = false; this.finished(); return; }
    this.updateState();
  }

  private apply({ action, down }: { action: Action; down: boolean }, now: number) {
    if (action === 'flipperL' || action === 'flipperR' || action === 'plunger') { this.input[action] = down; return; }
    if (!down) return;
    const open = this.state.selected !== null;
    if (action === 'magnetL') this.sim.magnet('L');
    if (action === 'magnetR') this.sim.magnet('R');
    if (action === 'coin') this.toggleStrip();
    if (action === 'player' && open) { this.state.selected = (this.state.selected! + 1) % (RESET_ROW + 1); this.drawStrip(); }
    if (action === 'nudgeL' || action === 'nudgeR') {
      const dir = action === 'nudgeL' ? -1 : 1;
      if (open) this.adjust(dir);
      // Pushing the cabinet from the left moves the ball to the right.
      else if (this.sim.nudge(-dir as 1 | -1)) this.view.shake(-dir, now);
    }
  }

  private advance(now: number) {
    const { sim, state } = this;
    if (!sim.balls.length) {
      if (this.emptySince === -Infinity) this.emptySince = sim.time;
      const pause = sim.time - this.emptySince;
      const { game } = state;
      if (game && !state.saved && state.ball >= game.balls * game.players.length) {
        state.over = true;
        this.done = pause > OVER_SECONDS;
      } else if (state.ball === 0 || pause > 0.8) {
        sim.serve();
        // The time keeps counting after a save, so one ball cannot be saved forever.
        if (!state.saved) { state.ball++; state.seconds = 0; }
        state.saved = false;
        this.emptySince = -Infinity;
      }
    }
    sim.step(this.input);
    const { shots } = state;
    for (const e of sim.events) {
      if (e.type === 'hit') this.view.flash(e.id, now);
      if (e.type === 'search') state.searches++;
      if (e.type === 'drain' && state.game && !sim.tilted && state.seconds < state.game.ballSave) state.saved = true;
      if (e.type === 'hit' && e.id === 'virus') shots.virus++;
      if (e.type === 'hit' && e.id.startsWith('turbo')) shots.turbo++;
      if (e.type === 'hole') shots.cd++;
      if ((e.id === 'orbitL' || e.id === 'orbitR') && e.dir === 1) shots[e.id]++;
      if (e.id === 'rampLExit' || e.id === 'rampRExit') shots[e.id.slice(0, 5) as 'rampL'].made++;
      if (e.id === 'rampLFail' || e.id === 'rampRFail') shots[e.id.slice(0, 5) as 'rampL'].missed++;
    }
    sim.events.length = 0;
    state.inLane = sim.balls.some((b) => b.layer === layout.plunger.layer);
    if (sim.balls.length && !state.inLane) state.seconds += STEP_MS / 1000;
    state.bestSeconds = Math.max(state.bestSeconds, state.seconds);
  }

  private lastKey = '';
  private updateState() {
    const { state, sim } = this;
    state.charges = { ...sim.charges };
    state.tilted = sim.tilted;
    const several = state.game !== null && state.game.players.length > 1;
    const text = state.over ? 'ENDE' : state.saved ? 'GERETTET' : sim.tilted ? 'TILT' : several && state.inLane && state.ball ? turn(state).player : '';
    if (this.message.textContent !== text) this.message.textContent = text;
    // The time changes all the time, so report it only once per second.
    const key = JSON.stringify([state.game, state.saved, state.over, state.ball, state.inLane, Math.floor(state.seconds), state.shots, state.charges, state.tilted, state.searches]);
    if (key !== this.lastKey) { this.lastKey = key; this.changed(); }
  }

  // ---- values ----
  toggleStrip() {
    this.state.selected = this.state.selected === null ? 0 : null;
    this.drawStrip();
  }

  private adjust(dir: 1 | -1) {
    const i = this.state.selected!;
    if (i === RESET_ROW) { if (dir === 1) this.setTuning({ ...DEFAULT_TUNING }, true); return; }
    this.setTuning(stepTuning(this.sim.tuning, SLIDERS[i].key, dir), true);
  }

  private setTuning(t: Tuning, store: boolean) {
    this.sim.tuning = this.state.tuning = t;
    this.state.notice = '';
    if (store) {
      clearTimeout(this.saveTimer);
      this.saveTimer = window.setTimeout(() => this.save(JSON.stringify(t, null, 2)), 400);
    }
    this.drawStrip();
  }

  /** New values from the menu. */
  tune(t: Tuning) { this.setTuning(cleanTuning(t), true); }

  /** Text of the value file, at start and whenever it was edited. */
  loadTuning(text: string | null) {
    if (text === null) { this.save(JSON.stringify(this.sim.tuning, null, 2)); return; }
    try {
      this.setTuning(cleanTuning(JSON.parse(text)), false);
    } catch {
      this.state.notice = 'tisch.json hat einen Tippfehler. Die alten Werte gelten weiter.';
      this.changed();
    }
  }

  private drawStrip() {
    const i = this.state.selected;
    this.root.classList.toggle('tuning', i !== null);
    if (i !== null) {
      const s = SLIDERS[i];
      const [label, value] = [this.strip.querySelector('span')!, this.strip.querySelector('b')!];
      label.textContent = s ? s.label : 'Standardwerte';
      value.textContent = s ? formatValue(this.sim.tuning[s.key]) : 'Gelb rechts';
      this.slider.style.visibility = s ? 'visible' : 'hidden';
      if (s) {
        [this.slider.min, this.slider.max] = LIMITS[s.key].map(String);
        this.slider.step = String(s.step);
        this.slider.value = String(this.sim.tuning[s.key]);
      }
    }
    this.changed();
  }
}
