// Which sound belongs to what happens on the table. No audio here, so it can be tested.
import type { SimEvent } from '../engine/sim';
import type { Mode } from '../tables/bootsektor/rules';

export type Effect = 'flipper' | 'bumper' | 'sling' | 'plunger' | 'drain' | 'floppy' | 'modem' | 'cd' | 'crash' | 'upgrade' | 'win' | 'gameover' | 'tilt' | 'target';
export type Blip = 'lane' | 'magnet' | 'tick' | 'move' | 'ok' | 'back';
export type Track = 'menu' | 'stage0' | 'stage1' | 'stage2' | 'frenzy';

export function eventCue(e: SimEvent): Effect | Blip | null {
  if (e.type === 'launch') return 'plunger';
  if (e.type === 'drain') return 'drain';
  if (e.type === 'tilt') return 'tilt';
  if (e.type === 'magnet') return 'magnet';
  // Both orbits, only on the way up.
  if ((e.id === 'orbitL' || e.id === 'orbitR') && e.dir === 1) return 'modem';
  if (e.id === 'rampLExit') return 'floppy';
  if (e.type === 'hole') return 'target';
  if (e.type !== 'hit') return null;
  if (e.id === 'slingL' || e.id === 'slingR') return 'sling';
  if (e.id === 'cpu' || e.id === 'ram1' || e.id === 'ram2') return 'bumper';
  if (e.id === 'virus' || e.id.startsWith('turbo')) return 'target';
  if (e.id !== 'lane' && e.id.startsWith('lane')) return 'lane';
  return null;
}

/** A sound for what the rules announce. */
export function messageCue(text: string): Effect | Blip | null {
  if (/^(ABSTURZ|ENDKAMPF)$/.test(text)) return 'crash';
  if (/^(GEWONNEN|VIRUS BESIEGT|JACKPOT|SKILLSHOT)$/.test(text)) return 'win';
  if (/FARBEN$| MB RAM$|^TURBO|^BONUS \d+X$/.test(text)) return 'upgrade';
  if (/^(RAUMFLUG|RENNEN)$/.test(text)) return 'cd';
  if (/BEREIT$/.test(text)) return 'floppy';
  if (/^(TREFFER|GANG|VIRUS \d|NOCH)/.test(text)) return 'tick';
  return null;
}

export function tableTrack(stage: 0 | 1 | 2, mode: Mode | null): Track {
  if (mode?.id === 'absturz' || mode?.id === 'boss') return 'frenzy';
  return `stage${stage}`;
}
