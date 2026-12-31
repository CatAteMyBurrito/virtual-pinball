import '../engine/fonts';
import '../style.css';
import { createBus } from '../engine/bus';
import { FpsMeter } from '../engine/fps';
import { ACTIONS } from '../engine/input';
import { esc, fitStage } from '../engine/stage';
import { displayText, fpsText } from '../check/report';
import type { CheckState } from '../check/state';
import { menuHtml } from '../menu/view';
import { pauseItems } from '../playfield/pause';
import { setLanguage, tr } from '../engine/i18n';
import { gameHtml } from '../tables/bootsektor/score-view';
import { formatValue, RESET_ROW, SLIDERS } from '../engine/tuning';

const stage = document.getElementById('stage')!;
fitStage(stage, 1280, 800, () => 0);
stage.innerHTML = '<div id="sc"><h1>Virtual Pinball</h1><p>…</p></div>';
const root = document.getElementById('sc')!;
let shown = '';

const bus = createBus<CheckState>();
bus.onMessage((m) => {
  if (m.type !== 'state') return;
  const s = m.state;
  setLanguage(s.info.settings.language);
  let html: string;
  try {
    html = s.screen === 'menu' ? menuHtml(s.menu, { ...s.info, tuning: s.table!.tuning }, s.padMissing)
      : s.screen === 'setup' ? setup(s) : s.screen === 'table' ? table(s) : check(s);
  } catch (e) {
    // Never keep an old picture without a word. The program writes errors to its log.
    console.error(`score window: ${(e as Error).stack}`);
    html = `<h1>${tr('Anzeige gestört', 'Display fault')}</h1><p>${tr('Das Spiel läuft weiter. Der Fehler steht im Protokoll.', 'The game goes on. The log has the error.')}</p>`;
  }
  if (html === shown) return;
  shown = html;
  root.className = document.body.className = s.screen === 'menu' ? 'menu' : '';
  root.innerHTML = html;
});
bus.send({ type: 'hello' });

function setup(s: CheckState): string {
  const a = ACTIONS[Math.min(s.setup.index, ACTIONS.length - 1)];
  return `<h1>${tr('Tasten einrichten', 'Set up buttons')}</h1>
    <section class="win" style="flex:1"><h2>${tr('Taste', 'Button')} ${s.setup.index + 1} ${tr('von', 'of')} ${ACTIONS.length}</h2><div>
    <p class="d" style="font-size:130px">${a.label}</p><p style="font-size:36px">${a.where}</p></div></section>
    <p>${tr('Hier ist die Punkteanzeige. Die Anleitung steht auf dem Spielfeld.', 'This is the score screen. The instructions are on the playfield.')}</p>`;
}

function check(s: CheckState): string {
  const i = s.info;
  const missing = ACTIONS.filter((a) => i.settings.bindings[a.id] && !s.seen.includes(a.id));
  const status = s.padMissing
    ? tr('Tasten nicht gefunden. Steck das USB-Kabel wieder ein.', 'Buttons not found. Plug the USB cable back in.')
    : missing.length ? `${tr('Drück noch', 'Still to press')}: ${missing.map((a) => a.label).join(', ')}` : tr('Alle belegten Tasten funktionieren.', 'All assigned buttons work.');
  return `<h1>${tr('Punkteanzeige', 'Score screen')}</h1>
    <section class="win ${s.padMissing ? 'red' : ''}"><h2>${tr('Tasten', 'Buttons')}</h2><div><p class="d" style="font-size:54px">${status}</p></div></section>
    <section class="win" style="flex:1"><h2>${tr('Rechner', 'Computer')}</h2><div><dl>
    <dt>${tr('Dieser Bildschirm', 'This screen')}</dt><dd>${displayText(i.displays.score)}</dd>
    <dt>${tr('Bildrate hier', 'Frame rate here')}</dt><dd>${fpsText(s.fps.score)}</dd>
    <dt>${tr('Spielfeld', 'Playfield')}</dt><dd>${displayText(i.displays.playfield)}</dd>
    <dt>${tr('Grafik', 'Graphics')}</dt><dd>${esc(s.gpu)}</dd>
    <dt>${tr('Prozessor', 'Processor')}</dt><dd>${esc(i.system.cpu)}</dd>
    <dt>${tr('Prüfbericht', 'Report')}</dt><dd>${esc(s.reportSaved || tr('wird gespeichert', 'saving'))}</dd></dl></div></section>`;
}

function table(s: CheckState): string {
  const t = s.table!;
  if (t.game) return gameHtml(t, s.info.scores.bootsektor ?? [], s.padMissing);
  const { shots } = t;
  const row = (a: string, b: string | number, on = false) => `<li class="${on ? 'on' : ''}"><span>${a}</span><span>${b}</span></li>`;
  const magnet = (n: number) => (n ? tr('bereit', 'ready') : tr('verbraucht', 'used'));
  const hint = s.padMissing ? tr('Tasten nicht gefunden. Steck das USB-Kabel wieder ein.', 'Buttons not found. Plug the USB cable back in.')
    : t.notice || (t.tilted ? tr('Tilt: zu viel gerüttelt. Der Ball ist verloren.', 'Tilt: too much nudging. The ball is lost.')
      : t.inLane ? tr('Grün halten und loslassen: Abschuss', 'Hold and release green to launch')
        : `${tr('Ballzeit', 'Ball time')} ${Math.floor(t.seconds)} s, ${tr('längste', 'longest')} ${Math.floor(t.bestSeconds)} s`);
  return `<h1>${tr('Testtisch', 'Test table')}, Ball ${t.ball}</h1><p class="d" style="font-size:44px">${hint}</p>
    <div class="cols"><section class="win"><h2>${tr('Treffer', 'Hits')}</h2><div><ul class="rows">
    ${row(tr('Linke Rampe', 'Left ramp'), `${shots.rampL.made} ${tr('von', 'of')} ${shots.rampL.made + shots.rampL.missed}`)}
    ${row(tr('Rechte Rampe', 'Right ramp'), `${shots.rampR.made} ${tr('von', 'of')} ${shots.rampR.made + shots.rampR.missed}`)}
    ${row(tr('Außenbahn links / rechts', 'Orbit left / right'), `${shots.orbitL} / ${shots.orbitR}`)}
    ${row('Virus / CD / TURBO', `${shots.virus} / ${shots.cd} / ${shots.turbo}`)}
    ${row(tr('Magnet links', 'Left magnet'), magnet(t.charges.L))}${row(tr('Magnet rechts', 'Right magnet'), magnet(t.charges.R))}</ul></div></section>
    <section class="win ${t.selected === null ? '' : 'red'}"><h2>${tr('Einstellungen', 'Settings')}</h2><div><ul class="rows">
    ${SLIDERS.map((x, i) => row(x.label, formatValue(t.tuning[x.key]), t.selected === i)).join('')}
    ${row(tr('Standardwerte', 'Defaults'), t.selected === RESET_ROW ? tr('Gelb rechts', 'Right yellow') : '', t.selected === RESET_ROW)}</ul></div></section></div>
    <p>${t.pause !== null ? `Pause: ${pauseItems().map((x, i) => (i === t.pause ? `► ${x} ◄` : x)).join('   ')}. ${tr('Flipper wählen, Grün bestätigt.', 'Flippers choose, green confirms.')}`
    : t.selected === null ? tr('COIN: Regler öffnen. Männchen: Pause und Menü.', 'COIN: open sliders. Player button: pause and menu.')
      : tr('Männchen: nächster Wert. Gelb links und rechts: ändern. COIN: schließen.', 'Player button: next value. Yellow left and right: change. COIN: close.')}</p>`;
}

const meter = new FpsMeter();
const loop = (t: number) => { meter.frame(t); requestAnimationFrame(loop); };
requestAnimationFrame(loop);
setInterval(() => {
  const fps = meter.stats();
  if (fps) bus.send({ type: 'stats', fps });
}, 1000);
