const fs = require('node:fs');
const path = require('node:path');

// Write to a temporary file, then rename: a power cut never leaves half a file.
function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeSync(fd, text);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, file);
}

// Whole numbers with their limits. The menu uses the same limits.
const NUMBERS = { balls: [3, 1, 9], ballSave: [15, 0, 60], magnetSaves: [1, 0, 3], music: [70, 0, 100], effects: [80, 0, 100] };

// Unknown or damaged values fall back to defaults, so the program always starts.
// The language of a new installation follows Windows, see main.cjs.
function cleanSettings(raw, language = 'de') {
  const s = raw && typeof raw === 'object' ? raw : {};
  const bindings = {};
  if (s.bindings && typeof s.bindings === 'object' && !Array.isArray(s.bindings)) {
    for (const [k, v] of Object.entries(s.bindings)) if (typeof v === 'string') bindings[k] = v;
  }
  // Version 1 chose the screens differently, so its corrections would now be wrong.
  const current = s.version === 2;
  const numbers = {};
  for (const [key, [normal, min, max]] of Object.entries(NUMBERS)) {
    numbers[key] = Number.isFinite(s[key]) ? Math.min(max, Math.max(min, Math.round(s[key]))) : normal;
  }
  return {
    version: 2,
    bindings,
    swap: current && s.swap === true,
    rotation: current && [0, 90, 270].includes(s.rotation) ? s.rotation : 'auto',
    ...numbers,
    lessFlash: s.lessFlash === true,
    stretch: s.stretch === true,
    autostart: s.autostart === true,
    language: ['de', 'en'].includes(s.language) ? s.language : language,
  };
}

function loadSettings(file, language) {
  try {
    return cleanSettings(JSON.parse(fs.readFileSync(file, 'utf8')), language);
  } catch {
    return cleanSettings(null, language);
  }
}

// The id stays the same when a player is renamed, so records keep their owner.
// Optional: electron/spieler-vorgabe.json with a list of names that a new installation starts with.
function defaultPlayers() {
  const file = path.join(__dirname, 'spieler-vorgabe.json');
  if (!fs.existsSync(file)) return [];
  return JSON.parse(fs.readFileSync(file, 'utf8')).map((name, i) => ({ id: `p${i + 1}`, name }));
}
const NAME_LENGTH = 8;

// Skips damaged entries and names that differ only in upper and lower case. An empty list is valid.
function cleanPlayers(raw) {
  const ids = new Set();
  const names = new Set();
  const out = [];
  for (const p of raw) {
    if (typeof p?.id !== 'string' || !p.id || typeof p.name !== 'string') continue;
    const name = p.name.trim().slice(0, NAME_LENGTH);
    const key = name.toLocaleLowerCase('de');
    if (!name || ids.has(p.id) || names.has(key)) continue;
    ids.add(p.id);
    names.add(key);
    out.push({ id: p.id, name });
  }
  return out;
}

// The first start creates the file with the default players. A damaged file is kept next to the new one.
function loadPlayers(file, defaults = defaultPlayers()) {
  if (fs.existsSync(file)) {
    try {
      const { players } = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\ufeff/, ''));
      if (Array.isArray(players)) return cleanPlayers(players);
    } catch { /* Handled below. */ }
    fs.renameSync(file, `${file}.defekt`);
  }
  writeAtomic(file, JSON.stringify({ version: 1, players: defaults }, null, 2));
  return structuredClone(defaults);
}

function savePlayers(file, players) {
  const clean = cleanPlayers(Array.isArray(players) ? players : []);
  writeAtomic(file, JSON.stringify({ version: 1, players: clean }, null, 2));
  return clean;
}

// ---- high scores: one list per table, best result per player ----
const TOP = 10;

/** Adds a result. On equal scores the older entry stays ahead. */
function addScore(list, entry) {
  const old = list.find((e) => e.player === entry.player);
  if (entry.score <= 0 || (old && old.score >= entry.score)) return list;
  const rest = list.filter((e) => e !== old);
  const at = rest.findIndex((e) => e.score < entry.score);
  rest.splice(at < 0 ? rest.length : at, 0, entry);
  return rest.slice(0, TOP);
}

function cleanScores(raw) {
  const out = {};
  for (const [table, list] of Object.entries(raw)) {
    if (!Array.isArray(list)) continue;
    out[table] = list
      .filter((e) => typeof e?.player === 'string' && typeof e.name === 'string' && Number.isFinite(e.score) && typeof e.date === 'string')
      .map((e) => ({ player: e.player, name: e.name.slice(0, NAME_LENGTH), score: Math.round(e.score), date: e.date }))
      .reduce(addScore, []);
  }
  return out;
}

function loadScores(file) {
  if (!fs.existsSync(file)) return {};
  try {
    const { tables } = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\ufeff/, ''));
    if (tables && typeof tables === 'object') return cleanScores(tables);
  } catch { /* Handled below. */ }
  fs.renameSync(file, `${file}.defekt`);
  return {};
}

/** Renamed players keep their records. Entries of deleted players keep the last name. */
function renameInScores(scores, players) {
  const names = new Map(players.map((p) => [p.id, p.name]));
  return Object.fromEntries(Object.entries(scores).map(([table, list]) => [table, list.map((e) => ({ ...e, name: names.get(e.player) ?? e.name }))]));
}

function saveScores(file, tables) {
  writeAtomic(file, JSON.stringify({ version: 1, tables }, null, 2));
}

function isWritable(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, `.probe-${process.pid}`);
    fs.writeFileSync(probe, '');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

module.exports = { writeAtomic, cleanSettings, loadSettings, loadPlayers, savePlayers, addScore, loadScores, saveScores, renameInScores, isWritable };
