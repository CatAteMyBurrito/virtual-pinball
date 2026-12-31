// Drives the real program: menu, setup, check screen, test table, window restart, saved settings, quit.
// Usage: node e2e/run.mjs <setup|restart|table|menu> [path to packaged exe]
// The parts use their own data folder, so they can run at the same time.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import electronPath from 'electron';
import { _electron } from 'playwright-core';

const part = process.argv[2];
const exe = process.argv[3];
const out = path.join('e2e', 'out');
fs.mkdirSync(out, { recursive: true });
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'pinball-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function launch(args = ['--windowed']) {
  const app = await _electron.launch({
    executablePath: exe ?? electronPath,
    args: exe ? [...args, '--mute-audio'] : ['.', ...args, '--mute-audio'],
    env: { ...process.env, PINBALL_DATA: data },
  });
  const t0 = Date.now();
  app.process().on('exit', (code, sig) => console.log(part, `program ended after ${Date.now() - t0} ms, code ${code} ${sig ?? ''}`));
  app.process().stderr.on('data', (d) => { if (!/DevTools|Debugger/.test(d)) console.log(part, 'stderr:', String(d).slice(0, 500)); });
  const find = async (kind) => {
    for (let i = 0; i < 100; i++) {
      const w = app.windows().find((p) => !p.isClosed() && p.url().includes(`${kind}.html`));
      if (w) return w;
      await sleep(100);
    }
    throw new Error(`no ${kind} window`);
  };
  return { app, find };
}

const errors = [];
if (part === 'setup') {
const { app, find } = await launch();
const pf = await find('playfield');
let sc = await find('score');
for (const p of [pf, sc]) p.on('pageerror', (e) => errors.push(e.message));

// Setup: eight keyboard buttons and one gamepad button.
await pf.waitForSelector('text=Flipper links');
await sleep(600);
await pf.screenshot({ path: `${out}/1-setup.png` });
await sc.waitForSelector('text=Flipper links');
await pf.evaluate(() => {
  window.fakePads = [];
  navigator.getGamepads = () => window.fakePads;
  window.fakePress = (b) => {
    window.fakePads = [{ id: 'Test Encoder', connected: true, axes: [0, 0], buttons: Array.from({ length: 12 }, (_, i) => ({ pressed: i === b })) }];
  };
});
const keys = ['ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'KeyZ', 'Slash', 'Enter', 'Digit5'];
for (const k of keys) { await pf.keyboard.press(k); await sleep(500); }
await pf.waitForSelector('text=Männchen');
await pf.evaluate(() => window.fakePress(7));
await pf.waitForSelector('text=Prüfprogramm');
await pf.evaluate(() => window.fakePress(-1));

// Check screen: lamps, both frame rates, score window follows.
await pf.keyboard.down('ShiftLeft');
await pf.waitForSelector('[data-action=flipperL].on');
await pf.keyboard.up('ShiftLeft');
await pf.waitForSelector('[data-action=flipperL].seen:not(.on)');
await sc.waitForSelector('text=/Drück noch: Flipper rechts/');
await sleep(6000);
await pf.screenshot({ path: `${out}/2-check.png` });
await sc.screenshot({ path: `${out}/3-score.png` });
console.log('gpu/fps:', (await sc.innerText('dl')).replace(/\n+/g, ' | '));

// Unplugged button box.
await pf.evaluate(() => { window.fakePads = []; });
await sc.waitForSelector('text=/USB-Kabel/');
await pf.evaluate(() => window.fakePress(-1));

// The score window closes and comes back with the full state.
await sc.close();
await sleep(1500);
sc = await find('score');
await sc.waitForSelector('text=/Drück noch: Flipper rechts/', { timeout: 5000 });

// Long press rotates the playfield, first towards the upright cabinet screen.
await pf.keyboard.down('Slash');
await sleep(3300);
await pf.keyboard.up('Slash');
const saved = () => JSON.parse(fs.readFileSync(path.join(data, 'daten', 'einstellungen.json'), 'utf8'));
assert.equal(saved().rotation, 270);
assert.equal(saved().bindings.player, 'pad:Test Encoder#0:b7');

const report = fs.readFileSync(path.join(data, 'Pruefbericht.txt'), 'utf8');
assert.match(report, /Flipper links\s+Tastatur: ShiftLeft, geprüft/);
assert.ok(!report.includes(os.userInfo().username), 'report contains the user name');
fs.writeFileSync(`${out}/report.txt`, report);

await app.close();
}

if (part === 'restart') {
// Saved bindings are used, no setup. COIN + player held together quits.
fs.mkdirSync(path.join(data, 'daten'));
fs.writeFileSync(path.join(data, 'daten', 'einstellungen.json'), JSON.stringify({ version: 1, bindings: {
  flipperL: 'key:ShiftLeft', flipperR: 'key:ShiftRight', plunger: 'key:Enter', coin: 'key:Digit5', player: 'pad:Test Encoder#0:b7' } }));
fs.writeFileSync(path.join(data, 'daten', 'spieler.json'), JSON.stringify({ version: 1, players: [{ id: 'p1', name: 'Ida' }] }));
let { app, find } = await launch();
let pf = await find('playfield');
pf.on('pageerror', (e) => errors.push(e.message));
await pf.waitForSelector('text=DRÜCK GRÜN');
await pf.evaluate(() => { navigator.getGamepads = () => [{ id: 'Test Encoder', connected: true, axes: [], buttons: Array.from({ length: 12 }, (_, i) => ({ pressed: i === 7 })) }]; });
const closed = app.waitForEvent('close', { timeout: 8000 });
await pf.keyboard.down('Digit5');
await closed;

// Real mode: full screen, window count matches the screens.
({ app, find } = await launch([]));
pf = await find('playfield');
await pf.waitForSelector('.m-field');
await sleep(1200);
const real = await app.evaluate(({ BrowserWindow, screen }) => ({
  screens: screen.getAllDisplays().map((d) => d.bounds),
  windows: BrowserWindow.getAllWindows().map((w) => ({ bounds: w.getBounds(), full: w.isFullScreen(), focus: w.isFocused() })),
}));
console.log('real mode:', JSON.stringify(real));
assert.equal(real.windows.length, Math.min(2, real.screens.length));
assert.ok(real.windows.every((w) => w.full));
await pf.keyboard.press('Enter');
await sleep(300);
await pf.screenshot({ path: `${out}/r-real.png` });
for (let i = 0; i < 3; i++) { await pf.keyboard.press('Enter'); await sleep(200); }
await sleep(600);
if (real.screens.length === 1) await pf.waitForSelector('#hud:has-text("Ida")');
await pf.screenshot({ path: `${out}/r-game.png` });
await app.close();
}

if (part === 'table') {
// The grey test table, played with the keyboard, and the value file.
fs.mkdirSync(path.join(data, 'daten'));
fs.writeFileSync(path.join(data, 'daten', 'einstellungen.json'), JSON.stringify({ version: 1, bindings: {
  flipperL: 'key:ShiftLeft', flipperR: 'key:ShiftRight', magnetL: 'key:ControlLeft', magnetR: 'key:ControlRight',
  nudgeL: 'key:KeyZ', nudgeR: 'key:Slash', plunger: 'key:Enter', coin: 'key:Digit5', player: 'key:Digit1' } }));
const { app, find } = await launch();
const pf = await find('playfield');
const sc = await find('score');
for (const p of [pf, sc]) p.on('pageerror', (e) => errors.push(e.message));
const tuningFile = path.join(data, 'tisch.json');
const tuning = () => JSON.parse(fs.readFileSync(tuningFile, 'utf8'));
await pf.waitForSelector('text=DRÜCK GRÜN');
assert.equal(tuning().gravity, 1000);
assert.ok(fs.existsSync(path.join(data, 'daten', 'spieler.json')));

// Menu: settings, table feel, try it.
for (const k of ['Enter', 'ShiftRight', 'Slash', 'Slash', 'Enter', 'ShiftRight', 'ShiftRight', 'ShiftRight', 'Enter', 'ShiftLeft', 'ShiftLeft']) await pf.keyboard.press(k);
await sc.waitForSelector('.m-rows .on:has-text("Ausprobieren")');
await pf.keyboard.press('Enter');
await sc.waitForSelector('text=/Testtisch, Ball 1/');
await sleep(600);
await pf.screenshot({ path: `${out}/4-table.png` });
await sc.screenshot({ path: `${out}/5-table-score.png` });

// The magnet buttons light their rings.
for (const [key, x0] of [['ControlLeft', 0], ['ControlRight', 0.8]]) {
  const { width, height } = await pf.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  const clip = { x: width * x0, y: height * 0.7, width: width * 0.12, height: height * 0.12 };
  const dark = await pf.screenshot({ clip });
  assert.ok(dark.equals(await pf.screenshot({ clip })), 'picture is not still');
  await pf.keyboard.down(key);
  const lit = await pf.screenshot({ clip });
  await pf.keyboard.up(key);
  assert.ok(!dark.equals(lit), `${key} shows no effect`);
  await sleep(800);
}

// Full launch, then flip both flippers while the ball is in play.
await pf.keyboard.down('Enter');
await sleep(1300);
await pf.keyboard.up('Enter');
await sc.waitForSelector('text=/Ballzeit/');
await pf.keyboard.down('ShiftLeft');
await pf.keyboard.down('ShiftRight');
await sleep(150);
await pf.screenshot({ path: `${out}/6-play.png` });
await pf.keyboard.up('ShiftLeft');
await pf.keyboard.up('ShiftRight');

// Values: buttons, then the file, then a broken file.
await pf.keyboard.press('Digit5');
await pf.keyboard.press('Slash');
await sc.waitForSelector('.on:has-text("1.050")');
await pf.screenshot({ path: `${out}/7-values.png` });
await sc.screenshot({ path: `${out}/8-values-score.png` });
await sleep(900);
assert.equal(tuning().gravity, 1050);
await pf.evaluate(() => { const i = document.querySelector('#strip input'); i.value = '1200'; i.dispatchEvent(new Event('input')); });
await sleep(900);
assert.equal(tuning().gravity, 1200);
fs.writeFileSync(tuningFile, JSON.stringify({ ...tuning(), gravity: 800 }));
await sc.waitForSelector('.on:has-text("800")', { timeout: 4000 });
fs.writeFileSync(tuningFile, '{ "gravity": 900,, }');
await sc.waitForSelector('text=/Tippfehler/', { timeout: 4000 });
assert.ok(await sc.locator('.on:has-text("800")').count());
await pf.keyboard.press('Digit5');

// Too much nudging ends in a tilt.
fs.writeFileSync(tuningFile, JSON.stringify({ gravity: 300 }));
await sleep(900);
await pf.keyboard.down('Enter');
await sleep(1300);
await pf.keyboard.up('Enter');
await sleep(300);
for (let i = 0; i < 5; i++) { await pf.keyboard.press('KeyZ'); await sleep(280); }
await sc.waitForSelector('text=/Tilt/');

await sleep(6000);
const report = fs.readFileSync(path.join(data, 'Pruefbericht.txt'), 'utf8');
console.log(report.split('\n').filter((l) => /Tisch:|Bälle|hing/.test(l)).join(' | '));
assert.match(report, /TISCH/);
await pf.keyboard.press('Digit1');
await sc.waitForSelector('text=/Pause: ► Weiter spielen/');
await pf.keyboard.press('ShiftRight');
await pf.keyboard.press('Enter');
await sc.waitForSelector('text=EINSTELLUNGEN');
await app.close();
}

if (part === 'menu') {
// All menu pages with the cabinet buttons, stored data, and a short game for two players.
const dir = path.join(data, 'daten');
const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
fs.mkdirSync(dir);
fs.writeFileSync(path.join(dir, 'einstellungen.json'), JSON.stringify({ version: 2, balls: 1, ballSave: 0, bindings: {
  flipperL: 'key:ShiftLeft', flipperR: 'key:ShiftRight', magnetL: 'key:ControlLeft', magnetR: 'key:ControlRight',
  nudgeL: 'key:KeyZ', nudgeR: 'key:Slash', plunger: 'key:Enter', coin: 'key:Digit5', player: 'key:Digit1' } }));
fs.writeFileSync(path.join(dir, 'spieler.json'), JSON.stringify({ version: 1, players: [{ id: 'p1', name: 'Ida' }, { id: 'p2', name: 'Timo' }, { id: 'p3', name: 'Clara' }] }));
fs.writeFileSync(path.join(dir, 'bestenliste.json'), JSON.stringify({ version: 1, tables: { bootsektor: [
  { player: 'p2', name: 'Timo', score: 4120500, date: '2026-12-28' }, { player: 'p3', name: 'Clara', score: 1945000, date: '2026-12-27' }] } }));
const { app, find } = await launch();
const pf = await find('playfield');
const sc = await find('score');
for (const p of [pf, sc]) p.on('pageerror', (e) => errors.push(e.message));
// Exact picture size of the menu, so nothing is hidden by scaling.
await app.evaluate(({ BrowserWindow }) => { for (const w of BrowserWindow.getAllWindows()) if (w.webContents.getURL().includes('score')) w.setContentSize(1280, 800); });
const B = { up: 'ShiftLeft', down: 'ShiftRight', left: 'KeyZ', right: 'Slash', ok: 'Enter', back: 'Digit5', player: 'Digit1' };
const go = async (...keys) => { for (const k of keys) await pf.keyboard.press(B[k]); };
let shot = 0;
const see = async (text, name) => {
  await sc.waitForSelector(`text=${text}`, { timeout: 4000 });


  await sc.screenshot({ path: `${out}/m${String(++shot).padStart(2, '0')}-${name}.png` });
};
await see('GRÜN!', 'start');
await pf.screenshot({ path: `${out}/m-field-start.png` });
await go('ok'); await see('TISCH WÄHLEN', 'main');
await pf.screenshot({ path: `${out}/m-field-main.png` });
await go('right', 'right', 'ok'); await see('Schwarzstrom ist noch nicht fertig.', 'placeholder');
await go('right', 'down', 'right', 'ok'); await see('4.120.500', 'scores');
await go('back', 'right', 'ok'); await see('umbenennen erhalten', 'categories');
await go('ok'); await see('umbenennen ►', 'names');
await go('down', 'right', 'ok'); await see('Timo löschen?', 'delete');
await go('back', 'left', 'ok'); await see('NAME ÄNDERN', 'rename');
// Timo becomes Tima: erase one letter, A, done. The record follows.
await go('left', 'left', 'ok', 'right', 'right', 'ok', 'left', 'ok');
await sc.waitForSelector('.m-rows .on:has-text("Tima")');
await go('back', 'back');
await sc.waitForSelector('text=TISCH WÄHLEN');
await go('down', 'left', 'ok'); await sc.waitForSelector('.m-scores');
await sc.waitForSelector('.m-scores >> text=Tima');
assert.deepEqual([read('spieler.json').players[1], read('bestenliste.json').tables.bootsektor[0].name], [{ id: 'p2', name: 'Tima' }, 'Tima']);
await go('back', 'right', 'ok', 'down', 'ok', 'right'); await see('◄ 2 ►', 'game');
assert.equal(read('einstellungen.json').balls, 2);
await go('left');
await go('back', 'down', 'ok');
await pf.keyboard.down(B.right); await sleep(900); await pf.keyboard.up(B.right);
await see('◄ 100 % ►', 'sound');
await go('back', 'down', 'ok'); await see('Ausprobieren', 'feel');
await go('back', 'down', 'ok'); await see('Tasten neu einrichten', 'buttons');
await go('back', 'down', 'ok'); await see('Prüfprogramm', 'system');
await go('right'); await see('SETTINGS', 'english');
assert.equal(read('einstellungen.json').language, 'en');
await go('left'); await sc.waitForSelector('text=EINSTELLUNGEN');
await go('down', 'right'); await sc.waitForSelector('text=◄ Ja ►');
await go('left');
await go('down', 'ok'); await sc.waitForSelector('text=Punkteanzeige');
await pf.keyboard.press('F4'); await sc.waitForSelector('.m-rows .on:has-text("Prüfprogramm")');
await go('back', 'back', 'down', 'right', 'ok'); await see('Programm beenden?', 'quit');
await go('back', 'up', 'ok'); await see('Name wählen', 'choose');
await go('player', 'player'); await sc.waitForSelector('.p2.choosing');
await go('down', 'ok'); await see('NEUER NAME', 'new-name');
await go('back', 'back'); await see('Alle bereit?', 'ready');
await go('ok');
await sc.waitForSelector('text=/, Ball 1 von 1/');
const first = await sc.innerText('h1');
await sleep(400);
await pf.screenshot({ path: `${out}/m-game.png` });
await sc.screenshot({ path: `${out}/g-score.png` });
// Push both balls out quickly.
for (let i = 0; i < 2; i++) {
  if (i) { await sc.waitForFunction((t) => document.querySelector('h1')?.innerText !== t, first, { timeout: 60000 }); console.log('turns:', first, '/', await sc.innerText('h1')); }
  await pf.keyboard.down('Enter'); await sleep(700); await pf.keyboard.up('Enter');
}
await sc.waitForSelector('text=Ewige Bestenliste', { timeout: 60000 });
await sleep(300);
await sc.screenshot({ path: `${out}/g-result.png` });
await pf.screenshot({ path: `${out}/g-result-field.png` });
// Both results are in the list, unless a player already had a better one.
const list = read('bestenliste.json').tables.bootsektor;
console.log('scores:', list.map((e) => `${e.name} ${e.score}`).join(', '));
const [, ida] = /Ida\s+([\d.]+)/.exec(await sc.innerText('.b-cols'));
assert.equal(list.find((e) => e.player === 'p1')?.score ?? 0, Number(ida.replaceAll('.', '')));
// Rematch with the same players, then a short press opens the pause, and the menu is two buttons away.
await go('ok');
await sc.waitForSelector(`h1:has-text("${first}")`);
await sleep(300);
await go('player');
await sc.waitForSelector('.b-over >> text=Weiter spielen');
await sc.screenshot({ path: `${out}/g-pause.png` });
await pf.screenshot({ path: `${out}/g-pause-field.png` });
await go('ok');
await sc.waitForSelector('.b-over', { state: 'detached' });
await go('back');
await sc.waitForSelector('.b-over');
await go('down', 'ok');
await sc.waitForSelector('text=TISCH WÄHLEN', { timeout: 6000 });

// With ball save on, the lost ball comes back and still counts as the first. Holding the player button leaves the game.
await go('down', 'left', 'left', 'ok', 'down', 'ok', 'down', ...Array(12).fill('right'));
await sc.waitForSelector('text=◄ 60 Sekunden ►');
await go('back', 'back', 'up', 'ok', 'ok', 'ok');
await sc.waitForSelector('text=/, Ball 1 von 1/');
await sleep(400);
await pf.keyboard.down('Enter'); await sleep(700); await pf.keyboard.up('Enter');
await sc.waitForSelector('text=/Ball gerettet/', { timeout: 40000 });
await sc.waitForSelector('text=/Grün halten/');
assert.match(await sc.innerText('h1'), /Ball 1 von 1/);
await pf.keyboard.down(B.player); await sleep(3300); await pf.keyboard.up(B.player);
await sc.waitForSelector('text=TISCH WÄHLEN');
await app.close();
}

assert.deepEqual(errors, []);
console.log(part, 'ok');
process.exit(0);
