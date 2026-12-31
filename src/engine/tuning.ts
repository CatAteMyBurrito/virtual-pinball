import { num, tr } from './i18n';
import defaults from '../tables/bootsektor/table.json';

export type Tuning = typeof defaults;
export type TuningKey = keyof Tuning;
export const DEFAULT_TUNING: Readonly<Tuning> = defaults;

/** Limits keep the simulation safe, whatever is typed into the file. */
export const LIMITS: Record<TuningKey, readonly [min: number, max: number]> = {
  gravity: [300, 2500], flipperSpeed: [15, 60], flipperAccel: [500, 8000],
  bounceWall: [0, 0.9], bounceRubber: [0, 0.95], bounceFlipper: [0, 0.8],
  friction: [0, 0.3], drag: [0, 1], bumperKick: [0, 2000], slingKick: [0, 2000],
  launchMin: [100, 2000], launchMax: [800, 4000], launchSeconds: [0.3, 3],
  nudge: [0, 600], nudgeLimit: [1, 10], magnetSeconds: [0.1, 3], magnetKick: [300, 2000],
};

/** The values that can be changed while playing. The rest is in the file only. */
export const SLIDERS: readonly { key: TuningKey; label: string; step: number }[] = [
  { key: 'gravity', get label() { return tr('Schwerkraft', 'Gravity'); }, step: 50 },
  { key: 'flipperSpeed', get label() { return tr('Flipperkraft', 'Flipper power'); }, step: 1 },
  { key: 'bounceFlipper', get label() { return tr('Abprall Flipper', 'Flipper bounce'); }, step: 0.05 },
  { key: 'bounceWall', get label() { return tr('Abprall Wände', 'Wall bounce'); }, step: 0.05 },
  { key: 'bounceRubber', get label() { return tr('Abprall Gummi', 'Rubber bounce'); }, step: 0.05 },
];

/** Missing or wrong values become the default, others are kept within their limits. */
export function cleanTuning(raw: unknown): Tuning {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out = { ...defaults };
  for (const key of Object.keys(defaults) as TuningKey[]) {
    const v = src[key];
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    const [min, max] = LIMITS[key];
    out[key] = Math.min(max, Math.max(min, v));
  }
  return out;
}

export function stepTuning(t: Tuning, key: TuningKey, direction: 1 | -1): Tuning {
  const step = SLIDERS.find((s) => s.key === key)!.step;
  return cleanTuning({ ...t, [key]: Math.round((t[key] + direction * step) * 1000) / 1000 });
}

/** Line after the sliders that restores the defaults. */
export const RESET_ROW = SLIDERS.length;

export const formatValue = (v: number) => num(v, { maximumFractionDigits: 2 });
