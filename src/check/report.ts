import type { FpsStats } from '../engine/bus';
import type { DisplayInfo } from '../engine/cabinet';
import { ACTIONS, describeSignal } from '../engine/input';
import type { CheckState } from './state';
import { formatValue, SLIDERS } from '../engine/tuning';
import type { TableState } from '../playfield/table-screen';

export const displayText = (d: DisplayInfo | null) =>
  d ? `${d.width} × ${d.height}, ${d.hz} Hz${d.scale !== 1 ? `, Skalierung ${Math.round(d.scale * 100)} %` : ''}` : 'nicht gefunden';

export const fpsText = (f: FpsStats | null) =>
  f ? `${f.fps.toLocaleString('de-DE')} Bilder/s, längste Pause ${f.worstMs.toLocaleString('de-DE')} ms` : 'wird gemessen';

/** Text file to send to whoever helps with a cabinet. Contains hardware facts only, no user name or paths. */
export function buildReport(s: CheckState, date: Date, worstPollMs: number): string {
  const { displays, settings, system } = s.info;
  const buttons = ACTIONS.map((a) => {
    const tested = settings.bindings[a.id] ? (s.seen.includes(a.id) ? `, geprüft${s.longest[a.id] === undefined ? '' : `, längster Druck ${s.longest[a.id]!.toFixed(1).replace('.', ',')} s`}` : ', noch nicht gedrückt') : '';
    return `  ${a.label.padEnd(16)}${describeSignal(settings.bindings[a.id])}${tested}`;
  });
  return [
    'VIRTUAL PINBALL PRÜFBERICHT',
    `Datum: ${date.toLocaleString('de-DE')}`,
    `Version: ${system.app}`,
    '',
    'BILDSCHIRME',
    `  Anzahl:         ${displays.count}`,
    `  Spielfeld:      ${displayText(displays.playfield)}`,
    `  Punkteanzeige:  ${displayText(displays.score)}`,
    `  Getauscht:      ${settings.swap ? 'ja' : 'nein'}`,
    `  Gedreht:        ${s.info.rotation} Grad${settings.rotation === 'auto' ? ', automatisch' : ''}`,
    '',
    'BILDRATE',
    `  ${s.screen === 'table' ? 'Tisch:         ' : 'Spielfeld:     '} ${fpsText(s.fps.playfield)}`,
    `  Punkteanzeige:  ${displays.score || s.info.windowed ? fpsText(s.fps.score) : 'kein Fenster'}`,
    '',
    'RECHNER',
    `  Grafik:         ${s.gpu}`,
    `  Prozessor:      ${system.cpu}`,
    `  Speicher:       ${system.memoryGb} GB`,
    `  Windows:        ${system.windows}`,
    '',
    'TASTEN',
    ...buttons,
    `  Letztes Signal: ${s.lastSignal || 'keins'}`,
    `  Gamepads:       ${s.pads.length ? s.pads.join('; ') : 'keine'}`,
    `  Längste Pause beim Abfragen: ${worstPollMs.toFixed(1)} ms`,
    '',
    ...(s.table?.ball ? tableLines(s.table) : []),
  ].join('\n');
}

function tableLines(t: TableState): string[] {
  const { shots } = t;
  return [
    'TISCH',
    `  Bälle:          ${t.ball}, längster ${Math.round(t.bestSeconds)} s`,
    `  Linke Rampe:    ${shots.rampL.made} geschafft, ${shots.rampL.missed} zurückgerollt`,
    `  Rechte Rampe:   ${shots.rampR.made} geschafft, ${shots.rampR.missed} zurückgerollt`,
    `  Außenbahnen:    links ${shots.orbitL}, rechts ${shots.orbitR}`,
    `  Virus, CD, TURBO: ${shots.virus}, ${shots.cd}, ${shots.turbo}`,
    `  Ball hing fest: ${t.searches}`,
    ...SLIDERS.map((s) => `  ${`${s.label}:`.padEnd(16)}${formatValue(t.tuning[s.key])}`),
    '',
  ];
}
