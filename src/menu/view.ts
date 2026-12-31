// Draws the menu as HTML in the style of a 1990s arcade machine.
// menuHtml: 1280 x 800, for the wall screen. fieldHtml: 1080 x 1920, for the screen in the table.
import './menu.css';
import { ACTIONS, type Action } from '../engine/input';
import { esc } from '../engine/stage';
import { num, tr } from '../engine/i18n';
import art from './bootsektor.svg?raw';
import {
  allReady, CATEGORIES, DONE, ERASE, LETTERS, MAIN_ITEMS, MAX_PLAYERS, NAME_LENGTH, offered, settingRows, shown, TABLES,
  type MenuData, type MenuState, type Row,
} from './model';

type Hint = readonly [button: 'flipper' | 'yellow' | 'green' | 'coin' | 'player', name: string, text: string];
const yellow = () => tr('Gelb', 'Yellow');
const green = () => tr('Grün', 'Green');
const UD = (): Hint => ['flipper', 'Flipper', tr('hoch / runter', 'up / down')];
const LR = (): Hint => ['yellow', yellow(), tr('links / rechts', 'left / right')];
const OK = (): Hint => ['green', green(), 'Enter'];
const BACK = (): Hint => ['coin', 'COIN', tr('zurück', 'back')];

const slant = (inner: string) => `<span>${inner}</span>`;
const on = (v: boolean) => (v ? ' on' : '');
const picture = (cls: string) => `<div class="m-art ${cls}">${art.replace('2 von 5 Spielen installiert', tr('$&', '2 of 5 games installed'))}</div>`;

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
  const warning = padMissing ? tr('Tasten nicht gefunden. Steck das USB-Kabel wieder ein.', 'Buttons not found. Plug the USB cable back in.') : s.notice;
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

const points = (n: number) => num(n);

function start(d: MenuData, warning: string) {
  const top = (d.scores.bootsektor ?? []).slice(0, 3);
  const list = top.length
    ? `<ol class="m-scores short">${top.map((e, i) => `<li><span>${i + 1}</span><span>${esc(e.name)}</span><span>${points(e.score)}</span></li>`).join('')}</ol>`
    : `<p class="m-empty">${tr('Noch keine Rekorde. Hol dir den ersten!', 'No records yet. Get the first one!')}</p>`;
  return frame('start', '', `${picture('big')}<h1 class="m-chrome">${tr('DRÜCK<br>GRÜN!', 'PRESS<br>GREEN!')}</h1>
    <section class="m-panel"><h2>${tr('Bestenliste', 'High scores')} Bootsektor</h2>${list}</section>`, [['green', green(), tr('Menü öffnen', 'Open menu')]], warning);
}

function main(s: MenuState, warning: string) {
  const { row, table, item } = s.main;
  const t = TABLES[table];
  return frame('main', tr('TISCH WÄHLEN', 'CHOOSE TABLE'), `${t.ready ? picture('tilted') : ''}
    <p class="m-chrome${t.name.length > 10 ? ' long' : ''}">${t.name.toUpperCase()}</p><p class="m-text">${t.text}</p>
    <ul class="m-tables">${TABLES.map((x, i) => `<li class="${on(i === table)}${on(i === table) && row === 0 ? ' focus' : ''}">${x.ready ? `<div>${picture('')}</div>` : ''}<b>${slant(x.name)}</b></li>`).join('')}</ul>
    <ul class="m-items">${MAIN_ITEMS.map((x, i) => `<li class="m-slab${on(row === 1 && i === item)}">${slant(shown(x))}</li>`).join('')}</ul>`,
  [UD(), LR(), OK(), BACK()], warning);
}

function players(s: MenuState, d: MenuData, warning: string) {
  const record = (id: string) => d.scores.bootsektor?.find((e) => e.player === id)?.score;
  const list = [...offered(s, d.players).map((p) => p.name), tr('Neuer Name', 'New name')];
  const boxes = Array.from({ length: MAX_PLAYERS }, (_, i) => {
    const slot = s.slots[i];
    if (!slot) return `<li class="free"><header><b>${i + 1}</b>${tr('Frei', 'Free')}</header><p>${tr('Männchen drücken und mitspielen', 'Press the player button to join')}</p></li>`;
    if (slot.player !== null) {
      const best = record(slot.player);
      return `<li class="p${i}"><header><b>${i + 1}</b>${tr('Bereit', 'Ready')}</header><strong>${esc(d.players.find((p) => p.id === slot.player)?.name ?? '')}</strong>
        <p>${best ? `${tr('Rekord', 'Best')} ${points(best)}` : tr('Noch kein Rekord', 'No record yet')}</p></li>`;
    }
    return `<li class="p${i} choosing"><header><b>${i + 1}</b>${tr('Name wählen', 'Choose name')}</header><ul>${part(list, slot.cursor, 6)
      .map(({ item, index }) => `<li class="${on(index === slot.cursor)}">${esc(item)}</li>`).join('')}</ul></li>`;
  });
  const ready = allReady(s);
  const hints: Hint[] = ready ? [['green', green(), tr('Spiel starten', 'Start game')]] : [UD(), OK()];
  if (s.slots.length < MAX_PLAYERS) hints.push(['player', tr('Männchen', 'Player'), tr('Spieler dazu', 'add player')]);
  return frame('players', tr('WER SPIELT MIT?', 'WHO IS PLAYING?'), `${ready && !warning ? `<p class="m-note">${tr('Alle bereit? Dann startet Grün.', 'All ready? Green starts.')}</p>` : ''}<ul class="m-slots">${boxes.join('')}</ul>`,
    [...hints, BACK()], warning);
}

function name(s: MenuState, warning: string) {
  const n = s.name;
  const key = (text: string, i: number, wide = '') => `<li class="${wide}${on(i === n.cursor)}">${text}</li>`;
  return frame('name', n.id ? tr('NAME ÄNDERN', 'CHANGE NAME') : tr('NEUER NAME', 'NEW NAME'), `<section class="m-panel">
    <p class="m-boxes">${Array.from({ length: NAME_LENGTH }, (_, i) => `<span class="${n.text[i] ? 'full' : ''}">${esc(n.text[i] ?? '')}</span>`).join('')}</p>
    <ul class="m-keys">${LETTERS.map((c, i) => key(c, i)).join('')}${key(tr('Löschen', 'Delete'), ERASE, 'wide')}${key(tr('Fertig', 'Done'), DONE, 'wide')}</ul></section>`,
  [UD(), LR(), OK(), BACK()], warning);
}

function scores(s: MenuState, d: MenuData, warning: string) {
  const table = TABLES[s.scoreTable];
  const list = d.scores[table.id] ?? [];
  const date = (iso: string) => iso.slice(0, 10).split('-').reverse().map((x) => x.slice(-2)).join(tr('.', '/'));
  const rows = Array.from({ length: 10 }, (_, i) => {
    const e = list[i];
    return `<li><span>${i + 1}</span><span>${esc(e?.name ?? '')}</span><span>${e ? points(e.score) : ''}</span><span>${e ? esc(date(e.date)) : ''}</span></li>`;
  });
  return frame('scores', tr('BESTENLISTE', 'HIGH SCORES'), `<ul class="m-tabs">${TABLES.map((t, i) => `<li class="${on(i === s.scoreTable)}">${slant(t.name)}</li>`).join('')}</ul>
    <section class="m-panel">${table.ready ? `<ol class="m-scores">${rows.join('')}</ol>` : ''}</section>`, [['yellow', yellow(), tr('Tisch wechseln', 'change table')], BACK()], warning);
}

const notes = (): Record<(typeof CATEGORIES)[number], string> => ({
  'Spieler': tr('Diese Namen stehen vor jedem Spiel zur Auswahl. Rekorde bleiben beim Umbenennen erhalten.', 'These names can be chosen before each game. Renaming keeps the records.'),
  'Spiel': tr('Bälle, Ball-Rettung und Magnete gelten ab dem nächsten Spiel.', 'Balls, ball save and magnets apply from the next game.'),
  'Ton und Bild': tr('„Weniger Blitzen“ beruhigt Lampen, Funken und Wackeln.', '“Less flashing” calms lamps, sparks and shaking.'),
  'Spielgefühl': tr('Ausprobieren startet Bälle ohne Ende. Zurück: Männchen drücken.', '“Try it” gives endless balls. To return, press the player button.'),
  'Tasten': tr('Tastatur im Menü: Pfeiltasten, Enter, Esc und M für das Männchen.', 'Keyboard in the menu: arrows, Enter, Esc, and M for the player button.'),
  'System': tr('Autostart Ja: Das Menü startet von selbst, sobald du bei Windows angemeldet bist.', 'Autostart Yes: the menu starts by itself when you sign in to Windows.'),
});
const COLOURS: Record<Action, string> = {
  flipperL: 'flipper', flipperR: 'flipper', magnetL: 'magnet', magnetR: 'magnet', nudgeL: 'yellow', nudgeR: 'yellow',
  plunger: 'green', coin: 'coin', player: 'player',
};
const inMenu = (): Record<Action, string> => ({
  flipperL: tr('hoch', 'up'), flipperR: tr('runter', 'down'), magnetL: '', magnetR: '', nudgeL: tr('links', 'left'), nudgeR: tr('rechts', 'right'),
  plunger: 'Enter', coin: tr('zurück', 'back'), player: tr('Spieler dazu', 'add player'),
});
const inGame = (): Record<Action, string> => {
  const save = tr('Ball retten', 'save the ball');
  const nudge = tr('rütteln', 'nudge');
  const pause = tr('Pause, Menü', 'pause, menu');
  return { flipperL: tr('Flipper links', 'left flipper'), flipperR: tr('Flipper rechts', 'right flipper'), magnetL: save, magnetR: save,
    nudgeL: nudge, nudgeR: nudge, plunger: tr('abschießen', 'launch'), coin: pause, player: pause };
};

function settings(s: MenuState, d: MenuData, warning: string) {
  const { category, row, remove } = s.settings;
  const cat = CATEGORIES[category];
  const rows = settingRows(cat, d);
  const line = (r: Row, i: number) => {
    const sel = i === row;
    const value = r.player ? (sel ? `◄ ${remove ? tr('löschen', 'delete') : tr('umbenennen', 'rename')} ►` : '') : sel && r.step ? `◄ ${r.value} ►` : r.value ?? '';
    const bar = r.bar === undefined ? '' : `<i class="m-bar">${Array.from({ length: 10 }, (_, k) => `<i class="${k < Math.round(r.bar! / 10) ? 'full' : ''}"></i>`).join('')}</i>`;
    return `<li class="${bar ? 'm-value' : ''}${on(sel)}"><span>${esc(r.label)}</span>${bar}<span>${value}</span></li>`;
  };
  const keys = cat !== 'Tasten' ? '' : `<ul class="m-buttons"><li><i></i><span>${tr('Taste', 'Button')}</span><span>${tr('Im Menü', 'In the menu')}</span><span>${tr('Im Spiel', 'In the game')}</span></li>
    ${ACTIONS.map((a) => `<li><i class="${COLOURS[a.id]}"></i><span>${a.label}</span><span>${inMenu()[a.id]}</span><span>${inGame()[a.id]}</span></li>`).join('')}</ul>`;
  const current = row === null ? undefined : rows[row];
  const hints: Hint[] = [UD()];
  if (current?.step) hints.push(['yellow', yellow(), tr('Wert ändern', 'change value')]);
  if (current?.player) hints.push(['yellow', yellow(), tr('umbenennen / löschen', 'rename / delete')]);
  if (!current || current.enter || current.player) hints.push(OK());
  const note = cat === 'System' && !d.canAutostart ? tr('Autostart wirkt nur im fertigen Programm, nicht in dieser Testfassung.', 'Autostart only works in the packaged program, not in this test version.') : notes()[cat];
  return frame('settings', tr('EINSTELLUNGEN', 'SETTINGS'), `<ul class="m-cats">${CATEGORIES.map((c, i) => `<li class="m-slab${on(i === category)}${i === category && row === null ? ' focus' : ''}">${slant(shown(c))}</li>`).join('')}</ul>
    <section class="m-panel">${keys}<ul class="m-rows">${part(rows, row ?? 0, cat === 'Spieler' ? 6 : 7).map(({ item, index }) => line(item, index)).join('')}</ul><p>${note}</p></section>`,
  [...hints, BACK()], warning);
}

function confirm(s: MenuState, warning: string) {
  const c = s.confirm!;
  return frame('confirm', c.title.toLocaleUpperCase('de'), `<section class="m-panel"><h2>${esc(c.question)}</h2><p>${c.text}</p>
    <div>${[c.no, c.yes].map((t, i) => `<span class="m-slab${on(i === c.selected)}">${slant(t)}</span>`).join('')}</div></section>`, [LR(), OK(), BACK()], warning);
}

/** Picture for the screen in the table. Without a wall screen it carries the menu itself. */
export function fieldHtml(s: MenuState, d: MenuData, padMissing: boolean, alone: boolean): string {
  if (alone) return `<div class="m-field alone"><div>${menuHtml(s, d, padMissing)}</div></div>`;
  const table = TABLES[s.page === 'scores' ? s.scoreTable : s.main.table];
  const go = s.page === 'start' ? tr('DRÜCK GRÜN', 'PRESS GREEN') : (s.page === 'main' && s.main.row === 0 && table.ready) || (s.page === 'players' && allReady(s)) ? tr('GRÜN STARTET', 'GREEN STARTS') : '';
  return `<div class="m-field"><div class="m-wedge"></div>${table.ready ? picture('') : ''}
    <p class="m-chrome${table.name.length > 10 ? ' long' : ''}">${table.name.toUpperCase()}</p>${go ? `<p class="m-go">${slant(go)}</p>` : ''}</div>`;
}
