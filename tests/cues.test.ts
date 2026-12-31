import { expect, it } from 'vitest';
import { setLanguage } from '../src/engine/i18n';
import { eventCue, tableTrack } from '../src/playfield/cues';
import type { SimEvent } from '../src/engine/sim';
import { Rules } from '../src/tables/bootsektor/rules';

const e = (type: SimEvent['type'], id = '', dir: 1 | -1 = 1): SimEvent => ({ type, id, x: 0, y: 0, dir });

it('gives the parts of the table their sounds', () => {
  expect([e('hit', 'cpu'), e('hit', 'slingL'), e('hit', 'laneB'), e('hit', 'lane'), e('cross', 'orbitL'), e('cross', 'orbitL', -1), e('launch'), e('drain')].map(eventCue))
    .toEqual(['bumper', 'sling', 'lane', null, 'modem', null, 'plunger', 'drain']);
});

it('has a sound for what the rules announce, in both languages', () => {
  for (const [language, text] of [['de', 'SKILLSHOT'], ['de', 'VIRUS 1/5'], ['en', 'VIRUS 1/5']] as const) {
    setLanguage(language);
    const rules = new Rules(1);
    rules.startBall(0);
    if (text === 'SKILLSHOT') rules.event(e('cross', `lane${'BIT'[rules.skill!]}`), 1);
    else rules.event(e('hit', 'virus'), 1);
    expect([rules.message, rules.cue]).toEqual([text, text === 'SKILLSHOT' ? 'win' : 'tick']);
  }
  expect(new Rules(1).goal()).toContain('Left ramp: 3 more floppies');
  setLanguage('de');
});

it('counts repeated messages and picks the music of the colour stage or the multiball', () => {
  const rules = new Rules(1);
  rules.startBall(0);
  for (const time of [1, 2]) rules.event(e('hit', 'virus'), time);
  expect(rules.said).toBeGreaterThanOrEqual(2);
  expect([tableTrack(0, null), tableTrack(2, { id: 'rennen', left: 1, gear: 0 }), tableTrack(1, { id: 'boss' })]).toEqual(['stage0', 'stage2', 'frenzy']);
});
