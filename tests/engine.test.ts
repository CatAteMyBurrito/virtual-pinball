import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { FpsMeter } from '../src/engine/fps';
import { HOLD_MS, HoldDetector } from '../src/engine/hold';
import { ACTIONS, describeSignal, padMissing, PadScanner, setupComplete, type PadLike } from '../src/engine/input';
import { stageScale } from '../src/engine/stage';
import { ButtonSetup, SETTLE_MS, SKIP_AFTER_MS } from '../src/engine/setup';

const require = createRequire(import.meta.url);
const { assignDisplays, playfieldRotation } = require('../electron/displays.cjs');
const { writeAtomic, loadSettings, cleanSettings, loadPlayers } = require('../electron/store.cjs');

const land = { id: 1, bounds: { width: 1680, height: 1050 } };
const port = { id: 2, bounds: { width: 1080, height: 1920 } };
const land2 = { id: 3, bounds: { width: 1920, height: 1080 } };

describe('screens', () => {
  it('puts the playfield on the portrait screen, whichever is primary', () => {
    for (const primary of [1, 2]) {
      expect(assignDisplays([land, port], primary, false)).toEqual({ playfield: port, score: land });
    }
  });
  it('swaps on request', () => {
    expect(assignDisplays([land, port], 1, true)).toEqual({ playfield: land, score: port });
  });
  it('uses the larger screen when none is portrait, whichever is primary', () => {
    for (const primary of [1, 3]) {
      expect(assignDisplays([land, land2], primary, false)).toEqual({ playfield: land2, score: land });
    }
  });
  it('uses the secondary screen when both have the same size', () => {
    const twin = { ...land, id: 4 };
    for (const list of [[land, twin], [twin, land]]) expect(assignDisplays(list, 1, false).playfield).toBe(twin);
  });
  it('fits the cabinet: 1920 x 1200 upright in the table, 1680 x 1050 on the wall', () => {
    const table = { id: 5, bounds: { width: 1920, height: 1200 } };
    for (const primary of [1, 5]) {
      const p = assignDisplays([land, table], primary, false);
      expect(p).toEqual({ playfield: table, score: land });
      expect(playfieldRotation('auto', p)).toBe(270);
    }
  });
  it('rotates by itself only if needed, and never against the setting', () => {
    expect(playfieldRotation('auto', { playfield: port, score: land })).toBe(0);
    expect(playfieldRotation('auto', { playfield: land, score: null })).toBe(0);
    expect(playfieldRotation(90, { playfield: port, score: land })).toBe(90);
  });
  it('shows only the playfield on a single screen, even when swapped', () => {
    expect(assignDisplays([land], 1, true)).toEqual({ playfield: land, score: null });
  });
});

const normal = { balls: 3, ballSave: 15, magnetSaves: 1, music: 70, effects: 80, lessFlash: false, stretch: false, autostart: false, language: 'de' };
describe('settings', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'boot-')), 'sub', 's.json');
  it('survives missing and damaged files', () => {
    expect(loadSettings(file).bindings).toEqual({});
    writeAtomic(file, '{"bindings": {"coin"');
    expect(loadSettings(file).rotation).toBe('auto');
  });
  it('round-trips and leaves no temporary file', () => {
    const s = cleanSettings({ version: 2, bindings: { coin: 'key:Digit5' }, swap: true, rotation: 270 });
    expect(s).toMatchObject({ swap: true, rotation: 270 });
    writeAtomic(file, JSON.stringify(s));
    expect(loadSettings(file)).toEqual(s);
    expect(fs.existsSync(`${file}.tmp`)).toBe(false);
  });
  it('drops invalid values', () => {
    expect(cleanSettings({ version: 2, bindings: { coin: 5 }, swap: 'x', rotation: 45 }))
      .toEqual({ version: 2, bindings: {}, swap: false, rotation: 'auto', ...normal });
  });
  it('keeps the buttons of version 1 but chooses the screens anew', () => {
    expect(cleanSettings({ version: 1, bindings: { coin: 'pad:x#0:b8' }, swap: true, rotation: 90 }))
      .toEqual({ version: 2, bindings: { coin: 'pad:x#0:b8' }, swap: false, rotation: 'auto', ...normal });
  });
  it('keeps numbers within their limits', () => {
    expect(cleanSettings({ balls: 99, ballSave: -3, music: 'x', magnetSaves: NaN, effects: 45.4 }))
      .toMatchObject({ balls: 9, ballSave: 0, music: 70, magnetSaves: 1, effects: 45 });
  });
});

describe('players', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'boot-')), 'spieler.json');
  const start = [{ id: 'p1', name: 'Ida' }, { id: 'p2', name: 'Timo' }, { id: 'p3', name: 'Clara' }];
  const names = () => loadPlayers(file, start).map((p: { name: string }) => p.name);
  const write = (players: unknown) => fs.writeFileSync(file, JSON.stringify({ version: 1, players }));
  it('creates the given players on the first start', () => {
    expect(names()).toEqual(['Ida', 'Timo', 'Clara']);
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).players).toHaveLength(3);
  });
  it('keeps changes, also an empty list', () => {
    write([{ id: 'p2', name: 'Timon' }]);
    expect(names()).toEqual(['Timon']);
    write([]);
    expect(names()).toEqual([]);
  });
  it('skips damaged and double entries', () => {
    write([{ id: 'a', name: ' Ida ' }, { id: 'b', name: 'ida' }, { id: 'a', name: 'Eva' }, null, { id: 'c' }, { id: 'd', name: 'Maximilian' }]);
    expect(names()).toEqual(['Ida', 'Maximili']);
  });
  it('keeps a copy of a damaged file', () => {
    fs.writeFileSync(file, '{"players": [');
    expect(names()).toEqual(['Ida', 'Timo', 'Clara']);
    expect(fs.readFileSync(`${file}.defekt`, 'utf8')).toBe('{"players": [');
  });
});

const pad = (pressed: number[], axes: number[] = [], id = 'Enc'): PadLike => ({
  id, connected: true, axes, buttons: Array.from({ length: 12 }, (_, i) => ({ pressed: pressed.includes(i) })),
});

describe('gamepads', () => {
  it('reports press and release once', () => {
    const s = new PadScanner();
    expect(s.scan([pad([3])])).toEqual([{ signal: 'pad:Enc#0:b3', down: true }]);
    expect(s.scan([pad([3])])).toEqual([]);
    expect(s.scan([pad([])])).toEqual([{ signal: 'pad:Enc#0:b3', down: false }]);
  });
  it('ignores the rest position of an axis and avoids flicker', () => {
    const s = new PadScanner();
    expect(s.scan([pad([], [-1, 0])])).toEqual([]);
    expect(s.scan([pad([], [-1, 0.7])])).toEqual([{ signal: 'pad:Enc#0:a1+', down: true }]);
    expect(s.scan([pad([], [-1, 0.5])])).toEqual([]);
    expect(s.scan([pad([], [1, 0])]).map((e) => e.signal)).toEqual(['pad:Enc#0:a1+', 'pad:Enc#0:a0+']);
  });
  it('separates two identical encoders and releases on unplug', () => {
    const s = new PadScanner();
    expect(s.scan([pad([]), null, pad([1])])).toEqual([{ signal: 'pad:Enc#1:b1', down: true }]);
    expect(s.scan([])).toEqual([{ signal: 'pad:Enc#1:b1', down: false }]);
    expect(padMissing({ coin: 'pad:Enc#1:b1' }, s.names)).toBe(true);
    expect(padMissing({ coin: 'key:KeyA' }, s.names)).toBe(false);
  });
  it('describes signals in plain words', () => {
    expect(describeSignal('pad:My: Pad #2#0:b3')).toBe('Gamepad 1: Taste 3');
    expect(describeSignal('pad:Enc#1:a0-')).toBe('Gamepad 2: Achse 0-');
    expect(describeSignal('key:ShiftLeft')).toBe('Tastatur: ShiftLeft');
  });
});

describe('button setup', () => {
  it('assigns all buttons in order', () => {
    const s = new ButtonSetup(0);
    ACTIONS.forEach((_, i) => s.press(`key:K${i}`, (i + 1) * 1000));
    expect(s.done).toBe(true);
    expect(s.bindings.player).toBe('key:K8');
    expect(setupComplete(s.bindings)).toBe(true);
  });
  it('ignores a second signal from the same press', () => {
    const s = new ButtonSetup(0);
    s.press('key:A', 1000);
    s.press('pad:Enc#0:b1', 1000 + SETTLE_MS - 1);
    expect(s.index).toBe(1);
  });
  it('rejects a button that is already used, and service keys', () => {
    const s = new ButtonSetup(0);
    s.press('key:F2', 1000);
    expect(s.index).toBe(0);
    s.press('key:A', 1000);
    s.press('key:A', 2000);
    expect(s.index).toBe(1);
    expect(s.message).toContain('Flipper links');
  });
  it('skips only optional buttons', () => {
    const s = new ButtonSetup(0);
    s.tick(10 * SKIP_AFTER_MS);
    expect(s.index).toBe(0);
    s.press('key:A', 1000);
    s.press('key:B', 2000);
    s.tick(2000 + SKIP_AFTER_MS - 1);
    expect(s.index).toBe(2);
    s.tick(2000 + SKIP_AFTER_MS);
    expect(s.index).toBe(3);
    expect(s.bindings.magnetL).toBeUndefined();
  });
});

describe('long press', () => {
  const rules = [{ id: 'setup', actions: ['plunger' as const] }, { id: 'quit', actions: ['coin' as const, 'player' as const] }];
  it('fires once and only for the exact buttons', () => {
    const h = new HoldDetector(rules);
    h.set('coin', true, 0);
    expect(h.check(HOLD_MS * 2)).toBeNull();
    h.set('player', true, 7000);
    expect(h.check(7000 + HOLD_MS - 1)).toBeNull();
    expect(h.check(7000 + HOLD_MS)).toBe('quit');
    expect(h.check(7001 + HOLD_MS)).toBeNull();
    h.set('coin', false, 20000);
    h.set('player', false, 20000);
    h.set('plunger', true, 20000);
    expect(h.check(20000 + HOLD_MS)).toBe('setup');
  });
});

it('keeps a hold through short gaps and next to a stuck button, but not after a release', () => {
  const h = new HoldDetector([{ id: 'menu', actions: ['player'] }, { id: 'quit', actions: ['coin', 'player'] }]);
  h.set('nudgeL', true, 0);
  h.set('player', true, 1000);
  for (let t = 1100; t < 1000 + HOLD_MS; t += 200) { h.set('player', false, t); h.set('player', true, t + 50); }
  expect(h.check(1000 + HOLD_MS)).toBe('menu');
  h.set('player', false, 5000);
  h.set('player', true, 6000);
  h.set('player', false, 6100);
  expect(h.check(6000 + HOLD_MS)).toBeNull();
});

it('fills a 16:10 screen on request, but never turns the ball into an egg', () => {
  expect(stageScale(1080, 1920, 1200, 1920, false)).toEqual([1, 1]);
  expect(stageScale(1080, 1920, 1200, 1920, true)).toEqual([1200 / 1080, 1]);
  expect(stageScale(1080, 1920, 1920, 1080, true)).toEqual([0.5625, 0.5625]);
});

it('measures frame rate and the longest gap', () => {
  const m = new FpsMeter();
  for (let i = 0; i <= 60; i++) m.frame(i * 20);
  m.frame(1300);
  expect(m.stats()).toEqual({ fps: 46.9, worstMs: 100 });
});
