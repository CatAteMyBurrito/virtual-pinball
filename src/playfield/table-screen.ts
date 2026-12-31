// The table: runs the simulation and the rules, draws it, and handles pause, result and the value strip.
import type { Action } from '../engine/input';
import { Sim } from '../engine/sim';
import { cleanTuning, formatValue, DEFAULT_TUNING, SLIDERS, stepTuning, LIMITS, RESET_ROW, type Tuning } from '../engine/tuning';
import type { MenuKey } from '../menu/model';
import { layout } from '../tables/bootsektor/layout';
import { Rules, type Mode, type Progress } from '../tables/bootsektor/rules';
import { esc } from '../engine/stage';
import { pauseItems, resultItems } from './pause';
import { num, tr } from '../engine/i18n';
import { ranked, turn } from './turn';
import { eventCue, tableTrack, type Blip, type Effect, type Track } from './cues';
import { TableView } from './view';

/** A real game: players take turns, one ball each. Without it the table gives endless test balls. */
export interface Game {
  /** In playing order. */
  players: { id: string; name: string }[];
  balls: number;
  ballSave: number;
}
/** Points and progress for the score window. Null while testing the ball feel. */
export interface Play {
  players: Progress[];
  index: number;
  mode: Mode | null;
  turboLeft: number;
  message: string;
  goal: string;
}
export interface Shots { made: number; missed: number }
/** What the score window shows. Never contains the ball position. */
export interface TableState {
  game: Game | null;
  /** Balls served so far. A saved ball does not count again. */
  ball: number;
  saved: boolean;
  over: boolean;
  play: Play | null;
  /** Selected line of the pause or of the result, or null while the game runs. */
  pause: number | null;
  result: number | null;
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
/** Time to read the bonus before the next ball. */
const NEXT_BALL_SECONDS = 2.2;
const EXTRA_BALL_SECONDS = 0.9;
/** Then the result makes way for the menu. */
const RESULT_MS = 60_000;
/** Smaller gains get no number on the table. */
const POPUP_POINTS = 5_000;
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
  private rules: Rules | null = null;
  private magnetSaves = 1;
  private nextExtra = 0;
  private resultUntil = 0;
  private hud: HTMLElement;
  private overlay: HTMLElement;
  /** One screen only: the points have to fit onto the playfield. */
  alone = false;
  lessFlash = false;
  private said = 0;

  constructor(private root: HTMLElement, private changed: () => void, private save: (text: string) => void,
    private finished: () => void, private results: (list: { player: string; name: string; score: number }[]) => void,
    private sound: (cue: Effect | Blip) => void) {
    this.state = {
      game: null, play: null, pause: null, result: null, saved: false, over: false, ball: 0, inLane: true, seconds: 0, bestSeconds: 0, charges: { L: 1, R: 1 }, tilted: false, searches: 0,
      shots: noShots(),
      tuning: this.sim.tuning, selected: null, notice: '',
    };
    this.view = new TableView(this.sim);
    root.append(this.view.canvas);
    root.insertAdjacentHTML('beforeend', '<p class="d" id="message"></p><p class="d" id="hud"></p><div id="overlay" hidden></div><div id="strip"><span></span><input type="range"><b></b></div>');
    this.strip = root.querySelector('#strip')!;
    this.message = root.querySelector('#message')!;
    this.hud = root.querySelector('#hud')!;
    this.overlay = root.querySelector('#overlay')!;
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
    this.sim.saves = this.magnetSaves = magnetSaves;
    this.sim.magnetOn = { L: 0, R: 0 };
    this.rules = game && new Rules(game.players.length);
    this.nextExtra = 0;
    this.said = 0;
    this.emptySince = -Infinity;
    Object.assign(this.state, { game, pause: null, result: null, saved: false, over: false, ball: 0, seconds: 0, bestSeconds: 0, searches: 0, shots: noShots(), selected: null });
    this.drawStrip();
    this.clock = now;
    this.queue = [];
    this.input = { flipperL: false, flipperR: false, plunger: false };
  }

  /** Buttons are applied at the exact millisecond they were pressed, not at the next picture. */
  press(action: Action, down: boolean, time: number) { if (!this.waiting) this.queue.push({ time, action, down }); }

  /** Pause or result is open: the buttons work as in the menu. */
  get waiting() { return this.state.pause !== null || this.state.result !== null; }

  pause() {
    if (this.waiting || this.state.over) return;
    this.state.pause = 0;
    this.state.selected = null;
    this.queue = [];
    this.input = { flipperL: false, flipperR: false, plunger: false };
    // A half pulled plunger must not fire after the pause.
    this.sim.pull = 0;
    this.drawStrip();
  }

  /** The music that fits the table right now. */
  get track(): Track | null {
    return this.state.result !== null || this.state.over ? null : tableTrack(this.view.stage, this.rules?.mode ?? null);
  }

  menuKey(key: MenuKey) {
    const s = this.state;
    const field = s.pause !== null ? 'pause' : 'result';
    if (key === 'up' || key === 'down' || key === 'left' || key === 'right') s[field] = s[field] ? 0 : 1;
    else if (field === 'pause') {
      if (key === 'ok' && s.pause === 1) { this.leave(); return; }
      s.pause = null;
    } else if (key === 'ok' && s.result === 0) this.start(performance.now(), s.game, this.magnetSaves);
    else { this.finished(); return; }
    this.changed();
  }

  /** Ends the game early. Points reached so far count. */
  leave() {
    if (!this.state.over) this.report();
    this.state.over = true;
    this.finished();
  }

  private report() {
    if (this.rules) this.results(this.state.game!.players.map((p, i) => ({ player: p.id, name: p.name, score: this.rules!.players[i].score })));
  }

  frame(now: number) {
    if (this.waiting) {
      this.clock = now;
      this.view.render(now);
      if (this.state.result !== null && now > this.resultUntil) this.finished();
      else this.updateState();
      return;
    }
    this.clock = Math.max(this.clock, now - MAX_CATCH_UP_MS);
    while (this.clock + STEP_MS <= now) {
      this.clock += STEP_MS;
      while (this.queue.length && this.queue[0].time <= this.clock) this.apply(this.queue.shift()!, now);
      this.advance(now);
    }
    this.view.render(now);
    if (this.done) { this.done = false; this.sound('gameover'); this.state.result = 0; this.resultUntil = now + RESULT_MS; }
    this.updateState();
  }

  private apply({ action, down }: { action: Action; down: boolean }, now: number) {
    if (action === 'flipperL' || action === 'flipperR' || action === 'plunger') {
      if (down && action !== 'plunger' && !this.input[action] && !this.sim.tilted) this.sound('flipper');
      this.input[action] = down;
      if (down && action !== 'plunger' && !this.sim.tilted) this.rules?.shiftLanes(action === 'flipperL' ? -1 : 1);
      return;
    }
    if (!down) return;
    const open = this.state.selected !== null;
    if (action === 'magnetL') this.sim.magnet('L');
    if (action === 'magnetR') this.sim.magnet('R');
    if (action === 'coin') { if (this.state.game) this.pause(); else this.toggleStrip(); }
    if (action === 'player' && !open) this.pause();
    if (action === 'player' && open) { this.state.selected = (this.state.selected! + 1) % (RESET_ROW + 1); this.drawStrip(); }
    if (action === 'nudgeL' || action === 'nudgeR') {
      const dir = action === 'nudgeL' ? -1 : 1;
      if (open) this.adjust(dir);
      // Pushing the cabinet from the left moves the ball to the right.
      else if (this.sim.nudge(-dir as 1 | -1)) this.view.shake(-dir, now);
    }
  }

  private advance(now: number) {
    const { sim, state, rules } = this;
    const waitingBall = sim.balls.some((b) => b.layer === layout.plunger.layer);
    if (rules?.extra && !waitingBall && sim.time >= this.nextExtra) {
      rules.extra--;
      sim.autoLaunch();
      this.nextExtra = sim.time + EXTRA_BALL_SECONDS;
    }
    if (!sim.balls.length && !rules?.extra) {
      if (this.emptySince === -Infinity) {
        this.emptySince = sim.time;
        if (state.ball > 0 && !state.saved) rules?.endBall(sim.tilted);
      }
      const pause = sim.time - this.emptySince;
      const { game } = state;
      if (game && !state.saved && state.ball >= game.balls * game.players.length) {
        if (!state.over) { state.over = true; this.report(); }
        this.done = pause > OVER_SECONDS;
      } else if (state.ball === 0 || pause > (rules && !state.saved ? NEXT_BALL_SECONDS : 0.8)) {
        sim.serve();
        // The time keeps counting after a save, so one ball cannot be saved forever.
        if (!state.saved) {
          state.ball++;
          state.seconds = 0;
          if (state.game) rules?.startBall(turn(state).index);
        }
        state.saved = false;
        this.emptySince = -Infinity;
      }
    }
    sim.step(this.input);
    const { shots } = state;
    for (const e of sim.events) {
      if (e.type === 'hit') this.view.flash(e.id, now);
      const cue = eventCue(e);
      if (cue) this.sound(cue);
      if (cue === 'bumper' || cue === 'sling' || cue === 'target') this.view.burst(e.x, e.y, now);
      const before = rules?.p.score ?? 0;
      if (e.type === 'search') state.searches++;
      if (!sim.tilted) rules?.event(e, sim.time);
      const gained = (rules?.p.score ?? 0) - before;
      if (gained >= POPUP_POINTS) this.view.popup(e.x, e.y, num(gained), now);
      if (e.type === 'drain' && state.game && !sim.tilted && !rules?.drained()
        && !sim.balls.length && !rules?.extra && state.seconds < state.game.ballSave) state.saved = true;
      if (e.type === 'hit' && e.id === 'virus') shots.virus++;
      if (e.type === 'hit' && e.id.startsWith('turbo')) shots.turbo++;
      if (e.type === 'hole') shots.cd++;
      if ((e.id === 'orbitL' || e.id === 'orbitR') && e.dir === 1) shots[e.id]++;
      if (e.id === 'rampLExit' || e.id === 'rampRExit') shots[e.id.slice(0, 5) as 'rampL'].made++;
      if (e.id === 'rampLFail' || e.id === 'rampRFail') shots[e.id.slice(0, 5) as 'rampL'].missed++;
    }
    sim.events.length = 0;
    state.inLane = sim.balls.length > 0 && sim.balls.every((b) => b.layer === layout.plunger.layer);
    rules?.balls(sim.balls.length + rules.extra);
    rules?.tick(STEP_MS / 1000, sim.balls.length > 0 && !state.inLane && !sim.tilted);
    if (rules && rules.said !== this.said) {
      this.said = rules.said;
      const { cue } = rules;
      if (cue) this.sound(cue);
      if (cue === 'crash' || cue === 'win') this.view.celebrate(now);
    }
    if (sim.balls.length && !state.inLane) state.seconds += STEP_MS / 1000;
    state.bestSeconds = Math.max(state.bestSeconds, state.seconds);
  }

  private lastKey = '';
  private updateState() {
    const { state, sim, rules } = this;
    state.play = rules && {
      players: rules.players, index: rules.index, turboLeft: Math.ceil(rules.turboLeft), message: rules.message, goal: rules.goal(),
      mode: rules.mode && { ...rules.mode, ...('left' in rules.mode ? { left: Math.ceil(rules.mode.left) } : {}), ...('landing' in rules.mode ? { landing: Math.ceil(rules.mode.landing) } : {}) },
    };
    this.view.lamps = rules?.lamps() ?? {};
    this.view.stage = (rules ? rules.p.graphics : 2) as 0 | 1 | 2;
    this.view.lessFlash = this.lessFlash;
    state.charges = { ...sim.charges };
    state.tilted = sim.tilted;
    const several = state.game !== null && state.game.players.length > 1;
    const text = state.over ? tr('ENDE', 'THE END') : state.saved ? tr('GERETTET', 'SAVED') : sim.tilted ? 'TILT' : several && state.inLane && state.ball ? turn(state).player : '';
    const shown = text || state.play?.message || '';
    if (this.message.textContent !== shown) {
      this.message.textContent = shown;
      // Messages of the rules appear while the ball runs, so they stay small and see-through.
      this.message.className = text ? 'd' : 'd say';
    }
    this.drawOverlay();
    // The time changes all the time, so report it only once per second.
    const key = JSON.stringify([state.game, state.saved, state.over, state.ball, state.inLane, Math.floor(state.seconds), state.play, state.pause, state.result, state.shots, state.charges, state.tilted, state.searches]);
    if (key !== this.lastKey) { this.lastKey = key; this.changed(); }
  }

  private overlayShown = '';
  private drawOverlay() {
    const { state } = this;
    const list = state.pause !== null ? pauseItems() : state.result !== null ? resultItems() : null;
    const p = state.play?.players[state.play.index];
    const hud = this.alone && p && state.selected === null ? `${turn(state).player}  ${num(p.score)}` : '';
    if (this.hud.textContent !== hud) this.hud.textContent = hud;
    const ranking = this.alone && state.result !== null ? ranked(state).map((r) => `<p>${r.rank}. ${esc(r.name)} ${num(r.score)}</p>`).join('') : '';
    const html = list ? `<h2>${state.pause !== null ? 'PAUSE' : tr('SPIEL VORBEI', 'GAME OVER')}</h2>${ranking}
      <ul>${list.map((t, i) => `<li class="${i === (state.pause ?? state.result) ? 'on' : ''}">${t}</li>`).join('')}</ul><p class="hint">${tr('Flipper wählen, Grün bestätigt', 'Flippers choose, green confirms')}</p>` : '';
    if (html === this.overlayShown) return;
    this.overlay.innerHTML = this.overlayShown = html;
    this.overlay.hidden = !html;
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
      this.state.notice = tr('tisch.json hat einen Tippfehler. Die alten Werte gelten weiter.', 'tisch.json has a typing error. The old values still apply.');
      this.changed();
    }
  }

  private drawStrip() {
    const i = this.state.selected;
    this.root.classList.toggle('tuning', i !== null);
    if (i !== null) {
      const s = SLIDERS[i];
      const [label, value] = [this.strip.querySelector('span')!, this.strip.querySelector('b')!];
      label.textContent = s ? s.label : tr('Standardwerte', 'Defaults');
      value.textContent = s ? formatValue(this.sim.tuning[s.key]) : tr('Gelb rechts', 'Right yellow');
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
