// The menu of the machine: pages, selection and what each button does. Knows nothing about
// screens or files. Both windows use it: the playfield runs it, the score window draws its state.
import type { Player, ScoreEntry, Settings } from '../engine/cabinet';
import { DEFAULT_TUNING, formatValue, LIMITS, SLIDERS, stepTuning, type Tuning } from '../engine/tuning';

export type MenuKey = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back' | 'player';

export const TABLES = [
  { id: 'bootsektor', name: 'Bootsektor', text: 'Installiere fünf Spiele und besiege den Virus!', ready: true },
  { id: 'flutlicht', name: 'Flutlicht', text: '', ready: false },
  { id: 'schwarzstrom', name: 'Schwarzstrom', text: '', ready: false },
] as const;
export const MAIN_ITEMS = ['Spieler', 'Bestenliste', 'Einstellungen', 'Beenden'] as const;
export const CATEGORIES = ['Spieler', 'Spiel', 'Ton und Bild', 'Spielgefühl', 'Tasten', 'System'] as const;
export type Category = (typeof CATEGORIES)[number];
export const MAX_PLAYERS = 4;
export const NAME_LENGTH = 8;
export const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÜ'];
export const ERASE = LETTERS.length;
export const DONE = ERASE + 1;
export const GRID = 11;
/** After this time without a button the start picture returns. */
export const IDLE_MS = 90_000;

/** What the menu needs to know. The owner of the data passes it in, the menu never changes it. */
export interface MenuData {
  settings: Settings;
  tuning: Tuning;
  players: readonly Player[];
  scores: Readonly<Record<string, readonly ScoreEntry[]>>;
  canAutostart: boolean;
}

/** What the program has to do after a button. */
export type Effect =
  | { type: 'settings'; patch: Partial<Settings> }
  | { type: 'tuning'; tuning: Tuning }
  | { type: 'players'; players: Player[] }
  | { type: 'play'; ids: string[] }
  | { type: 'try' | 'check' | 'setup' | 'quit' };

export interface Slot {
  /** Chosen player, or null while choosing. */
  player: string | null;
  cursor: number;
}
export interface Confirm {
  title: string;
  question: string;
  text: string;
  no: string;
  yes: string;
  selected: 0 | 1;
  action: { type: 'quit' | 'reset' } | { type: 'delete'; id: string };
  from: Page;
}
export type Page = 'start' | 'main' | 'players' | 'name' | 'scores' | 'settings' | 'confirm';
export interface MenuState {
  page: Page;
  main: { row: 0 | 1; table: number; item: number };
  slots: Slot[];
  /** Name being typed, in capitals. The id is set while renaming. */
  name: { text: string; cursor: number; id: string | null; from: 'players' | 'settings'; error: string };
  scoreTable: number;
  /** The row is null while the category list on the left is active. */
  settings: { category: number; row: number | null; remove: boolean };
  confirm: Confirm | null;
  notice: string;
}

// ---- settings pages ----
export interface Row {
  label: string;
  value?: string;
  /** Bar from 0 to 100. */
  bar?: number;
  step?: (dir: 1 | -1) => Effect;
  enter?: Effect | { type: 'new' } | { type: 'reset' };
  player?: Player;
}

const GAME_DEFAULTS = { balls: 3, ballSave: 15, magnetSaves: 1 };
const SETTING_DEFAULTS: Partial<Settings> = {
  ...GAME_DEFAULTS, music: 70, effects: 80, lessFlash: false, stretch: false, swap: false, rotation: 'auto', autostart: false,
};
const ROTATIONS = ['auto', 0, 90, 270] as const;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const wrap = (v: number, n: number) => ((v % n) + n) % n;
const yes = (v: boolean) => (v ? 'Ja' : 'Nein');

export function settingRows(category: Category, d: MenuData): Row[] {
  const s = d.settings;
  const number = (key: 'balls' | 'ballSave' | 'magnetSaves' | 'music' | 'effects', step: number, min: number, max: number) =>
    (dir: 1 | -1): Effect => ({ type: 'settings', patch: { [key]: clamp(s[key] + dir * step, min, max) } });
  const toggle = (key: 'lessFlash' | 'stretch' | 'swap' | 'autostart') => (): Effect => ({ type: 'settings', patch: { [key]: !s[key] } });
  switch (category) {
    case 'Spieler':
      return [...d.players.map((player) => ({ label: player.name, player })), { label: 'Neuer Spieler', enter: { type: 'new' } }];
    case 'Spiel':
      return [
        { label: 'Bälle pro Spieler', value: String(s.balls), step: number('balls', 1, 1, 9) },
        { label: 'Ball-Rettung am Anfang', value: s.ballSave ? `${s.ballSave} Sekunden` : 'Aus', step: number('ballSave', 5, 0, 60) },
        { label: 'Rütteln ohne Tilt', value: `${formatValue(d.tuning.nudgeLimit)}-mal`,
          step: (dir) => ({ type: 'tuning', tuning: { ...d.tuning, nudgeLimit: clamp(Math.round(d.tuning.nudgeLimit) + dir, ...LIMITS.nudgeLimit) } }) },
        { label: 'Magnet-Rettungen je Seite', value: s.magnetSaves ? `${s.magnetSaves} pro Ball` : 'Aus', step: number('magnetSaves', 1, 0, 3) },
        { label: 'Standardwerte', enter: { type: 'settings', patch: GAME_DEFAULTS } },
      ];
    case 'Ton und Bild':
      return [
        { label: 'Musik', value: `${s.music} %`, bar: s.music, step: number('music', 10, 0, 100) },
        { label: 'Effekte', value: `${s.effects} %`, bar: s.effects, step: number('effects', 10, 0, 100) },
        { label: 'Weniger Blitzen', value: s.lessFlash ? 'An' : 'Aus', step: toggle('lessFlash') },
        { label: 'Spielfeld-Rand', value: s.stretch ? 'Bild füllt alles' : 'Schwarz', step: toggle('stretch') },
        { label: 'Bildschirme tauschen', value: yes(s.swap), step: toggle('swap') },
        { label: 'Spielfeld drehen', value: s.rotation === 'auto' ? 'Automatisch' : `${s.rotation} Grad`,
          step: (dir) => ({ type: 'settings', patch: { rotation: ROTATIONS[wrap(ROTATIONS.indexOf(s.rotation) + dir, ROTATIONS.length)] } }) },
      ];
    case 'Spielgefühl':
      return [
        ...SLIDERS.map(({ key, label }): Row => {
          const [min, max] = LIMITS[key];
          return { label, value: formatValue(d.tuning[key]), bar: ((d.tuning[key] - min) / (max - min)) * 100,
            step: (dir) => ({ type: 'tuning', tuning: stepTuning(d.tuning, key, dir) }) };
        }),
        { label: 'Ausprobieren', value: 'Ball starten', enter: { type: 'try' } },
        { label: 'Standardwerte', enter: { type: 'tuning',
          tuning: { ...d.tuning, ...Object.fromEntries(SLIDERS.map(({ key }) => [key, DEFAULT_TUNING[key]])) } } },
      ];
    case 'Tasten':
      return [{ label: 'Tasten neu einrichten', enter: { type: 'setup' } }];
    case 'System':
      return [
        { label: 'Autostart', value: yes(s.autostart), step: toggle('autostart') },
        { label: 'Prüfprogramm', value: 'öffnen', enter: { type: 'check' } },
        { label: 'Alle Einstellungen zurücksetzen', enter: { type: 'reset' } },
      ];
  }
}

/** Players that a slot can still choose. After them comes the line for a new name. */
export function offered(state: MenuState, players: readonly Player[]): Player[] {
  return players.filter((p) => !state.slots.some((s) => s.player === p.id));
}

export const allReady = (state: MenuState) => state.slots.length > 0 && state.slots.every((s) => s.player !== null);

/** "IDA" is stored as "Ida". */
export const properName = (text: string) => text.charAt(0) + text.slice(1).toLocaleLowerCase('de');
const same = (a: string, b: string) => a.toLocaleLowerCase('de') === b.toLocaleLowerCase('de');

const fresh = (): MenuState => ({
  page: 'start',
  main: { row: 0, table: 0, item: 0 },
  slots: [],
  name: { text: '', cursor: 0, id: null, from: 'players', error: '' },
  scoreTable: 0,
  settings: { category: 0, row: null, remove: false },
  confirm: null,
  notice: '',
});

export class Menu {
  state = fresh();
  private last = 0;

  constructor(private newId: () => string) {}

  /** True if holding the button should repeat it. Never for switches such as swapping the screens. */
  repeats(key: MenuKey, d: MenuData): boolean {
    const { page } = this.state;
    if (key === 'up' || key === 'down') return page === 'players' || page === 'settings' || page === 'name';
    if (key !== 'left' && key !== 'right') return false;
    return page === 'name' || (page === 'settings' && this.row(d)?.bar !== undefined);
  }

  /** Returns true when the start picture came back. */
  tick(now: number): boolean {
    if (this.state.page === 'start' || now - this.last < IDLE_MS) return false;
    this.state = fresh();
    return true;
  }

  /** Call when the menu appears again after a game or another screen. */
  wake(now: number) { this.last = now; }

  toMain() { this.state = { ...fresh(), page: 'main' }; }

  press(key: MenuKey, d: MenuData, now: number): Effect[] {
    this.last = now;
    this.state.notice = '';
    switch (this.state.page) {
      case 'start': if (key === 'ok') this.toMain(); return [];
      case 'main': return this.main(key);
      case 'players': return this.players(key, d);
      case 'name': return this.name(key, d);
      case 'scores': return this.scores(key);
      case 'settings': return this.settings(key, d);
      case 'confirm': return this.confirm(key, d);
    }
  }

  private main(key: MenuKey): Effect[] {
    const m = this.state.main;
    const dir = key === 'left' ? -1 : key === 'right' ? 1 : 0;
    if (key === 'up') m.row = 0;
    if (key === 'down') m.row = 1;
    if (m.row === 0) m.table = wrap(m.table + dir, TABLES.length);
    else m.item = wrap(m.item + dir, MAIN_ITEMS.length);
    if (key === 'back') this.state = fresh();
    if (key !== 'ok') return [];
    if (m.row === 0) {
      const table = TABLES[m.table];
      if (table.ready) { this.state.slots = [{ player: null, cursor: 0 }]; this.state.page = 'players'; }
      else this.state.notice = `${table.name} ist noch nicht fertig.`;
      return [];
    }
    const item = MAIN_ITEMS[m.item];
    if (item === 'Spieler') this.openSettings(0);
    if (item === 'Bestenliste') { this.state.scoreTable = m.table; this.state.page = 'scores'; }
    if (item === 'Einstellungen') this.openSettings(null);
    if (item === 'Beenden') {
      this.ask({ title: 'Beenden', question: 'Programm beenden?', text: 'Danach siehst du wieder Windows.', no: 'Abbrechen', yes: 'Beenden', action: { type: 'quit' } });
    }
    return [];
  }

  private openSettings(row: number | null) {
    this.state.settings = { category: 0, row, remove: false };
    this.state.page = 'settings';
  }

  // ---- who plays ----
  private players(key: MenuKey, d: MenuData): Effect[] {
    const { slots } = this.state;
    const slot = slots[slots.length - 1];
    const list = offered(this.state, d.players);
    const choosing = slot.player === null;
    if (choosing && (key === 'up' || key === 'down')) slot.cursor = wrap(slot.cursor + (key === 'up' ? -1 : 1), list.length + 1);
    if (key === 'back') {
      if (!choosing) { slot.player = null; slot.cursor = 0; }
      else if (slots.length > 1) slots.pop();
      else this.state.page = 'main';
    }
    if (key === 'player' && (!choosing || list[slot.cursor])) {
      if (choosing) slot.player = list[slot.cursor].id;
      if (slots.length < MAX_PLAYERS) slots.push({ player: null, cursor: 0 });
    }
    if (key === 'ok') {
      if (!choosing) return [{ type: 'play', ids: slots.map((s) => s.player!) }];
      if (list[slot.cursor]) slot.player = list[slot.cursor].id;
      else this.openName(null, 'players');
    }
    return [];
  }

  // ---- typing a name ----
  private openName(player: Player | null, from: 'players' | 'settings') {
    const text = (player?.name ?? '').toLocaleUpperCase('de').slice(0, NAME_LENGTH);
    this.state.name = { text, cursor: 0, id: player?.id ?? null, from, error: '' };
    this.state.page = 'name';
  }

  private name(key: MenuKey, d: MenuData): Effect[] {
    const n = this.state.name;
    if (key === 'left' || key === 'right') n.cursor = wrap(n.cursor + (key === 'left' ? -1 : 1), DONE + 1);
    if (key === 'up' || key === 'down') n.cursor = moveRow(n.cursor, key === 'up' ? -1 : 1);
    if (key === 'back') this.state.page = n.from;
    if (key !== 'ok') return [];
    n.error = '';
    if (n.cursor === ERASE) n.text = n.text.slice(0, -1);
    else if (n.cursor < ERASE) {
      if (n.text.length < NAME_LENGTH) n.text += LETTERS[n.cursor];
      if (n.text.length === NAME_LENGTH) n.cursor = DONE;
    } else return this.finishName(d);
    return [];
  }

  private finishName(d: MenuData): Effect[] {
    const n = this.state.name;
    if (!n.text) { n.error = 'Wähle mindestens einen Buchstaben.'; return []; }
    if (d.players.some((p) => p.id !== n.id && same(p.name, n.text))) { n.error = 'Diesen Namen gibt es schon.'; return []; }
    this.state.page = n.from;
    const old = d.players.find((p) => p.id === n.id);
    if (old) {
      if (same(old.name, n.text)) return [];
      return [{ type: 'players', players: d.players.map((p) => (p === old ? { id: p.id, name: properName(n.text) } : p)) }];
    }
    const player = { id: this.newId(), name: properName(n.text) };
    if (n.from === 'players') this.state.slots[this.state.slots.length - 1].player = player.id;
    else this.state.settings.row = d.players.length;
    return [{ type: 'players', players: [...d.players, player] }];
  }

  private scores(key: MenuKey): Effect[] {
    if (key === 'left' || key === 'right') this.state.scoreTable = wrap(this.state.scoreTable + (key === 'left' ? -1 : 1), TABLES.length);
    if (key === 'back' || key === 'ok') this.state.page = 'main';
    return [];
  }

  // ---- settings ----
  private row(d: MenuData): Row | undefined {
    const { category, row } = this.state.settings;
    return row === null ? undefined : settingRows(CATEGORIES[category], d)[row];
  }

  private settings(key: MenuKey, d: MenuData): Effect[] {
    const s = this.state.settings;
    const dir = key === 'up' || key === 'left' ? -1 : 1;
    if (s.row === null) {
      if (key === 'up' || key === 'down') s.category = wrap(s.category + dir, CATEGORIES.length);
      if (key === 'ok' || key === 'right') s.row = 0;
      if (key === 'back') this.state.page = 'main';
      return [];
    }
    if (key === 'back') { s.row = null; return []; }
    if (key === 'up' || key === 'down') {
      s.row = wrap(s.row + dir, settingRows(CATEGORIES[s.category], d).length);
      s.remove = false;
      return [];
    }
    const row = this.row(d);
    if (!row) return [];
    if (key === 'left' || key === 'right') {
      if (row.player) s.remove = !s.remove;
      return row.step ? [row.step(dir)] : [];
    }
    if (key !== 'ok') return [];
    if (row.player) {
      if (!s.remove) this.openName(row.player, 'settings');
      else {
        this.ask({ title: 'Spieler löschen', question: `${row.player.name} löschen?`,
          text: 'Der Name steht dann nicht mehr zur Auswahl. Die Einträge in der Bestenliste bleiben.',
          no: 'Behalten', yes: 'Löschen', action: { type: 'delete', id: row.player.id } });
      }
      return [];
    }
    if (!row.enter) return [];
    if (row.enter.type === 'new') { this.openName(null, 'settings'); return []; }
    if (row.enter.type === 'reset') {
      this.ask({ title: 'Zurücksetzen', question: 'Alles zurücksetzen?', text: 'Alle Einstellungen bekommen ihre Standardwerte. Tasten, Spieler und Bestenlisten bleiben.',
        no: 'Behalten', yes: 'Zurücksetzen', action: { type: 'reset' } });
      return [];
    }
    if (row.label === 'Standardwerte') this.state.notice = 'Standardwerte sind eingestellt.';
    // The nudge limit is a table value, so this line resets two places.
    if (CATEGORIES[s.category] === 'Spiel') return [row.enter, { type: 'tuning', tuning: { ...d.tuning, nudgeLimit: DEFAULT_TUNING.nudgeLimit } }];
    return [row.enter];
  }

  // ---- questions ----
  private ask(c: Omit<Confirm, 'selected' | 'from'>) {
    this.state.confirm = { ...c, selected: 0, from: this.state.page };
    this.state.page = 'confirm';
  }

  private confirm(key: MenuKey, d: MenuData): Effect[] {
    const c = this.state.confirm!;
    if (key === 'left' || key === 'right') c.selected = c.selected ? 0 : 1;
    if (key !== 'ok' && key !== 'back') return [];
    this.state.page = c.from;
    this.state.confirm = null;
    if (key === 'back' || c.selected === 0) return [];
    if (c.action.type === 'quit') return [{ type: 'quit' }];
    if (c.action.type !== 'delete') {
      this.state.notice = 'Standardwerte sind eingestellt.';
      return [{ type: 'settings', patch: SETTING_DEFAULTS }, { type: 'tuning', tuning: { ...DEFAULT_TUNING } }];
    }
    const { id } = c.action;
    this.state.settings.row = 0;
    this.state.settings.remove = false;
    return [{ type: 'players', players: d.players.filter((p) => p.id !== id) }];
  }
}

/** The last grid row holds 7 letters and two keys of double width. */
function moveRow(cursor: number, dir: 1 | -1): number {
  const at = cursor < ERASE ? { row: Math.floor(cursor / GRID), col: cursor % GRID } : { row: 2, col: cursor === ERASE ? 7 : 9 };
  const row = wrap(at.row + dir, 3);
  if (row === 2 && at.col >= 7) return at.col < 9 ? ERASE : DONE;
  return row * GRID + at.col;
}
