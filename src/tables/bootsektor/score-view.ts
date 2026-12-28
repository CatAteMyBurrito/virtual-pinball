// Score window during a game: points, the one thing to do now, the computer and all players.
import './score.css';
import type { ScoreEntry } from '../../engine/cabinet';
import { esc } from '../../engine/stage';
import { PAUSE_ITEMS, RESULT_ITEMS } from '../../playfield/pause';
import type { TableState } from '../../playfield/table-screen';
import { ranked, turn } from '../../playfield/turn';
import { BOSS_HEALTH, COLOURS, FLOPPIES, GAMES, MODEM, RAM, TURBO, VIRUS_HITS, type Progress } from './rules';

const points = (n: number) => n.toLocaleString('de-DE');
const steps = (n: number, of: number) => `<i class="b-steps">${Array.from({ length: of }, (_, i) => `<i class="${i < n ? 'full' : ''}"></i>`).join('')}</i>`;
const list = (items: readonly string[], selected: number) =>
  `<ul class="b-choice">${items.map((t, i) => `<li class="${i === selected ? 'on' : ''}">${t}</li>`).join('')}</ul>`;

/** What the player reads first: faults, then the state of the ball, then the goal of the rules. */
function line(t: TableState, padMissing: boolean): string {
  if (padMissing) return 'Tasten nicht gefunden. Steck das USB-Kabel wieder ein.';
  if (t.notice) return t.notice;
  if (t.tilted) return 'Tilt: zu viel gerüttelt. Der Ball ist verloren.';
  if (t.over) return 'Spiel vorbei';
  if (t.saved) return 'Ball gerettet, gleich geht es weiter';
  if (t.inLane) return 'Grün halten und loslassen: Abschuss';
  return t.play!.goal;
}

function mode(t: TableState, p: Progress): string {
  const m = t.play!.mode;
  const turbo = t.play!.turboLeft ? `<b>TURBO: alles doppelt, noch ${t.play!.turboLeft} s</b>` : '';
  if (m?.id === 'raumflug') return `<b>Raumflug, noch ${m.left} s</b>${steps(m.hits, TURBO.length)}${turbo}`;
  if (m?.id === 'rennen') return `<b>Rennen, noch ${m.left} s</b>${steps(m.gear, 6)}${turbo}`;
  if (m?.id === 'absturz') return `<b>Absturz: drei Kugeln!</b>${turbo}`;
  if (m?.id === 'boss') return `<b>Endkampf: Virus</b>${steps(p.boss, BOSS_HEALTH)}${turbo}`;
  return turbo;
}

export function gameHtml(t: TableState, scores: readonly ScoreEntry[], padMissing: boolean): string {
  if (t.result !== null) return resultHtml(t, scores, padMissing);
  const play = t.play!;
  const now = turn(t);
  const p = play.players[play.index];
  const row = (name: string, value: string) => `<li><span>${name}</span><span>${value}</span></li>`;
  const best = scores[0];
  return `<div class="b-game"><header><h1>${esc(now.player)}, Ball ${now.ball} von ${t.game!.balls}</h1>
      <span>${best ? `Rekord ${points(best.score)} ${esc(best.name)}` : ''}</span></header>
    <p class="b-score${p.score >= 1e9 ? ' long' : ''}">${points(p.score)}</p>
    <section class="win b-goal"><h2>${play.message || 'Jetzt'}</h2><div><p>${esc(line(t, padMissing))}</p><div>${mode(t, p)}</div></div></section>
    <div class="b-cols"><section class="win"><h2>Computer</h2><ul>
      ${row('Modem', MODEM[p.modem])}${row('Speicher', `${RAM[p.ram]} MB`)}${row('Grafik', `${COLOURS[p.graphics]} Farben`)}
      ${row('Spiele', `${p.played} von ${GAMES.length}`)}</ul></section>
    <section class="win"><h2>Fortschritt</h2><ul>
      ${row('Disketten', steps(p.floppies, FLOPPIES))}${row('Virus', steps(p.virus, VIRUS_HITS))}${row('TURBO', steps(p.turbo.filter(Boolean).length, TURBO.length))}
      ${row('Bonus', `${points(p.bonus)} × ${p.bonusX}`)}</ul></section>
    <section class="win"><h2>Spieler</h2><ul>
      ${t.game!.players.map((x, i) => `<li class="${i === play.index ? 'on' : ''}"><span>${esc(x.name)}</span><span>${points(play.players[i].score)}</span></li>`).join('')}</ul></section></div>
    ${t.pause === null ? '' : `<div class="b-over"><section class="win"><h2>Pause</h2><div>${list(PAUSE_ITEMS, t.pause)}<p>Flipper wählen, Grün bestätigt. COIN: weiter.</p></div></section></div>`}</div>`;
}

function resultHtml(t: TableState, scores: readonly ScoreEntry[], padMissing: boolean): string {
  const results = ranked(t);
  const fresh = (e: ScoreEntry) => results.some((r) => r.id === e.player && r.score === e.score);
  return `<div class="b-game"><header><h1>${padMissing ? line(t, true) : 'Spiel vorbei'}</h1></header>
    <div class="b-cols tall"><section class="win"><h2>Dieses Spiel</h2><ul>
      ${results.map((r) => `<li><span>${r.rank}. ${esc(r.name)}</span><span>${points(r.score)}</span></li>`).join('')}</ul></section>
    <section class="win"><h2>Ewige Bestenliste</h2><ul>
      ${scores.map((e, i) => `<li class="${fresh(e) ? 'on' : ''}"><span>${i + 1}. ${esc(e.name)}</span><span>${points(e.score)}</span></li>`).join('')}</ul></section></div>
    ${list(RESULT_ITEMS, t.result!)}<p>Flipper wählen, Grün bestätigt.</p></div>`;
}
