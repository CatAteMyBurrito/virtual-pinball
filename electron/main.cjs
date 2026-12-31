const { app, BrowserWindow, ipcMain, Menu, powerSaveBlocker, screen } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { assignDisplays, playfieldRotation } = require('./displays.cjs');
const { writeAtomic, cleanSettings, loadSettings, loadPlayers, savePlayers, addScore, loadScores, saveScores, renameInScores, isWritable } = require('./store.cjs');

// Windowed mode shows both windows on one screen, for development and tests.
const windowed = process.argv.includes('--windowed');

// Portable: everything is stored next to the program, so the folder can be copied.
const home = process.env.PINBALL_DATA
  ?? (app.isPackaged ? path.dirname(process.execPath) : path.join(__dirname, '..', '.data'));
const portable = isWritable(home);
const root = portable ? home : app.getPath('userData');
const dataDir = path.join(root, 'daten');
app.setPath('userData', path.join(dataDir, 'browser'));
const settingsFile = path.join(dataDir, 'einstellungen.json');
const playersFile = path.join(dataDir, 'spieler.json');
const scoresFile = path.join(dataDir, 'bestenliste.json');
const reportFile = path.join(root, 'Pruefbericht.txt');
const tuningFile = path.join(root, 'tisch.json');

for (const s of ['disable-renderer-backgrounding', 'disable-background-timer-throttling',
  'disable-backgrounding-occluded-windows']) app.commandLine.appendSwitch(s);
// Music starts without a mouse click.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// Windows sometimes takes a full-screen window for covered. Its picture would then freeze.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

// Short log of starts, ends and faults, to explain anything odd on the cabinet later.
const logFile = path.join(dataDir, 'protokoll.txt');
function log(text) {
  try {
    if (fs.existsSync(logFile) && fs.statSync(logFile).size > 200_000) fs.renameSync(logFile, `${logFile}.alt`);
    fs.mkdirSync(dataDir, { recursive: true });
    fs.appendFileSync(logFile, `${new Date().toISOString()} ${text}\r\n`);
  } catch { /* A full or read-only disk must not stop the game. */ }
}

// Read when Electron is ready: only then the language of Windows is known.
let settings;
let players = [];
let scores = {};
let playfield = null;
let score = null;
let quitting = false;

// Only the finished program may start with Windows, never a development or test run.
const canAutostart = app.isPackaged && !windowed;
function applyAutostart() {
  if (!canAutostart) return;
  try {
    // Up to 0.3.0 the program was called Bootsektor. Its autostart entry would start the old one too.
    app.setLoginItemSettings({ openAtLogin: false, name: 'electron.app.Bootsektor' });
    app.setLoginItemSettings({ openAtLogin: settings.autostart, path: process.execPath });
    log(`autostart ${settings.autostart ? 'on' : 'off'}`);
  } catch (e) { log(`autostart: ${e.message}`); }
}

function describe(d) {
  if (!d) return null;
  return {
    id: d.id,
    width: Math.round(d.size.width * d.scaleFactor),
    height: Math.round(d.size.height * d.scaleFactor),
    hz: Math.round(d.displayFrequency),
    scale: d.scaleFactor,
  };
}

function placement() {
  return assignDisplays(screen.getAllDisplays(), screen.getPrimaryDisplay().id, settings.swap);
}

function info() {
  const p = placement();
  return {
    settings,
    players,
    scores,
    canAutostart,
    rotation: windowed && settings.rotation === 'auto' ? 0 : playfieldRotation(settings.rotation, p),
    windowed,
    portable,
    displays: { playfield: describe(p.playfield), score: describe(p.score), count: screen.getAllDisplays().length },
    system: {
      windows: os.release(),
      cpu: os.cpus()[0]?.model.trim() ?? '',
      memoryGb: Math.round(os.totalmem() / 2 ** 30),
      app: app.getVersion(),
    },
  };
}

function createWindow(kind) {
  const win = new BrowserWindow({
    show: false,
    frame: windowed,
    backgroundColor: '#000000',
    // The score window never takes the focus, so button presses always reach the playfield.
    focusable: windowed || kind === 'playfield',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      backgroundThrottling: false,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.on('render-process-gone', (_e, d) => {
    log(`${kind}: renderer gone, ${d.reason}`);
    if (!quitting) win.reload();
  });
  win.webContents.on('console-message', (e) => { if (e.level === 'error') log(`${kind}: ${String(e.message).slice(0, 500)}`); });
  win.on('close', () => log(`${kind}: window closing${quitting ? '' : ', not requested by the program'}`));
  win.loadFile(path.join(__dirname, '..', 'dist', `${kind}.html`));
  return win;
}

function cover(win, display) {
  win.setBounds(display.bounds);
  // A second call fixes the size when the screens use different scaling.
  win.setBounds(display.bounds);
  win.setFullScreen(true);
}

function openScore() {
  score = createWindow('score');
  score.on('closed', () => {
    score = null;
    if (!quitting) setTimeout(layout, 300);
  });
}

// Puts both windows in place. Runs at start and whenever a screen changes.
function layout() {
  if (quitting || !playfield) return;
  const p = placement();
  const wantScore = windowed || p.score !== null;
  if (wantScore && !score) openScore();
  if (!wantScore && score) {
    const old = score;
    score = null;
    old.removeAllListeners('closed');
    old.destroy();
  }
  if (windowed) {
    const a = screen.getPrimaryDisplay().workArea;
    const h = Math.min(a.height - 40, 960);
    playfield.setBounds({ x: a.x + 20, y: a.y + 20, width: Math.round(h * 0.56), height: h });
    score.setBounds({ x: a.x + 40 + Math.round(h * 0.56), y: a.y + 20, width: 960, height: 630 });
  } else {
    for (const [win, d] of [[playfield, p.playfield], [score, p.score]]) {
      if (!win) continue;
      win.setFullScreen(false);
      cover(win, d);
    }
  }
  score?.showInactive();
  playfield.show();
  playfield.focus();
  playfield.webContents.send('info', info());
}

function fromOurWindow(e) {
  return e.sender === playfield?.webContents || e.sender === score?.webContents;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => playfield?.focus());
  app.on('before-quit', () => { log('quit'); quitting = true; fs.unwatchFile(tuningFile); });
  app.on('child-process-gone', (_e, d) => log(`${d.type} process gone, ${d.reason}`));
  app.on('window-all-closed', () => app.quit());

  app.whenReady().then(() => {
    settings = loadSettings(settingsFile, app.getPreferredSystemLanguages()[0]?.startsWith('de') === false ? 'en' : 'de');
    Menu.setApplicationMenu(null);
    powerSaveBlocker.start('prevent-display-sleep');

    ipcMain.handle('info', () => info());
    ipcMain.handle('settings:save', (e, patch) => {
      if (e.sender !== playfield?.webContents) return info();
      const before = settings;
      settings = cleanSettings({ ...settings, ...patch });
      writeAtomic(settingsFile, JSON.stringify(settings, null, 2));
      if (before.swap !== settings.swap) layout();
      if (before.autostart !== settings.autostart) applyAutostart();
      return info();
    });
    ipcMain.handle('players:save', (e, list) => {
      if (e.sender !== playfield?.webContents) return info();
      players = savePlayers(playersFile, list);
      const renamed = renameInScores(scores, players);
      if (JSON.stringify(renamed) !== JSON.stringify(scores)) saveScores(scoresFile, (scores = renamed));
      return info();
    });
    // Results of a finished game. Only the best one of each player stays in the list.
    ipcMain.handle('scores:add', (e, table, results) => {
      if (e.sender !== playfield?.webContents || !/^[a-z]+$/.test(table) || !Array.isArray(results)) return info();
      const date = new Date().toISOString();
      const before = scores[table] ?? [];
      const list = results
        .filter((r) => typeof r?.player === 'string' && typeof r.name === 'string' && Number.isFinite(r.score))
        .reduce((l, r) => addScore(l, { player: r.player, name: r.name, score: Math.round(r.score), date }), before);
      if (list !== before) saveScores(scoresFile, (scores = { ...scores, [table]: list }));
      return info();
    });
    ipcMain.handle('report:save', (e, text) => {
      if (e.sender !== playfield?.webContents || typeof text !== 'string') return null;
      // Byte order mark and CRLF, so every Windows editor shows umlauts and lines correctly.
      writeAtomic(reportFile, `\ufeff${text.replace(/\r?\n/g, '\r\n')}`);
      return !portable ? reportFile : settings.language === 'de' ? 'Pruefbericht.txt im Programmordner' : 'Pruefbericht.txt in the program folder';
    });
    // Table values: a plain file that can be edited while the game runs.
    let lastTuning = null;
    const readTuning = () => {
      try { return fs.readFileSync(tuningFile, 'utf8').replace(/^\ufeff/, ''); } catch { return null; }
    };
    ipcMain.handle('tuning:load', () => (lastTuning = readTuning()));
    ipcMain.handle('tuning:save', (e, text) => {
      if (e.sender !== playfield?.webContents || typeof text !== 'string' || text.length > 10_000) return;
      lastTuning = text;
      writeAtomic(tuningFile, text);
    });
    fs.watchFile(tuningFile, { interval: 500 }, () => {
      const text = readTuning();
      if (text === null || text === lastTuning) return;
      lastTuning = text;
      playfield?.webContents.send('tuning', text);
    });
    ipcMain.on('quit', (e) => { if (fromOurWindow(e)) { log('quit requested by buttons'); app.quit(); } });
    ipcMain.on('bus', (e, msg) => {
      if (e.sender === playfield?.webContents) score?.webContents.send('bus', msg);
      else if (e.sender === score?.webContents) playfield?.webContents.send('bus', msg);
    });

    try { players = loadPlayers(playersFile); } catch (e) { log(`players: ${e.message}`); }
    try { scores = loadScores(scoresFile); } catch (e) { log(`scores: ${e.message}`); }
    // The program folder may have moved since the last start.
    if (settings.autostart) applyAutostart();
    log(`start ${app.getVersion()}, screens ${screen.getAllDisplays().length}`);
    playfield = createWindow('playfield');
    playfield.on('closed', () => { quitting = true; app.quit(); });
    layout();

    let timer;
    const relayout = () => { clearTimeout(timer); timer = setTimeout(layout, 500); };
    screen.on('display-added', relayout);
    screen.on('display-removed', relayout);
    screen.on('display-metrics-changed', (_e, _d, changed) => {
      if (!windowed && changed.some((c) => c !== 'workArea')) relayout();
    });
  });
}
