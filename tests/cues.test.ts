import { expect, it } from 'vitest';
import { eventCue, messageCue, tableTrack } from '../src/playfield/cues';
import type { SimEvent } from '../src/engine/sim';
import { Rules } from '../src/tables/bootsektor/rules';

const e = (type: SimEvent['type'], id = '', dir: 1 | -1 = 1): SimEvent => ({ type, id, x: 0, y: 0, dir });

it('gives the parts of the table their sounds', () => {
  expect([e('hit', 'cpu'), e('hit', 'slingL'), e('hit', 'laneB'), e('hit', 'lane'), e('cross', 'orbitL'), e('cross', 'orbitL', -1), e('launch'), e('drain')].map(eventCue))
    .toEqual(['bumper', 'sling', 'lane', null, 'modem', null, 'plunger', 'drain']);
});

it('has a sound for what the rules announce', () => {
  expect(['ABSTURZ', 'JACKPOT', 'JACKPOT BEREIT', 'RAUMFLUG BEREIT', 'RAUMFLUG', '16 FARBEN', 'BONUS 2X', 'BONUS 30.000', ''].map(messageCue))
    .toEqual(['crash', 'win', 'floppy', 'floppy', 'cd', 'upgrade', 'upgrade', null, null]);
});

it('counts repeated messages and picks the music of the colour stage or the multiball', () => {
  const rules = new Rules(1);
  rules.startBall(0);
  for (const time of [1, 2]) rules.event(e('hit', 'virus'), time);
  expect(rules.said).toBeGreaterThanOrEqual(2);
  expect([tableTrack(0, null), tableTrack(2, { id: 'rennen', left: 1, gear: 0 }), tableTrack(1, { id: 'boss' })]).toEqual(['stage0', 'stage2', 'frenzy']);
});
