import '../engine/fonts';
import '../style.css';
import { createBus } from '../engine/bus';
import type { CabinetInfo, Player, Rotation, Settings } from '../engine/cabinet';
import { FpsMeter } from '../engine/fps';
import { HoldDetector } from '../engine/hold';
import { ACTIONS, type Action, actionFor, describeSignal, InputSource, padMissing, setupComplete, type SignalEvent } from '../engine/input';
import { ButtonSetup } from '../engine/setup';
import { esc, fitStage } from '../engine/stage';
import { setLanguage, tr } from '../engine/i18n';
import { buildReport, displayText, fpsText } from '../check/report';
import type { CheckState } from '../check/state';
import { Menu, type Effect, type MenuData, type MenuKey } from '../menu/model';
import { fieldHtml } from '../menu/view';
import { Sound } from './sound';
import { TableScreen, type Game } from './table-screen';

const cab = window.cabinet;

/** A plain browser has no cabinet API. Good enough to work on the look. */
const browserInfo: CabinetInfo = {
  settings: {
    version: 2, bindings: {}, swap: false, rotation: 'auto',
    balls: 3, ballSave: 15, magnetSaves: 1, music: 70, effects: 80, lessFlash: false, stretch: false, autostart: false, language: 'de',
  },
  players: [{ id: 'p1', name: 'Ida' }, { id: 'p2', name: 'Timo' }, { id: 'p3', name: 'Clara' }],
  scores: {},
  canAutostart: false,
  rotation: 0,
  windowed: true, portable: false,
  displays: { playfield: null, score: null, count: 1 },
  system: { windows: 'Browser', cpu: '', memoryGb: 0, app: 'dev' },
};

function gpuName(): string {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return tr('kein WebGL, Grafiktreiber prüfen', 'no WebGL, check the graphics driver');
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return name;
}

const menu = new Menu(() => crypto.randomUUID().slice(0, 8));
const firstInfo = cab ? await cab.info() : browserInfo;
setLanguage(firstInfo.settings.language);
const state: CheckState = {
  screen: 'check',
  menu: menu.state,
  setup: { index: 0, message: '', remaining: null },
  info: firstInfo,
  gpu: gpuName(),
  fps: { playfield: null, score: null },
  pads: [], padMissing: false, pressed: [], seen: [], longest: {}, lastSignal: '', hold: null, reportSaved: '', table: null,
};
let setup: ButtonSetup | null = null;
const quitRule = { id: 'quit', actions: ['coin' as const, 'player' as const] };
/** Where the button setup returns to. */
let afterSetup: 'check' | 'menu' = 'check';
const tableHolds = new HoldDetector([{ id: 'menu', actions: ['player'] }, quitRule]);
const menuHolds = new HoldDetector([quitRule]);
const checkHolds = new HoldDetector([
  { id: 'menu', actions: ['player'] },
  { id: 'setup', actions: ['plunger'] },
  { id: 'swap', actions: ['nudgeL'] },
  { id: 'rotate', actions: ['nudgeR'] },
  quitRule,
]);
const holds = () => ({ table: tableHolds, menu: menuHolds, check: checkHolds, setup: checkHolds })[state.screen];

// ---- state and drawing ----
const bus = createBus<CheckState>();
let rev = 0;
let dirty = true;
const publish = () => bus.send({ type: 'state', state: { ...state, rev } });
bus.onMessage((m) => {
  if (m.type === 'hello') publish();
  if (m.type === 'stats') { state.fps.score = m.fps; dirty = true; }
});

const stage = document.getElementById('stage')!;
stage.innerHTML = '<div id="pf"><div id="top" style="display:contents"></div><canvas width="960" height="120"></canvas><div id="rest" style="display:contents"></div></div><div id="table" hidden></div><div id="menu" hidden></div>';
const pf = document.getElementById('pf')!;
// The table labels are painted once, so their font has to be there first.
await Promise.all(['600 17px "IBM Plex Mono"', '20px VT323'].map((f) => document.fonts.load(f)));
const tableRoot = document.getElementById('table')!;
const sound = new Sound();
const table = new TableScreen(tableRoot, () => { dirty = true; }, (text) => void cab?.saveTuning(text),
  // After trying the ball feel, the settings are still open.
  () => toMenu(table.state.game !== null), (list) => void store({}, cab?.addScores('bootsektor', list)),
  (cue) => sound.play(cue));
state.table = table.state;
const refit = fitStage(stage, 1080, 1920, () => state.info.rotation, (scale) => table.resize(scale), () => state.info.settings.stretch);
table.loadTuning(cab ? await cab.loadTuning() : null);
cab?.onTuning((text) => table.loadTuning(text));
const top_ = document.getElementById('top')!;
const rest = document.getElementById('rest')!;
const canvas = pf.querySelector('canvas')!;
const menuRoot = document.getElementById('menu')!;
let menuShown = '';

function draw() {
  const inMenu = state.screen === 'menu';
  document.body.classList.toggle('menu', inMenu);
  menuRoot.hidden = !inMenu;
  if (inMenu) {
    const { displays, windowed } = state.info;
    const html = fieldHtml(menu.state, menuData(), state.padMissing, !windowed && !displays.score);
    if (html !== menuShown) menuRoot.innerHTML = menuShown = html;
  }
  pf.style.display = state.screen === 'table' || inMenu ? 'none' : '';
  tableRoot.hidden = state.screen !== 'table';
  document.body.style.cursor = state.screen === 'table' && state.table?.selected != null ? 'default' : '';
  if (state.screen === 'table' || inMenu) return;
  canvas.hidden = state.screen === 'setup';
  canvas.style.display = canvas.hidden ? 'none' : 'block';
  if (state.screen === 'setup') drawSetup();
  else drawCheck();
}

function drawSetup() {
  const a = ACTIONS[Math.min(state.setup.index, ACTIONS.length - 1)];
  const { remaining, message, index } = state.setup;
  top_.innerHTML = `<h1>${tr('Tasten einrichten', 'Set up buttons')}</h1><p>${tr('Taste', 'Button')} ${index + 1} ${tr('von', 'of')} ${ACTIONS.length}</p>
    <div class="bar"><i style="width:${(index / ACTIONS.length) * 100}%"></i></div>`;
  rest.innerHTML = `<section class="win"><h2>${tr('Drück jetzt', 'Press now')}</h2><div><p class="d big">${a.label}</p>
    <p style="font-size:42px;margin-top:20px">${a.where}</p></div></section>
    ${message ? `<p style="font-size:38px;color:#ffb52e">${message}</p>` : ''}
    <p style="font-size:34px">${remaining === null ? tr('Diese Taste wird gebraucht.', 'This button is required.') : tr(`Gibt es diese Taste nicht? Dann warte noch ${remaining} Sekunden.`, `No such button? Then wait ${remaining} more seconds.`)}</p>`;
}

const holdText = () => [
  ['menu', tr('Männchen', 'Player'), tr('Zum Menü (oder 3-mal schnell drücken)', 'Main menu (or press 3 times quickly)')],
  ['setup', tr('Grün', 'Green'), tr('Tasten neu einrichten', 'Set up buttons again')],
  ['swap', tr('Gelb links', 'Left yellow'), tr('Bildschirme tauschen', 'Swap screens')],
  ['rotate', tr('Gelb rechts', 'Right yellow'), tr('Spielfeld drehen', 'Rotate playfield')],
  ['quit', tr('COIN + Männchen', 'COIN + Player'), tr('Programm beenden', 'Quit the program')],
];

function drawCheck() {
  const i = state.info;
  top_.innerHTML = `<h1>${tr('Prüfprogramm', 'Hardware check')}</h1>
    <section class="win ${state.padMissing ? 'red' : ''}"><h2>${state.padMissing ? tr('Tasten nicht gefunden: USB-Kabel prüfen', 'Buttons not found: check the USB cable') : tr('Tasten: jede einmal drücken', 'Buttons: press each one once')}</h2><div>
    <ul class="keys">${ACTIONS.map((a) => `<li class="${state.seen.includes(a.id) ? 'seen' : ''} ${state.pressed.includes(a.id) ? 'on' : ''}" data-action="${a.id}"><b>${a.label}${state.seen.includes(a.id) ? ' ✓' : ''}</b>${esc(describeSignal(i.settings.bindings[a.id]))}</li>`).join('')}</ul>
    <p style="margin-top:16px;font-size:26px">${tr('Letztes Signal', 'Last signal')}: ${esc(state.lastSignal || tr('noch keins', 'none yet'))}</p></div></section>
    <p>${tr('Läuft der Ball gleichmäßig, ohne Ruckeln?', 'Does the ball move smoothly, without stutter?')}</p>`;
  rest.innerHTML = `<section class="win"><h2>${tr('Rechner', 'Computer')}</h2><div style="font-size:25px"><dl>
    <dt>${tr('Spielfeld', 'Playfield')}</dt><dd>${displayText(i.displays.playfield)}</dd>
    <dt>${tr('Bildrate', 'Frame rate')}</dt><dd>${fpsText(state.fps.playfield)}</dd>
    <dt>${tr('Anzeige', 'Score screen')}</dt><dd>${displayText(i.displays.score)}</dd>
    <dt>${tr('Grafik', 'Graphics')}</dt><dd>${esc(state.gpu)}</dd>
    <dt>${tr('Bericht', 'Report')}</dt><dd>${esc(state.reportSaved || tr('wird gespeichert', 'saving'))}</dd></dl></div></section>
    <div class="holds"><p>${tr('3 Sekunden halten', 'Hold for 3 seconds')}:</p>${holdText().map(([id, key, text]) => `<p><b>${key}</b> ${text}</p>${state.hold?.id === id ? `<div class="bar"><i style="width:${state.hold.value * 100}%"></i></div>` : ''}`).join('')}</div>`;
}

// ---- actions ----
let changes = 0;
/** Shows the change at once and stores it. A late answer never overwrites a newer change. */
async function store(local: Partial<CabinetInfo>, save?: Promise<CabinetInfo>) {
  const n = ++changes;
  state.info = { ...state.info, ...local };
  setLanguage(state.info.settings.language);
  dirty = true;
  const info = await save;
  if (info && n === changes) state.info = info;
  setLanguage(state.info.settings.language);
  refit();
  dirty = true;
}
const save = (patch: Partial<Settings>) => store({ settings: { ...state.info.settings, ...patch } }, cab?.saveSettings(patch));
const savePlayers = (players: Player[]) => store({ players }, cab?.savePlayers(players));

const menuData = (): MenuData => ({ ...state.info, tuning: table.sim.tuning });

function runEffect(e: Effect) {
  if (e.type === 'settings') void save(e.patch);
  if (e.type === 'tuning') table.tune(e.tuning);
  if (e.type === 'players') void savePlayers(e.players);
  if (e.type === 'try') play(null);
  if (e.type === 'play') {
    const { players, settings } = state.info;
    const chosen = e.ids.flatMap((id) => players.find((p) => p.id === id) ?? []);
    play({ players: chosen.map(({ id, name }) => ({ id, name })), balls: settings.balls, ballSave: settings.ballSave });
    // Recently used names come first next time.
    void savePlayers([...chosen, ...players.filter((p) => !chosen.includes(p))]);
  }
  if (e.type === 'check' || e.type === 'setup' || e.type === 'quit') run(e.type);
}

function play(game: Game | null) {
  const { displays, windowed, settings } = state.info;
  table.alone = !windowed && !displays.score;
  table.lessFlash = settings.lessFlash;
  table.start(performance.now(), game, state.info.settings.magnetSaves);
  show('table');
}

/** After a finished game the menu starts at the table choice, otherwise where it was left. */
function toMenu(fresh: boolean) {
  if (fresh || menu.state.page === 'start' || menu.state.page === 'players') menu.toMain();
  menu.wake(performance.now());
  show('menu');
}

const MENU_ACTIONS: Partial<Record<Action, MenuKey>> = {
  flipperL: 'up', flipperR: 'down', nudgeL: 'left', nudgeR: 'right', plunger: 'ok', coin: 'back', player: 'player',
};
const MENU_KEYS: Record<string, MenuKey> = {
  'key:ArrowUp': 'up', 'key:ArrowDown': 'down', 'key:ArrowLeft': 'left', 'key:ArrowRight': 'right',
  'key:Enter': 'ok', 'key:NumpadEnter': 'ok', 'key:Escape': 'back', 'key:KeyM': 'player',
};
let repeat: { signal: string; key: MenuKey; at: number } | null = null;

function pressMenu(key: MenuKey, now: number) {
  if (key !== 'player') sound.play(key === 'ok' || key === 'back' ? key : 'move');
  for (const e of menu.press(key, menuData(), now)) runEffect(e);
  dirty = true;
}

function startSetup() {
  afterSetup = state.screen === 'menu' ? 'menu' : 'check';
  repeat = null;
  setup = new ButtonSetup(performance.now());
  state.screen = 'setup';
  state.pressed = [];
  state.seen = [];
  dirty = true;
}

function run(id: string) {
  const s = state.info.settings;
  if (id === 'check') show(id);
  if (id === 'menu') { if (state.screen === 'table') table.leave(); else toMenu(false); }
  if (id === 'strip' && state.screen === 'table') table.toggleStrip();
  if (id === 'setup') startSetup();
  if (id === 'swap') void save({ swap: !s.swap });
  if (id === 'rotate') void save({ rotation: ({ 0: 270, 270: 90, 90: 0 } as const)[state.info.rotation] as Rotation });
  if (id === 'quit') cab?.quit();
}

function show(screen: 'check' | 'table' | 'menu') {
  holds().clear();
  state.screen = screen;
  repeat = null;
  state.pressed = [];
  state.hold = null;
  holds().clear();
  meter.reset();
  dirty = true;
}

const TAPS_MS = 1500;
let taps: number[] = [];
const downAt = new Map<Action, number>();
const REPEAT_AFTER_MS = 450;
const REPEAT_MS = 110;
const SERVICE: Record<string, string> = { 'key:F2': 'setup', 'key:F3': 'strip', 'key:F4': 'menu', 'key:F8': 'swap', 'key:F9': 'rotate', 'key:F10': 'quit' };

function onSignal({ signal, down }: SignalEvent, time: number) {
  const now = performance.now();
  const service = SERVICE[signal];
  if (service) {
    if (down && !(setup && service === 'menu')) run(service);
    return;
  }
  if (down) state.lastSignal = signal;
  if (state.screen !== 'table') dirty = true;
  if (setup) { if (down) setup.press(signal, now); return; }
  const action = actionFor(state.info.settings.bindings, signal);
  if (action && down) downAt.set(action, now);
  else if (action && downAt.has(action)) state.longest[action] = Math.max(state.longest[action] ?? 0, (now - downAt.get(action)!) / 1000);
  if (state.screen === 'menu') {
    if (!down && repeat?.signal === signal) repeat = null;
    const key = action ? MENU_ACTIONS[action] : MENU_KEYS[signal];
    if (key && down) {
      repeat = { signal, key, at: now + REPEAT_AFTER_MS };
      pressMenu(key, now);
      // The button may have left the menu. It must not count as held there.
      if (state.screen !== 'menu') return;
    }
  }
  if (state.screen === 'table' && table.waiting) {
    const key = action ? MENU_ACTIONS[action] : MENU_KEYS[signal];
    if (key && down) { sound.play(key === 'ok' || key === 'back' ? 'ok' : 'move'); table.menuKey(key); return; }
  }
  if (!action) return;
  // Three quick presses do the same as holding, for button boxes that cannot report a held button.
  if (state.screen === 'check' && action === 'player' && down) {
    taps = [...taps.filter((t) => now - t < TAPS_MS), now];
    if (taps.length === 3) { taps = []; run('menu'); return; }
  }
  holds().set(action, down, now);
  if (state.screen === 'table') table.press(action, down, time);
  state.pressed = state.pressed.filter((a) => a !== action);
  if (down) {
    state.pressed.push(action);
    if (!state.seen.includes(action)) state.seen.push(action);
  }
}

const input = new InputSource(onSignal);
cab?.onInfo((info) => { state.info = info; setLanguage(info.settings.language); meter.reset(); refit(); dirty = true; });
if (!setupComplete(state.info.settings.bindings)) startSetup();
else state.screen = 'menu';

// ---- loop ----
const meter = new FpsMeter();
const g = canvas.getContext('2d')!;
let lastSecond = -1;

function frame(t: number) {
  requestAnimationFrame(frame);
  meter.frame(t);
  const now = performance.now();
  if (setup) {
    setup.tick(now);
    const next = { index: setup.index, message: setup.message, remaining: setup.remaining(now) };
    if (JSON.stringify(next) !== JSON.stringify(state.setup)) { state.setup = next; dirty = true; }
    if (setup.done) {
      const bindings = setup.bindings;
      setup = null;
      holds().clear();
      if (afterSetup === 'menu') toMenu(false);
      else state.screen = 'check';
      void save({ bindings });
    }
  } else {
    const fired = holds().check(now);
    if (fired) run(fired);
    const p = holds().progress(now);
    const hold = p && p.value > 0.1 ? { id: p.id, value: Math.round(p.value * 20) / 20 } : null;
    if (hold?.id !== state.hold?.id || hold?.value !== state.hold?.value) { state.hold = hold; dirty = true; }
  }
  if (state.screen === 'menu') {
    if (repeat && now >= repeat.at && menu.repeats(repeat.key, menuData())) {
      repeat.at = now + REPEAT_MS;
      pressMenu(repeat.key, now);
    }
    if (menu.tick(now)) dirty = true;
  }
  const second = Math.floor(t / 1000);
  if (second !== lastSecond) {
    lastSecond = second;
    state.fps.playfield = meter.stats();
    state.pads = [...input.scanner.names];
    const missing = padMissing(state.info.settings.bindings, input.scanner.names);
    // Without buttons no ball should be lost.
    if (missing && !state.padMissing && state.screen === 'table') table.pause();
    state.padMissing = missing;
    dirty = true;
    if (state.screen !== 'setup' && state.fps.playfield && second % 5 === 0) void report();
  }
  if (state.screen === 'table') table.frame(now);
  const { music, effects } = state.info.settings;
  sound.volume(music, effects);
  // The start picture stays silent: the machine may stand in a living room for hours.
  if (state.screen === 'table') sound.setTrack(table.track, table.state.pause !== null);
  else sound.setTrack(state.screen === 'menu' && menu.state.page !== 'start' ? 'menu' : null);
  if (state.screen === 'check') {
    const x = 40 + 880 * (0.5 - 0.5 * Math.cos(t / 700));
    g.clearRect(0, 0, 960, 120);
    g.fillStyle = '#ffb52e';
    g.beginPath();
    g.arc(x, 60, 26, 0, Math.PI * 2);
    g.fill();
  }
  if (dirty) { dirty = false; rev++; state.menu = menu.state; draw(); publish(); }
}

// The score window gets the full state once per second, whatever happens in the loop above.
setInterval(publish, 1000);

async function report() {
  const text = buildReport(state, new Date(), input.worstPollMs);
  input.worstPollMs = 0;
  const where = (await cab?.saveReport(text).catch(() => null)) ?? tr('konnte nicht gespeichert werden', 'could not be saved');
  if (where !== state.reportSaved) { state.reportSaved = where; dirty = true; }
}

requestAnimationFrame(frame);
