// Draws the menu as HTML in the style of a 1990s arcade machine.
// menuHtml: 1280 x 800, for the wall screen. fieldHtml: 1080 x 1920, for the screen in the table.
import './menu.css';
import { ACTIONS, type Action } from '../engine/input';
import { esc } from '../engine/stage';
import art from './bootsektor.svg?raw';
import {
  allReady, CATEGORIES, DONE, ERASE, LETTERS, MAIN_ITEMS, MAX_PLAYERS, NAME_LENGTH, offered, settingRows, TABLES,
  type MenuData, type MenuState, type Row,
} from './model';

type Hint = readonly [button: 'flipper' | 'yellow' | 'green' | 'coin' | 'player', name: string, text: string];
const UD: Hint = ['flipper', 'Flipper', 'hoch / runter'];
const LR: Hint = ['yellow', 'Gelb', 'links / rechts'];
const OK: Hint = ['green', 'Grün', 'Enter'];
const BACK: Hint = ['coin', 'COIN', 'zurück'];

const slant = (inner: string) => `<span>${inner}</span>`;
const on = (v: boolean) => (v ? ' on' : '');
const picture = (cls: string) => `<div class="m-art ${cls}">${art}</div>`;

/** Shows at most n lines, always including the selected one. */
function part<T>(list: readonly T[], selected: number, n: number): { item: T; index: number }[] {
  const start = Math.max(0, Math.min(selected - n + 1, list.length - n));
  return list.map((item, index) => ({ item, index })).slice(start, start + n);
}

function frame(cls: string, title: string, body: string, hints: readonly Hint[], warning: string): string {
  return `<div class="m-page ${cls}"><div class="m-wedge"></div>${title ? `<h1 class="m-tag">${slant(title)}</h1>` : ''}${body}
    ${warning ? `<p class="m-warning">${esc(warning)}</p>` : ''}
    <div class="m-hints">${hints.map(([b, name, text]) => `<span><i class="${b}"></i><b>${name}</b> ${text}</span>`).join('')}</div></div>`;
}

export function menuHtml(s: MenuState, d: MenuData, padMissing: boolean): string {
  const warning = padMissing ? 'Tasten nicht gefunden. Steck das USB-Kabel wieder ein.' : s.notice;
  switch (s.page) {
    case 'start': return start(d, warning);
    case 'main': return main(s, warning);
    case 'players': return players(s, d, warning);
    case 'name': return name(s, warning || s.name.error);
    case 'scores': return scores(s, d, warning);
    case 'settings': return settings(s, d, warning);
    case 'confirm': return confirm(s, warning);
  }
}

const points = (n: number) => n.toLocaleString('de-DE');

function start(d: MenuData, warning: string) {
  const top = (d.scores.bootsektor ?? []).slice(0, 3);
  const list = top.length
    ? `<ol class="m-scores short">${top.map((e, i) => `<li><span>${i + 1}</span><span>${esc(e.name)}</span><span>${points(e.score)}</span></li>`).join('')}</ol>`
    : '<p class="m-empty">Noch keine Rekorde. Hol dir den ersten!</p>';
  return frame('start', '', `${picture('big')}<h1 class="m-chrome">DRÜCK<br>GRÜN!</h1>
    <section class="m-panel"><h2>Bestenliste Bootsektor</h2>${list}</section>`, [['green', 'Grün', 'Menü öffnen']], warning);
}

function main(s: MenuState, warning: string) {
  const { row, table, item } = s.main;
  const t = TABLES[table];
  return frame('main', 'TISCH WÄHLEN', `${t.ready ? picture('tilted') : ''}
    <p class="m-chrome${t.name.length > 10 ? ' long' : ''}">${t.name.toUpperCase()}</p><p class="m-text">${t.text}</p>
    <ul class="m-tables">${TABLES.map((x, i) => `<li class="${on(i === table)}${on(i === table) && row === 0 ? ' focus' : ''}">${x.ready ? `<div>${picture('')}</div>` : ''}<b>${slant(x.name)}</b></li>`).join('')}</ul>
    <ul class="m-items">${MAIN_ITEMS.map((x, i) => `<li class="m-slab${on(row === 1 && i === item)}">${slant(x)}</li>`).join('')}</ul>`,
  [UD, LR, OK, BACK], warning);
}

function players(s: MenuState, d: MenuData, warning: string) {
  const record = (id: string) => d.scores.bootsektor?.find((e) => e.player === id)?.score;
  const list = [...offered(s, d.players).map((p) => p.name), 'Neuer Name'];
  const boxes = Array.from({ length: MAX_PLAYERS }, (_, i) => {
    const slot = s.slots[i];
    if (!slot) return `<li class="free"><header><b>${i + 1}</b>Frei</header><p>Männchen drücken und mitspielen</p></li>`;
    if (slot.player !== null) {
      const best = record(slot.player);
      return `<li class="p${i}"><header><b>${i + 1}</b>Bereit</header><strong>${esc(d.players.find((p) => p.id === slot.player)?.name ?? '')}</strong>
        <p>${best ? `Rekord ${points(best)}` : 'Noch kein Rekord'}</p></li>`;
    }
    return `<li class="p${i} choosing"><header><b>${i + 1}</b>Name wählen</header><ul>${part(list, slot.cursor, 6)
      .map(({ item, index }) => `<li class="${on(index === slot.cursor)}">${esc(item)}</li>`).join('')}</ul></li>`;
  });
  const ready = allReady(s);
  const hints: Hint[] = ready ? [['green', 'Grün', 'Spiel starten']] : [UD, OK];
  if (s.slots.length < MAX_PLAYERS) hints.push(['player', 'Männchen', 'Spieler dazu']);
  return frame('players', 'WER SPIELT MIT?', `${ready && !warning ? '<p class="m-note">Alle bereit? Dann startet Grün.</p>' : ''}<ul class="m-slots">${boxes.join('')}</ul>`,
    [...hints, BACK], warning);
}

function name(s: MenuState, warning: string) {
  const n = s.name;
  const key = (text: string, i: number, wide = '') => `<li class="${wide}${on(i === n.cursor)}">${text}</li>`;
  return frame('name', n.id ? 'NAME ÄNDERN' : 'NEUER NAME', `<section class="m-panel">
    <p class="m-boxes">${Array.from({ length: NAME_LENGTH }, (_, i) => `<span class="${n.text[i] ? 'full' : ''}">${esc(n.text[i] ?? '')}</span>`).join('')}</p>
    <ul class="m-keys">${LETTERS.map((c, i) => key(c, i)).join('')}${key('Löschen', ERASE, 'wide')}${key('Fertig', DONE, 'wide')}</ul></section>`,
  [UD, LR, OK, BACK], warning);
}

function scores(s: MenuState, d: MenuData, warning: string) {
  const table = TABLES[s.scoreTable];
  const list = d.scores[table.id] ?? [];
  const date = (iso: string) => iso.slice(0, 10).split('-').reverse().map((x) => x.slice(-2)).join('.');
  const rows = Array.from({ length: 10 }, (_, i) => {
    const e = list[i];
    return `<li><span>${i + 1}</span><span>${esc(e?.name ?? '')}</span><span>${e ? points(e.score) : ''}</span><span>${e ? esc(date(e.date)) : ''}</span></li>`;
  });
  return frame('scores', 'BESTENLISTE', `<ul class="m-tabs">${TABLES.map((t, i) => `<li class="${on(i === s.scoreTable)}">${slant(t.name)}</li>`).join('')}</ul>
    <section class="m-panel">${table.ready ? `<ol class="m-scores">${rows.join('')}</ol>` : ''}</section>`, [['yellow', 'Gelb', 'Tisch wechseln'], BACK], warning);
}

const NOTES: Record<(typeof CATEGORIES)[number], string> = {
  'Spieler': 'Diese Namen stehen vor jedem Spiel zur Auswahl. Rekorde bleiben beim Umbenennen erhalten.',
  'Spiel': 'Bälle, Ball-Rettung und Magnete gelten ab dem nächsten Spiel.',
  'Ton und Bild': 'Musik, Effekte und Weniger Blitzen wirken erst, wenn der Tisch Ton und Lichteffekte hat.',
  'Spielgefühl': 'Ausprobieren startet Bälle ohne Ende. Zurück: Männchen 3 Sekunden halten.',
  'Tasten': 'Tastatur im Menü: Pfeiltasten, Enter, Esc und M für das Männchen.',
  'System': 'Autostart Ja: Das Menü startet von selbst, sobald du bei Windows angemeldet bist.',
};
const COLOURS: Record<Action, string> = {
  flipperL: 'flipper', flipperR: 'flipper', magnetL: 'magnet', magnetR: 'magnet', nudgeL: 'yellow', nudgeR: 'yellow',
  plunger: 'green', coin: 'coin', player: 'player',
};
const IN_MENU: Record<Action, string> = {
  flipperL: 'hoch', flipperR: 'runter', magnetL: '', magnetR: '', nudgeL: 'links', nudgeR: 'rechts', plunger: 'Enter', coin: 'zurück', player: 'Spieler dazu',
};
const IN_GAME: Record<Action, string> = {
  flipperL: 'Flipper links', flipperR: 'Flipper rechts', magnetL: 'Ball retten', magnetR: 'Ball retten', nudgeL: 'rütteln', nudgeR: 'rütteln',
  plunger: 'abschießen', coin: 'Regler öffnen', player: '3 s: Menü',
};

function settings(s: MenuState, d: MenuData, warning: string) {
  const { category, row, remove } = s.settings;
  const cat = CATEGORIES[category];
  const rows = settingRows(cat, d);
  const line = (r: Row, i: number) => {
    const sel = i === row;
    const value = r.player ? (sel ? `◄ ${remove ? 'löschen' : 'umbenennen'} ►` : '') : sel && r.step ? `◄ ${r.value} ►` : r.value ?? '';
    const bar = r.bar === undefined ? '' : `<i class="m-bar">${Array.from({ length: 10 }, (_, k) => `<i class="${k < Math.round(r.bar! / 10) ? 'full' : ''}"></i>`).join('')}</i>`;
    return `<li class="${bar ? 'm-value' : ''}${on(sel)}"><span>${esc(r.label)}</span>${bar}<span>${value}</span></li>`;
  };
  const keys = cat !== 'Tasten' ? '' : `<ul class="m-buttons"><li><i></i><span>Taste</span><span>Im Menü</span><span>Im Spiel</span></li>
    ${ACTIONS.map((a) => `<li><i class="${COLOURS[a.id]}"></i><span>${a.label}</span><span>${IN_MENU[a.id]}</span><span>${IN_GAME[a.id]}</span></li>`).join('')}</ul>`;
  const current = row === null ? undefined : rows[row];
  const hints: Hint[] = [UD];
  if (current?.step) hints.push(['yellow', 'Gelb', 'Wert ändern']);
  if (current?.player) hints.push(['yellow', 'Gelb', 'umbenennen / löschen']);
  if (!current || current.enter || current.player) hints.push(OK);
  const note = cat === 'System' && !d.canAutostart ? 'Autostart wirkt nur im fertigen Programm, nicht in dieser Testfassung.' : NOTES[cat];
  return frame('settings', 'EINSTELLUNGEN', `<ul class="m-cats">${CATEGORIES.map((c, i) => `<li class="m-slab${on(i === category)}${i === category && row === null ? ' focus' : ''}">${slant(c)}</li>`).join('')}</ul>
    <section class="m-panel">${keys}<ul class="m-rows">${part(rows, row ?? 0, cat === 'Spieler' ? 6 : 7).map(({ item, index }) => line(item, index)).join('')}</ul><p>${note}</p></section>`,
  [...hints, BACK], warning);
}

function confirm(s: MenuState, warning: string) {
  const c = s.confirm!;
  return frame('confirm', c.title.toLocaleUpperCase('de'), `<section class="m-panel"><h2>${esc(c.question)}</h2><p>${c.text}</p>
    <div>${[c.no, c.yes].map((t, i) => `<span class="m-slab${on(i === c.selected)}">${slant(t)}</span>`).join('')}</div></section>`, [LR, OK, BACK], warning);
}

/** Picture for the screen in the table. Without a wall screen it carries the menu itself. */
export function fieldHtml(s: MenuState, d: MenuData, padMissing: boolean, alone: boolean): string {
  if (alone) return `<div class="m-field alone"><div>${menuHtml(s, d, padMissing)}</div></div>`;
  const table = TABLES[s.page === 'scores' ? s.scoreTable : s.main.table];
  const go = s.page === 'start' ? 'DRÜCK GRÜN' : (s.page === 'main' && s.main.row === 0 && table.ready) || (s.page === 'players' && allReady(s)) ? 'GRÜN STARTET' : '';
  return `<div class="m-field"><div class="m-wedge"></div>${table.ready ? picture('') : ''}
    <p class="m-chrome${table.name.length > 10 ? ' long' : ''}">${table.name.toUpperCase()}</p>${go ? `<p class="m-go">${slant(go)}</p>` : ''}</div>`;
}
