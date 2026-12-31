// The menu of the machine: pages, selection and what each button does. Knows nothing about
// screens or files. Both windows use it: the playfield runs it, the score window draws its state.
import { tr } from '../engine/i18n';
import type { Player, ScoreEntry, Settings } from '../engine/cabinet';
import { DEFAULT_TUNING, formatValue, LIMITS, SLIDERS, stepTuning, type Tuning } from '../engine/tuning';

export type MenuKey = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back' | 'player';

export const TABLES = [
  { id: 'bootsektor', name: 'Bootsektor', get text() { return tr('Installiere fünf Spiele und besiege den Virus!', 'Install five games and beat the virus!'); }, ready: true },
  { id: 'flutlicht', name: 'Flutlicht', text: '', ready: false },
  { id: 'schwarzstrom', name: 'Schwarzstrom', text: '', ready: false },
] as const;
export const MAIN_ITEMS = ['Spieler', 'Bestenliste', 'Einstellungen', 'Beenden'] as const;
export const CATEGORIES = ['Spieler', 'Spiel', 'Ton und Bild', 'Spielgefühl', 'Tasten', 'System'] as const;
export type Category = (typeof CATEGORIES)[number];
/** The German word is the id of a page or button. This is how it is shown. */
const ENGLISH: Record<Category | (typeof MAIN_ITEMS)[number], string> = {
  'Spieler': 'Players', 'Bestenliste': 'High scores', 'Einstellungen': 'Settings', 'Beenden': 'Quit',
  'Spiel': 'Game', 'Ton und Bild': 'Sound & screen', 'Spielgefühl': 'Ball feel', 'Tasten': 'Buttons', 'System': 'System',
};
export const shown = (id: keyof typeof ENGLISH) => tr(id, ENGLISH[id]);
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
const yes = (v: boolean) => (v ? tr('Ja', 'Yes') : tr('Nein', 'No'));
const onOff = (v: boolean) => (v ? tr('An', 'On') : tr('Aus', 'Off'));
const standard = () => tr('Standardwerte', 'Defaults');

export function settingRows(category: Category, d: MenuData): Row[] {
  const s = d.settings;
  const number = (key: 'balls' | 'ballSave' | 'magnetSaves' | 'music' | 'effects', step: number, min: number, max: number) =>
    (dir: 1 | -1): Effect => ({ type: 'settings', patch: { [key]: clamp(s[key] + dir * step, min, max) } });
  const toggle = (key: 'lessFlash' | 'stretch' | 'swap' | 'autostart') => (): Effect => ({ type: 'settings', patch: { [key]: !s[key] } });
  switch (category) {
    case 'Spieler':
      return [...d.players.map((player) => ({ label: player.name, player })), { label: tr('Neuer Spieler', 'New player'), enter: { type: 'new' } }];
    case 'Spiel':
      return [
        { label: tr('Bälle pro Spieler', 'Balls per player'), value: String(s.balls), step: number('balls', 1, 1, 9) },
        { label: tr('Ball-Rettung am Anfang', 'Ball save at the start'), value: s.ballSave ? `${s.ballSave} ${tr('Sekunden', 'seconds')}` : onOff(false), step: number('ballSave', 5, 0, 60) },
        { label: tr('Rütteln ohne Tilt', 'Nudges before tilt'), value: `${formatValue(d.tuning.nudgeLimit)}${tr('-mal', ' times')}`,
          step: (dir) => ({ type: 'tuning', tuning: { ...d.tuning, nudgeLimit: clamp(Math.round(d.tuning.nudgeLimit) + dir, ...LIMITS.nudgeLimit) } }) },
        { label: tr('Magnet-Rettungen je Seite', 'Magnet saves per side'), value: s.magnetSaves ? `${s.magnetSaves} ${tr('pro Ball', 'per ball')}` : onOff(false), step: number('magnetSaves', 1, 0, 3) },
        { label: standard(), enter: { type: 'settings', patch: GAME_DEFAULTS } },
      ];
    case 'Ton und Bild':
      return [
        { label: tr('Musik', 'Music'), value: `${s.music} %`, bar: s.music, step: number('music', 10, 0, 100) },
        { label: tr('Effekte', 'Effects'), value: `${s.effects} %`, bar: s.effects, step: number('effects', 10, 0, 100) },
        { label: tr('Weniger Blitzen', 'Less flashing'), value: onOff(s.lessFlash), step: toggle('lessFlash') },
        { label: tr('Spielfeld-Rand', 'Playfield edges'), value: s.stretch ? tr('Bild füllt alles', 'Stretched') : tr('Schwarz', 'Black'), step: toggle('stretch') },
        { label: tr('Bildschirme tauschen', 'Swap screens'), value: yes(s.swap), step: toggle('swap') },
        { label: tr('Spielfeld drehen', 'Rotate playfield'), value: s.rotation === 'auto' ? tr('Automatisch', 'Automatic') : `${s.rotation} ${tr('Grad', 'degrees')}`,
          step: (dir) => ({ type: 'settings', patch: { rotation: ROTATIONS[wrap(ROTATIONS.indexOf(s.rotation) + dir, ROTATIONS.length)] } }) },
      ];
    case 'Spielgefühl':
      return [
        ...SLIDERS.map(({ key, label }): Row => {
          const [min, max] = LIMITS[key];
          return { label, value: formatValue(d.tuning[key]), bar: ((d.tuning[key] - min) / (max - min)) * 100,
            step: (dir) => ({ type: 'tuning', tuning: stepTuning(d.tuning, key, dir) }) };
        }),
        { label: tr('Ausprobieren', 'Try it'), value: tr('Ball starten', 'Launch balls'), enter: { type: 'try' } },
        { label: standard(), enter: { type: 'tuning',
          tuning: { ...d.tuning, ...Object.fromEntries(SLIDERS.map(({ key }) => [key, DEFAULT_TUNING[key]])) } } },
      ];
    case 'Tasten':
      return [{ label: tr('Tasten neu einrichten', 'Set up buttons again'), enter: { type: 'setup' } }];
    case 'System':
      return [
        // Named in both languages, so it can be found from either one.
        { label: 'Sprache / Language', value: tr('Deutsch', 'English'), step: () => ({ type: 'settings', patch: { language: s.language === 'de' ? 'en' : 'de' } }) },
        { label: 'Autostart', value: yes(s.autostart), step: toggle('autostart') },
        { label: tr('Prüfprogramm', 'Hardware check'), value: tr('öffnen', 'open'), enter: { type: 'check' } },
        { label: tr('Alle Einstellungen zurücksetzen', 'Reset all settings'), enter: { type: 'reset' } },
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
      else this.state.notice = tr(`${table.name} ist noch nicht fertig.`, `${table.name} is not finished yet.`);
      return [];
    }
    const item = MAIN_ITEMS[m.item];
    if (item === 'Spieler') this.openSettings(0);
    if (item === 'Bestenliste') { this.state.scoreTable = m.table; this.state.page = 'scores'; }
    if (item === 'Einstellungen') this.openSettings(null);
    if (item === 'Beenden') {
      this.ask({ title: shown('Beenden'), question: tr('Programm beenden?', 'Quit the program?'), text: tr('Danach siehst du wieder Windows.', 'You will be back in Windows.'),
        no: tr('Abbrechen', 'Cancel'), yes: shown('Beenden'), action: { type: 'quit' } });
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
    if (!n.text) { n.error = tr('Wähle mindestens einen Buchstaben.', 'Choose at least one letter.'); return []; }
    if (d.players.some((p) => p.id !== n.id && same(p.name, n.text))) { n.error = tr('Diesen Namen gibt es schon.', 'This name already exists.'); return []; }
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
        this.ask({ title: tr('Spieler löschen', 'Delete player'), question: tr(`${row.player.name} löschen?`, `Delete ${row.player.name}?`),
          text: tr('Der Name steht dann nicht mehr zur Auswahl. Die Einträge in der Bestenliste bleiben.', 'The name can no longer be chosen. Its high scores stay.'),
          no: tr('Behalten', 'Keep'), yes: tr('Löschen', 'Delete'), action: { type: 'delete', id: row.player.id } });
      }
      return [];
    }
    if (!row.enter) return [];
    if (row.enter.type === 'new') { this.openName(null, 'settings'); return []; }
    if (row.enter.type === 'reset') {
      this.ask({ title: tr('Zurücksetzen', 'Reset'), question: tr('Alles zurücksetzen?', 'Reset everything?'),
        text: tr('Alle Einstellungen bekommen ihre Standardwerte. Sprache, Tasten, Spieler und Bestenlisten bleiben.', 'All settings return to their defaults. Language, buttons, players and high scores stay.'),
        no: tr('Behalten', 'Keep'), yes: tr('Zurücksetzen', 'Reset'), action: { type: 'reset' } });
      return [];
    }
    if (row.label === standard()) this.state.notice = tr('Standardwerte sind eingestellt.', 'Defaults restored.');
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
      this.state.notice = tr('Standardwerte sind eingestellt.', 'Defaults restored.');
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
