import { num, tr } from '../engine/i18n';
import type { FpsStats } from '../engine/bus';
import type { DisplayInfo } from '../engine/cabinet';
import { ACTIONS, describeSignal } from '../engine/input';
import type { CheckState } from './state';
import { formatValue, SLIDERS } from '../engine/tuning';
import type { TableState } from '../playfield/table-screen';

export const displayText = (d: DisplayInfo | null) =>
  d ? `${d.width} × ${d.height}, ${d.hz} Hz${d.scale !== 1 ? `, ${tr('Skalierung', 'scaling')} ${Math.round(d.scale * 100)} %` : ''}` : tr('nicht gefunden', 'not found');

export const fpsText = (f: FpsStats | null) =>
  f ? `${num(f.fps)} ${tr('Bilder/s, längste Pause', 'frames/s, longest gap')} ${num(f.worstMs)} ms` : tr('wird gemessen', 'measuring');

/** Text file to send to whoever helps with a cabinet. Contains hardware facts only, no user name or paths. */
export function buildReport(s: CheckState, date: Date, worstPollMs: number): string {
  const { displays, settings, system } = s.info;
  const buttons = ACTIONS.map((a) => {
    const tested = settings.bindings[a.id] ? (s.seen.includes(a.id) ? `, ${tr('geprüft', 'tested')}${s.longest[a.id] === undefined ? '' : `, ${tr('längster Druck', 'longest press')} ${num(s.longest[a.id]!, { maximumFractionDigits: 1, minimumFractionDigits: 1 })} s`}` : `, ${tr('noch nicht gedrückt', 'not pressed yet')}`) : '';
    return `  ${a.label.padEnd(16)}${describeSignal(settings.bindings[a.id])}${tested}`;
  });
  return [
    tr('VIRTUAL PINBALL PRÜFBERICHT', 'VIRTUAL PINBALL CHECK REPORT'),
    `${tr('Datum', 'Date')}: ${date.toLocaleString(tr('de-DE', 'en-GB'))}`,
    `Version: ${system.app}`,
    '',
    tr('BILDSCHIRME', 'SCREENS'),
    `  ${tr('Anzahl:        ', 'Count:         ')} ${displays.count}`,
    `  ${tr('Spielfeld:     ', 'Playfield:     ')} ${displayText(displays.playfield)}`,
    `  ${tr('Punkteanzeige: ', 'Score screen:  ')} ${displayText(displays.score)}`,
    `  ${tr('Getauscht:     ', 'Swapped:       ')} ${settings.swap ? tr('ja', 'yes') : tr('nein', 'no')}`,
    `  ${tr('Gedreht:       ', 'Rotated:       ')} ${s.info.rotation} ${tr('Grad', 'degrees')}${settings.rotation === 'auto' ? tr(', automatisch', ', automatic') : ''}`,
    '',
    tr('BILDRATE', 'FRAME RATE'),
    `  ${s.screen === 'table' ? tr('Tisch:         ', 'Table:         ') : tr('Spielfeld:     ', 'Playfield:     ')} ${fpsText(s.fps.playfield)}`,
    `  ${tr('Punkteanzeige: ', 'Score screen:  ')} ${displays.score || s.info.windowed ? fpsText(s.fps.score) : tr('kein Fenster', 'no window')}`,
    '',
    tr('RECHNER', 'COMPUTER'),
    `  ${tr('Grafik:        ', 'Graphics:      ')} ${s.gpu}`,
    `  ${tr('Prozessor:     ', 'Processor:     ')} ${system.cpu}`,
    `  ${tr('Speicher:      ', 'Memory:        ')} ${system.memoryGb} GB`,
    `  Windows:        ${system.windows}`,
    '',
    tr('TASTEN', 'BUTTONS'),
    ...buttons,
    `  ${tr('Letztes Signal:', 'Last signal:   ')} ${s.lastSignal || tr('keins', 'none')}`,
    `  Gamepads:       ${s.pads.length ? s.pads.join('; ') : tr('keine', 'none')}`,
    `  ${tr('Längste Pause beim Abfragen', 'Longest polling gap')}: ${worstPollMs.toFixed(1)} ms`,
    '',
    ...(s.table?.ball ? tableLines(s.table) : []),
  ].join('\n');
}

function tableLines(t: TableState): string[] {
  const { shots } = t;
  return [
    tr('TISCH', 'TABLE'),
    `  ${tr('Bälle:         ', 'Balls:         ')} ${t.ball}, ${tr('längster', 'longest')} ${Math.round(t.bestSeconds)} s`,
    `  ${tr('Linke Rampe:   ', 'Left ramp:     ')} ${shots.rampL.made} ${tr('geschafft', 'made')}, ${shots.rampL.missed} ${tr('zurückgerollt', 'rolled back')}`,
    `  ${tr('Rechte Rampe:  ', 'Right ramp:    ')} ${shots.rampR.made} ${tr('geschafft', 'made')}, ${shots.rampR.missed} ${tr('zurückgerollt', 'rolled back')}`,
    `  ${tr('Außenbahnen:    links', 'Orbits:         left')} ${shots.orbitL}, ${tr('rechts', 'right')} ${shots.orbitR}`,
    `  Virus, CD, TURBO: ${shots.virus}, ${shots.cd}, ${shots.turbo}`,
    `  ${tr('Ball hing fest:', 'Ball got stuck:')} ${t.searches}`,
    ...SLIDERS.map((s) => `  ${`${s.label}:`.padEnd(16)}${formatValue(t.tuning[s.key])}`),
    '',
  ];
}
