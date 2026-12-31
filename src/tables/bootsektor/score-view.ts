// Score window during a game: points, the one thing to do now, the computer and all players.
import './score.css';
import type { ScoreEntry } from '../../engine/cabinet';
import { esc } from '../../engine/stage';
import { pauseItems, resultItems } from '../../playfield/pause';
import { num, tr } from '../../engine/i18n';
import type { TableState } from '../../playfield/table-screen';
import { ranked, turn } from '../../playfield/turn';
import { BOSS_HEALTH, COLOURS, FLOPPIES, GAME_COUNT, MODEM, RAM, TURBO, VIRUS_HITS, type Progress } from './rules';

const points = (n: number) => num(n);
const steps = (n: number, of: number) => `<i class="b-steps">${Array.from({ length: of }, (_, i) => `<i class="${i < n ? 'full' : ''}"></i>`).join('')}</i>`;
const list = (items: readonly string[], selected: number) =>
  `<ul class="b-choice">${items.map((t, i) => `<li class="${i === selected ? 'on' : ''}">${t}</li>`).join('')}</ul>`;

/** What the player reads first: faults, then the state of the ball, then the goal of the rules. */
function line(t: TableState, padMissing: boolean): string {
  if (padMissing) return tr('Tasten nicht gefunden. Steck das USB-Kabel wieder ein.', 'Buttons not found. Plug the USB cable back in.');
  if (t.notice) return t.notice;
  if (t.tilted) return tr('Tilt: zu viel gerüttelt. Der Ball ist verloren.', 'Tilt: too much nudging. The ball is lost.');
  if (t.over) return tr('Spiel vorbei', 'Game over');
  if (t.saved) return tr('Ball gerettet, gleich geht es weiter', 'Ball saved, play goes on in a moment');
  if (t.inLane) return tr('Grün halten und loslassen: Abschuss', 'Hold and release green to launch');
  return t.play!.goal;
}

function mode(t: TableState, p: Progress): string {
  const m = t.play!.mode;
  const turbo = t.play!.turboLeft ? `<b>${tr('TURBO: alles doppelt, noch', 'TURBO: everything doubled,')} ${t.play!.turboLeft} s${tr('', ' left')}</b>` : '';
  if (m?.id === 'raumflug') return `<b>${tr(`Raumflug, noch ${m.left} s`, `Space flight, ${m.left} s left`)}</b>${steps(m.hits, TURBO.length)}${turbo}`;
  if (m?.id === 'rennen') return `<b>${tr(`Rennen, noch ${m.left} s`, `Race, ${m.left} s left`)}</b>${steps(m.gear, 6)}${turbo}`;
  if (m?.id === 'absturz') return `<b>${tr('Absturz: drei Kugeln!', 'Crash: three balls!')}</b>${turbo}`;
  if (m?.id === 'boss') return `<b>${tr('Endkampf: Virus', 'Final fight: virus')}</b>${steps(p.boss, BOSS_HEALTH)}${turbo}`;
  return turbo;
}

export function gameHtml(t: TableState, scores: readonly ScoreEntry[], padMissing: boolean): string {
  if (t.result !== null) return resultHtml(t, scores, padMissing);
  const play = t.play!;
  const now = turn(t);
  const p = play.players[play.index];
  const row = (name: string, value: string) => `<li><span>${name}</span><span>${value}</span></li>`;
  const best = scores[0];
  return `<div class="b-game"><header><h1>${esc(now.player)}, Ball ${now.ball} ${tr('von', 'of')} ${t.game!.balls}</h1>
      <span>${best ? `${tr('Rekord', 'Record')} ${points(best.score)} ${esc(best.name)}` : ''}</span></header>
    <p class="b-score${p.score >= 1e9 ? ' long' : ''}">${points(p.score)}</p>
    <section class="win b-goal"><h2>${play.message || tr('Jetzt', 'Now')}</h2><div><p>${esc(line(t, padMissing))}</p><div>${mode(t, p)}</div></div></section>
    <div class="b-cols"><section class="win"><h2>Computer</h2><ul>
      ${row('Modem', MODEM[p.modem])}${row(tr('Speicher', 'Memory'), `${RAM[p.ram]} MB`)}${row(tr('Grafik', 'Graphics'), `${COLOURS[p.graphics]} ${tr('Farben', 'colours')}`)}
      ${row(tr('Spiele', 'Games'), `${p.played} ${tr('von', 'of')} ${GAME_COUNT}`)}</ul></section>
    <section class="win"><h2>${tr('Fortschritt', 'Progress')}</h2><ul>
      ${row(tr('Disketten', 'Floppies'), steps(p.floppies, FLOPPIES))}${row('Virus', steps(p.virus, VIRUS_HITS))}${row('TURBO', steps(p.turbo.filter(Boolean).length, TURBO.length))}
      ${row('Bonus', `${points(p.bonus)} × ${p.bonusX}`)}</ul></section>
    <section class="win"><h2>${tr('Spieler', 'Players')}</h2><ul>
      ${t.game!.players.map((x, i) => `<li class="${i === play.index ? 'on' : ''}"><span>${esc(x.name)}</span><span>${points(play.players[i].score)}</span></li>`).join('')}</ul></section></div>
    ${t.pause === null ? '' : `<div class="b-over"><section class="win"><h2>Pause</h2><div>${list(pauseItems(), t.pause)}<p>${tr('Flipper wählen, Grün bestätigt. COIN: weiter.', 'Flippers choose, green confirms. COIN: resume.')}</p></div></section></div>`}</div>`;
}

function resultHtml(t: TableState, scores: readonly ScoreEntry[], padMissing: boolean): string {
  const results = ranked(t);
  const fresh = (e: ScoreEntry) => results.some((r) => r.id === e.player && r.score === e.score);
  return `<div class="b-game"><header><h1>${padMissing ? line(t, true) : tr('Spiel vorbei', 'Game over')}</h1></header>
    <div class="b-cols tall"><section class="win"><h2>${tr('Dieses Spiel', 'This game')}</h2><ul>
      ${results.map((r) => `<li><span>${r.rank}. ${esc(r.name)}</span><span>${points(r.score)}</span></li>`).join('')}</ul></section>
    <section class="win"><h2>${tr('Ewige Bestenliste', 'All-time high scores')}</h2><ul>
      ${scores.map((e, i) => `<li class="${fresh(e) ? 'on' : ''}"><span>${i + 1}. ${esc(e.name)}</span><span>${points(e.score)}</span></li>`).join('')}</ul></section></div>
    ${list(resultItems(), t.result!)}<p>${tr('Flipper wählen, Grün bestätigt.', 'Flippers choose, green confirms.')}</p></div>`;
}
