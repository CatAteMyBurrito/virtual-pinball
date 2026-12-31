// The approved Bootsektor look, painted in code at the positions of the physics layout, and the
// three colour stages of the game: 4 colours, 16 colours, 256 colours.
import { tr } from '../../engine/i18n';

export const W = 540;
export const H = 960;
/** 0 = 4 colours (green), 1 = 16 colours, 2 = 256 colours (the full look). */
export type Stage = 0 | 1 | 2;
export const STAGES = [0, 1, 2] as const;

const GREENS = [0x04160c, 0x10422a, 0x2f8f4a, 0xbdf5a0];
const EGA = [
  0x000000, 0x0000aa, 0x00aa00, 0x00aaaa, 0xaa0000, 0x005555, 0xaa5500, 0xaaaaaa,
  0x555555, 0x5555ff, 0x55ff55, 0x55ffff, 0xff5555, 0x000055, 0xffff55, 0xffffff,
];

/** The same colour as it looks in a stage. */
export function tint(color: number, stage: Stage): number {
  if (stage === 2) return color;
  const r = color >> 16;
  const g = (color >> 8) & 255;
  const b = color & 255;
  if (stage === 0) {
    const light = 0.3 * r + 0.59 * g + 0.11 * b;
    return GREENS[light < 45 ? 0 : light < 90 ? 1 : light < 165 ? 2 : 3];
  }
  let best = 0;
  let distance = Infinity;
  for (const c of EGA) {
    const d = 3 * (r - (c >> 16)) ** 2 + 4 * (g - ((c >> 8) & 255)) ** 2 + 2 * (b - (c & 255)) ** 2;
    if (d < distance) { distance = d; best = c; }
  }
  return best;
}

/** One picture per stage. The full one is painted once, the others are reduced from it. */
export function staged(width: number, height: number, scale: number, paint: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement[] {
  const full = document.createElement('canvas');
  full.width = width * scale;
  full.height = height * scale;
  const g = full.getContext('2d', { willReadFrequently: true })!;
  g.scale(scale, scale);
  paint(g);
  const source = g.getImageData(0, 0, full.width, full.height);
  return STAGES.map((stage) => {
    if (stage === 2) return full;
    const c = document.createElement('canvas');
    c.width = full.width;
    c.height = full.height;
    const out = new ImageData(new Uint8ClampedArray(source.data), source.width, source.height);
    const d = out.data;
    const known = new Map<number, number>();
    for (let i = 0; i < d.length; i += 4) {
      const color = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
      let to = known.get(color);
      if (to === undefined) known.set(color, (to = tint(color, stage)));
      d[i] = to >> 16;
      d[i + 1] = (to >> 8) & 255;
      d[i + 2] = to & 255;
    }
    c.getContext('2d')!.putImageData(out, 0, 0);
    return c;
  });
}

const PIXEL = 'VT323, monospace';

function text(g: CanvasRenderingContext2D, t: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'center') {
  g.font = `${size}px ${PIXEL}`;
  g.fillStyle = color;
  g.textAlign = align;
  g.fillText(t, x, y);
}

/** A grey window with a bevel and a title bar, as on a 1990s desktop. */
function win(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, title: string, bar = '#2439b5') {
  g.fillStyle = 'rgba(0,0,0,.35)';
  g.fillRect(x + 5, y + 7, w, h);
  g.fillStyle = '#c3c7c4';
  g.fillRect(x, y, w, h);
  g.fillStyle = '#ffffff';
  g.fillRect(x, y, w, 3);
  g.fillRect(x, y, 3, h);
  g.fillStyle = '#5d6360';
  g.fillRect(x, y + h - 3, w, 3);
  g.fillRect(x + w - 3, y, 3, h);
  g.fillStyle = bar;
  g.fillRect(x + 5, y + 5, w - 10, 20);
  text(g, title, x + 11, y + 21, 18, '#ffffff', 'left');
}

const TRACES: [color: string, x: number, points: number[]][] = [
  ['#3f7fd0', 70, [960, 700, 44, 670, 430]], ['#8a5fc4', 115, [960, 672, 141, 642, 470]], ['#c9873a', 160, [960, 644, 134, 614, 510]],
  ['#2fa39a', 205, [960, 616, 231, 586, 430]], ['#3f7fd0', 250, [960, 700, 224, 670, 470]], ['#8a5fc4', 295, [960, 672, 321, 642, 510]],
  ['#c9873a', 340, [960, 644, 314, 614, 430]], ['#2fa39a', 385, [960, 616, 411, 586, 470]], ['#3f7fd0', 430, [960, 700, 404, 670, 510]],
];

/** The printed playfield: board, circuit traces, glows, letters and the install window. */
export function paintFloor(g: CanvasRenderingContext2D, holes: readonly { at: { x: number; y: number } }[]) {
  const bg = g.createRadialGradient(W * 0.47, H * 0.42, 0, W * 0.47, H * 0.42, H * 0.75);
  bg.addColorStop(0, '#17686b');
  bg.addColorStop(0.55, '#0c3f4a');
  bg.addColorStop(1, '#0a1c33');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  g.lineWidth = 3;
  g.globalAlpha = 0.6;
  for (const [color, from, [y0, y1, x, y2, y3]] of TRACES) {
    g.strokeStyle = color;
    g.beginPath();
    g.moveTo(from, y0);
    g.lineTo(from, y1);
    g.lineTo(x, y2);
    g.lineTo(x, y3);
    g.stroke();
    g.beginPath();
    g.arc(x, y3 - 6, 6, 0, Math.PI * 2);
    g.stroke();
  }
  g.globalAlpha = 1;

  const glow = (x: number, y: number, radius: number) => {
    const s = g.createRadialGradient(x, y, 0, x, y, radius);
    s.addColorStop(0, 'rgba(255,181,46,.3)');
    s.addColorStop(1, 'rgba(255,181,46,0)');
    g.fillStyle = s;
    g.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  };
  for (const [x, y] of [[252, 246], [203, 306], [302, 306]]) glow(x, y, 70);

  // Launch lane.
  g.fillStyle = 'rgba(0,0,0,.35)';
  g.fillRect(495, 150, 35, H - 150);

  for (const [letter, x] of [['B', 201], ['I', 252], ['T', 303]] as const) text(g, letter, x, 99, 22, '#d7ece8');

  // Rubber triangles of the slingshots.
  g.fillStyle = '#2439b5';
  for (const m of [(x: number) => x, (x: number) => 505 - x]) {
    g.beginPath();
    g.moveTo(m(86), 665);
    g.lineTo(m(86), 741);
    g.lineTo(m(150), 778);
    g.closePath();
    g.fill();
  }

  win(g, 150, 550, 204, 158, 'INSTALL.EXE');
  text(g, tr('DISKETTEN', 'FLOPPIES'), 252, 593, 18, '#101312');
  g.fillStyle = '#ffffff';
  g.fillRect(166, 634, 172, 10);
  g.fillStyle = '#2439b5';
  g.fillRect(168, 636, 90, 6);
  text(g, tr('RAUMFLUG', 'SPACE'), 205, 696, 17, '#101312');
  text(g, tr('RENNEN', 'RACE'), 299, 696, 17, '#101312');

  for (const { at } of holes) {
    g.fillStyle = '#000000';
    g.beginPath();
    g.ellipse(at.x, at.y, 24, 21, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#ffb52e';
    g.lineWidth = 4;
    g.stroke();
    text(g, 'CD', at.x, at.y + 42, 20, '#d7ece8');
  }
}

/** A letter on a clear ground, for lamps that sit above a ramp. Painted on 32 x 32. */
export const paintLetter = (letter: string) => (g: CanvasRenderingContext2D) => text(g, letter, 16, 24, 24, '#ffffff');

/** Cap of a pop bumper, a chip with its name. Painted on 64 x 64. */
export function paintCap(name: string) {
  return (g: CanvasRenderingContext2D) => {
    g.fillStyle = '#c3c7c4';
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#1b1f22';
    g.beginPath();
    g.arc(32, 32, 26, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#0b3b3d';
    g.fillRect(14, 21, 36, 22);
    g.strokeStyle = '#ffb52e';
    g.lineWidth = 2;
    g.strokeRect(14, 21, 36, 22);
    text(g, name, 32, 38, 19, '#ffb52e');
  };
}

/** Roof of the virus box: a window with the bug. Painted on the table area from x 189, y 363. */
export function paintVirus(g: CanvasRenderingContext2D) {
  g.translate(-189, -363);
  win(g, 189, 363, 103, 90, 'VIRUS', '#b3202a');
  g.strokeStyle = '#111111';
  g.lineWidth = 4;
  g.lineCap = 'round';
  g.beginPath();
  for (const [x0, y0, x1, y1] of [[226, 408, 213, 401], [225, 421, 210, 421], [227, 433, 214, 440], [255, 408, 268, 401], [256, 421, 271, 421], [254, 433, 267, 440]]) {
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
  }
  g.stroke();
  g.fillStyle = '#b3202a';
  g.beginPath();
  g.ellipse(240, 420, 16, 21, 0, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(240, 411);
  g.lineTo(240, 441);
  g.stroke();
  g.fillStyle = '#ffffff';
  for (const x of [235, 246]) { g.beginPath(); g.arc(x, 406, 3, 0, Math.PI * 2); g.fill(); }
}
