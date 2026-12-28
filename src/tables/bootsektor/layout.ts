// Bootsektor layout. Coordinates follow the approved drawing: 540 x 960, origin top left.
// The playfield is mirrored at x = 252.5; the launch lane sits to the right of it.
import { layerBit, seg, type Collider, type Gate, type Sensor, type Shape, type Vec } from '../../engine/physics';
import type { Layout, RampSpec } from '../../engine/sim';

export const FLOOR = 0;
export const RAMP_L = 1;
export const RAMP_R = 2;
/** Launch lane: passes over the right orbit, so it needs a layer of its own. */
export const LANE = 3;

const WALL = 3.5;
const mx = (x: number) => 505 - x;
const flip = (v: Vec): Vec => ({ x: mx(v.x), y: v.y });

const colliders: Collider[] = [];
const gates: Gate[] = [];
const sensors: Sensor[] = [];

type Options = Omit<Collider, 'shape' | 'layers' | 'material'> & { layers?: number; material?: Collider['material'] };
const add = (shape: Shape, o: Options = {}) =>
  colliders.push({ layers: layerBit(FLOOR), material: 'wall', ...o, shape });
const line = (points: [number, number][], r = WALL, o: Options = {}) => {
  for (let i = 1; i < points.length; i++) add(seg(...points[i - 1], ...points[i], r), o);
};
const both = (points: [number, number][], r = WALL, o: Options = {}) => {
  line(points, r, o);
  line(points.map(([x, y]) => [mx(x), y]), r, o);
};
const arc = (x: number, y: number, radius: number, from: number, to: number, o: Options = {}) =>
  add({ kind: 'arc', c: { x, y }, radius, a0: (from * Math.PI) / 180, a1: (to * Math.PI) / 180, r: WALL }, o);

// ---- outer walls and orbits ----
line([[10, 975], [10, 150]]);
arc(146, 150, 136, 180, 270);
line([[146, 14], [394, 14]]);
arc(394, 115, 101, 270, 360);
line([[495, 115], [495, 975]]);
// Inner orbit walls end at the top lanes.
both([[56, 440], [56, 194]]);
arc(176, 194, 120, 180, 270);
arc(329, 194, 120, 270, 360);

// ---- launch lane ----
const lane = { layers: layerBit(LANE) };
line([[495, 975], [495, 150]], WALL, lane);
line([[530, 975], [530, 150]], WALL, lane);
arc(394, 150, 136, 270, 360, lane);
arc(394, 150, 101, 270, 360, lane);
line([[495, 903], [530, 903]], WALL, lane);
gates.push({ a: { x: 390, y: 5 }, b: { x: 390, y: 60 }, n: { x: -1, y: 0 }, from: LANE, to: FLOOR, id: 'lane' });

// ---- top lanes B I T ----
for (const x of [176, 227, 278, 329]) line([[x, 68], [x, 106]], 3, { material: 'rubber' });
['B', 'I', 'T'].forEach((id, i) => sensors.push({ id: `lane${id}`, layer: FLOOR, a: { x: 179 + i * 51, y: 92 }, b: { x: 224 + i * 51, y: 92 } }));

// ---- bumpers ----
for (const [id, x, y] of [['cpu', 252, 246], ['ram1', 203, 306], ['ram2', 302, 306]] as const) {
  add(seg(x, y, x, y, 32), { id, material: 'rubber', kick: 'bumperKick' });
}

// ---- virus: box with a sloped roof, so no ball can rest on it ----
line([[192, 448], [192, 387], [240, 366], [289, 387], [289, 448]], 3);
line([[192, 450], [289, 450]], 4, { id: 'virus', material: 'target' });

// ---- orbit exits push the ball away from the outlanes ----
line([[10, 500], [36, 632], [10, 660]]);
// The right one carries the TURBO targets.
[...'TURBO'].forEach((l, i) => {
  const at = (t: number): [number, number] => [493 - 24 * t, 488 + 144 * t];
  line([at(i / 5 + 0.01), at((i + 1) / 5 - 0.01)], 4, { id: `turbo${l}`, material: 'target' });
});
line([[469, 632], [495, 660]]);

// ---- slingshots, inlanes, outlanes ----
both([[86, 665], [86, 741], [150, 778]], 4, { material: 'rubber' });
add(seg(88, 668, 148, 774, 4), { id: 'slingL', material: 'rubber', kick: 'slingKick' });
add(seg(mx(88), 668, mx(148), 774, 4), { id: 'slingR', material: 'rubber', kick: 'slingKick' });
// The end of the guide is flush with the top of the flipper.
both([[42, 690], [42, 755], [165, 826]]);
both([[165, 826], [165, 842]], WALL);

sensors.push(
  { id: 'outL', layer: FLOOR, a: { x: 10, y: 705 }, b: { x: 42, y: 705 } },
  { id: 'outR', layer: FLOOR, a: { x: 463, y: 705 }, b: { x: 495, y: 705 } },
  { id: 'orbitL', layer: FLOOR, a: { x: 10, y: 350 }, b: { x: 56, y: 350 } },
  { id: 'orbitR', layer: FLOOR, a: { x: 449, y: 350 }, b: { x: 495, y: 350 } },
);

// ---- ramps ----
function smooth(points: Vec[], perPart = 12): Vec[] {
  const out: Vec[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    for (let k = 0; k < perPart; k++) {
      const t = k / perPart;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      out.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) });
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * Math.max(0, Math.min(1, t));

/** The entrance points at the opposite flipper. Left ramp up, across the table and down to the right inlane. */
const CENTRE: Vec[] = [
  [138, 490], [113, 425], [106, 350], [120, 262], [165, 200], [240, 175], [335, 170], [405, 200], [431, 320], [440, 520], [443, 690],
].map(([x, y]) => ({ x, y }));

function ramp(id: string, layer: number, mirrored: boolean, top: number): RampSpec {
  const centre = smooth(mirrored ? CENTRE.map(flip) : CENTRE);
  const s: number[] = [0];
  for (let i = 1; i < centre.length; i++) s.push(s[i - 1] + Math.hypot(centre[i].x - centre[i - 1].x, centre[i].y - centre[i - 1].y));
  const total = s[s.length - 1];
  const wide = 470;
  const path = centre.map((p, i) => ({
    ...p,
    half: s[i] < 40 ? mix(31, 25, s[i] / 40) : mix(25, 15, (s[i] - wide) / 60),
    h: s[i] < wide ? mix(0, top, s[i] / 330) : mix(top, 14, (s[i] - wide) / (total - wide)),
  }));
  const r = 2;
  const side = (sign: number) => path.map((p, i): [number, number] => {
    const a = path[Math.max(0, i - 1)];
    const b = path[Math.min(path.length - 1, i + 1)];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const off = (sign * (p.half + r)) / len;
    return [p.x - (b.y - a.y) * off, p.y + (b.x - a.x) * off];
  });
  const left = side(-1);
  const right = side(1);
  line(left, r, { layers: layerBit(layer) });
  line(right, r, { layers: layerBit(layer) });

  // Near its entrance the ramp is too low for a ball to pass underneath.
  // The roof starts at the orbit wall and slopes towards the middle, so nothing rests on it
  // and no ball gets into the narrow gap beside the ramp.
  const upto = (d: number) => s.findIndex((v) => v >= d);
  const [outer, inner] = mirrored ? [right, left] : [left, right];
  const high = upto(118);
  const low = upto(80);
  line(outer.slice(0, high + 1), r);
  line(inner.slice(0, low + 1), r);
  line([[mirrored ? mx(56) : 56, 345], inner[low]], r);

  const dir = (i: number, j: number): Vec => {
    const len = Math.hypot(centre[j].x - centre[i].x, centre[j].y - centre[i].y);
    return { x: (centre[j].x - centre[i].x) / len, y: (centre[j].y - centre[i].y) / len };
  };
  const pt = ([x, y]: [number, number]): Vec => ({ x, y });
  const inn = dir(1, 2);
  const end = centre.length - 1;
  gates.push(
    { a: pt(left[1]), b: pt(right[1]), n: inn, from: FLOOR, to: layer },
    { a: pt(left[1]), b: pt(right[1]), n: { x: -inn.x, y: -inn.y }, from: layer, to: FLOOR, id: `${id}Fail` },
    { a: pt(left[end]), b: pt(right[end]), n: dir(end - 1, end), from: layer, to: FLOOR, id: `${id}Exit` },
  );
  const peak = upto(400);
  sensors.push({ id: `${id}Made`, layer, a: pt(left[peak]), b: pt(right[peak]) });
  return { id, layer, path };
}

export const layout: Layout = {
  colliders, gates, sensors,
  ramps: [ramp('rampL', RAMP_L, false, 95), ramp('rampR', RAMP_R, true, 55)],
  flippers: [
    { side: 'L', pivot: { x: 170, y: 842 }, length: 67, r0: 12.5, r1: 8, rest: 0.532, up: -0.45 },
    { side: 'R', pivot: { x: mx(170), y: 842 }, length: 67, r0: 12.5, r1: 8, rest: Math.PI - 0.532, up: Math.PI + 0.45 },
  ],
  magnets: [
    { side: 'L', at: { x: 26, y: 742 }, x0: 10, x1: 42, y0: 695, y1: 870 },
    { side: 'R', at: { x: mx(26), y: 742 }, x0: 463, x1: 495, y0: 695, y1: 870 },
  ],
  holes: [{ id: 'cd', at: { x: 322, y: 455 }, radius: 13, maxSpeed: 2200, seconds: 1, eject: { x: -40, y: 300 } }],
  plunger: { x: 512.5, y: 903 - WALL, layer: LANE },
  drainY: 990,
};
