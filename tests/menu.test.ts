import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Player, Settings } from '../src/engine/cabinet';
import { setLanguage } from '../src/engine/i18n';
import { DEFAULT_TUNING } from '../src/engine/tuning';
import { CATEGORIES, DONE, ERASE, IDLE_MS, LETTERS, Menu, settingRows, type Effect, type MenuData, type MenuKey } from '../src/menu/model';

const { cleanSettings, addScore, loadScores, saveScores, renameInScores, savePlayers, loadPlayers } = createRequire(import.meta.url)('../electron/store.cjs');

let menu: Menu;
let data: MenuData;
let done: Effect[];
let ids = 0;
/** Applies effects like the program does. */
function press(...keys: MenuKey[]) {
  for (const key of keys) {
    for (const e of menu.press(key, data, 0)) {
      done.push(e);
      if (e.type === 'settings') data = { ...data, settings: { ...data.settings, ...e.patch } };
      if (e.type === 'tuning') data = { ...data, tuning: e.tuning };
      if (e.type === 'players') data = { ...data, players: e.players };
    }
  }
}
const names = () => data.players.map((p) => p.name);
const type = (text: string) => { for (const c of text) { menu.state.name.cursor = LETTERS.indexOf(c); press('ok'); } menu.state.name.cursor = DONE; press('ok'); };
const open = (category: (typeof CATEGORIES)[number], row: number) => {
  menu.toMain();
  press('down', 'right', 'right', 'ok');
  for (let i = 0; i < CATEGORIES.indexOf(category); i++) press('down');
  press('ok');
  for (let i = 0; i < row; i++) press('down');
};

beforeEach(() => {
  menu = new Menu(() => `new${++ids}`);
  data = {
    settings: cleanSettings(null) as Settings, tuning: { ...DEFAULT_TUNING }, scores: {}, canAutostart: true,
    players: [{ id: 'p1', name: 'Ida' }, { id: 'p2', name: 'Timo' }, { id: 'p3', name: 'Clara' }],
  };
  done = [];
});

describe('starting a game', () => {
  it('needs only the green button for one player', () => {
    press('ok', 'ok', 'ok', 'ok');
    expect(done).toEqual([{ type: 'play', ids: ['p1'] }]);
  });
  it('adds up to four players and never offers a name twice', () => {
    press('ok', 'ok', 'player', 'player', 'player');
    expect(menu.state.slots.map((s) => s.player)).toEqual(['p1', 'p2', 'p3', null]);
    press('player');
    expect(menu.state.slots).toHaveLength(4);
    press('ok');
    type('EVA');
    press('player', 'ok');
    expect(menu.state.slots).toHaveLength(4);
    expect(done.at(-1)).toEqual({ type: 'play', ids: ['p1', 'p2', 'p3', data.players[3].id] });
    expect(names()).toEqual(['Ida', 'Timo', 'Clara', 'Eva']);
  });
  it('goes back step by step', () => {
    press('ok', 'ok', 'ok', 'player', 'back');
    expect(menu.state.slots).toEqual([{ player: 'p1', cursor: 0 }]);
    press('back');
    expect(menu.state.slots[0].player).toBeNull();
    press('back');
    expect(menu.state.page).toBe('main');
    press('back');
    expect(menu.state.page).toBe('start');
  });
  it('does not start tables that are only placeholders', () => {
    press('ok', 'right', 'ok');
    expect(menu.state).toMatchObject({ page: 'main', notice: 'Flutlicht ist noch nicht fertig.' });
  });
  it('works without any stored name', () => {
    data.players = [];
    press('ok', 'ok', 'ok');
    expect(menu.state.page).toBe('name');
    type('JÖRG');
    expect(names()).toEqual(['Jörg']);
    press('ok');
    expect(done.at(-1)).toMatchObject({ type: 'play' });
  });
});

describe('names', () => {
  it('rejects empty and existing names and stops at eight letters', () => {
    open('Spieler', 3);
    press('ok');
    menu.state.name.cursor = DONE;
    press('ok');
    expect(menu.state.name.error).toMatch(/mindestens/);
    type('IDA');
    expect(menu.state.name.error).toMatch(/schon/);
    menu.state.name.cursor = ERASE;
    press('ok', 'ok', 'ok');
    type('MAXIMILIAN');
    expect(names().at(-1)).toBe('Maximili');
  });
  it('renames and keeps the id', () => {
    open('Spieler', 1);
    press('ok');
    menu.state.name.cursor = ERASE;
    press('ok');
    type('A');
    expect(data.players[1]).toEqual({ id: 'p2', name: 'Tima' });
  });
  it('deletes only after the question', () => {
    open('Spieler', 2);
    press('right', 'ok', 'ok');
    expect(names()).toHaveLength(3);
    press('ok', 'right', 'ok');
    expect(names()).toEqual(['Ida', 'Timo']);
  });
  it('reaches every key of the letter grid with the four directions', () => {
    menu.state.page = 'name';
    const seen = new Set<number>();
    const queue = [0];
    while (queue.length) {
      const at = queue.pop()!;
      if (seen.has(at)) continue;
      seen.add(at);
      for (const k of ['up', 'down', 'left', 'right'] as const) { menu.state.name.cursor = at; press(k); queue.push(menu.state.name.cursor); }
    }
    expect([...seen].sort((a, b) => a - b)).toEqual(Array.from({ length: DONE + 1 }, (_, i) => i));
  });
});

describe('settings', () => {
  it('stay within the limits the store accepts', () => {
    for (const category of CATEGORIES) {
      settingRows(category, data).forEach((row, i) => {
        if (!row.step) return;
        for (const dir of ['left', 'right'] as const) {
          open(category, i);
          for (let n = 0; n < 60; n++) {
            press(dir);
            expect(cleanSettings(data.settings)).toEqual(data.settings);
          }
        }
      });
    }
    expect(data.tuning.nudgeLimit).toBe(10);
  });
  it('restore the defaults but keep buttons and players', () => {
    data.settings = { ...data.settings, bindings: { coin: 'key:Digit5' }, balls: 5, autostart: true, rotation: 90 };
    data.tuning = { ...data.tuning, gravity: 500 };
    open('System', 3);
    press('ok', 'right', 'ok');
    expect(data.settings).toEqual({ ...cleanSettings(null), bindings: { coin: 'key:Digit5' } });
    expect(data.tuning).toEqual(DEFAULT_TUNING);
    expect(names()).toHaveLength(3);
  });
  it('repeats held buttons for bars but not for swapping the screens', () => {
    open('Ton und Bild', 0);
    expect(menu.repeats('right', data)).toBe(true);
    press('down', 'down', 'down');
    expect(menu.repeats('right', data)).toBe(false);
  });
});

it('switches the language in the system settings', () => {
  open('System', 0);
  press('right');
  expect(data.settings.language).toBe('en');
  setLanguage(data.settings.language);
  expect(settingRows('System', data)[0].value).toBe('English');
  expect(settingRows('Spiel', data)[0].label).toBe('Balls per player');
  setLanguage('de');
  expect(cleanSettings({}, 'en').language).toBe('en');
  expect(cleanSettings({ language: 'de' }, 'en').language).toBe('de');
});

it('returns to the start picture after a while without a button', () => {
  press('ok');
  expect(menu.tick(IDLE_MS - 1)).toBe(false);
  expect(menu.tick(IDLE_MS)).toBe(true);
  expect(menu.state.page).toBe('start');
});

describe('high scores', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'boot-')), 'bestenliste.json');
  const e = (player: string, score: number) => ({ player, name: player, score, date: '2026-12-28' });
  it('keep the best result per player and the older one first on equal scores', () => {
    const list = [e('a', 100), e('b', 300), e('c', 300), e('a', 200), e('b', 50), e('d', 0)].reduce(addScore, []);
    expect(list.map((x: { player: string; score: number }) => [x.player, x.score])).toEqual([['b', 300], ['c', 300], ['a', 200]]);
  });
  it('hold ten entries', () => {
    const list = Array.from({ length: 14 }, (_, i) => e(`p${i}`, i + 1)).reduce(addScore, []);
    expect(list).toHaveLength(10);
    expect(list[9].score).toBe(5);
  });
  it('survive storing, renaming, deleting and damage', () => {
    expect(loadScores(file)).toEqual({});
    saveScores(file, { bootsektor: [e('p1', 5), { player: 1 }, null] });
    const scores = loadScores(file);
    expect(scores.bootsektor).toHaveLength(1);
    expect(renameInScores(scores, [{ id: 'p1', name: 'Robert' }]).bootsektor[0].name).toBe('Robert');
    expect(renameInScores(scores, []).bootsektor[0].name).toBe('p1');
    fs.writeFileSync(file, '{"tables": {');
    expect(loadScores(file)).toEqual({});
    expect(fs.existsSync(`${file}.defekt`)).toBe(true);
  });
  it('players are stored clean', () => {
    const players = path.join(path.dirname(file), 'spieler.json');
    savePlayers(players, [{ id: 'x', name: 'Eva' }, { id: 'x', name: 'Doppelt' }]);
    expect(loadPlayers(players).map((p: Player) => p.name)).toEqual(['Eva']);
  });
});
