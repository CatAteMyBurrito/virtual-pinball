import type { Rotation } from './cabinet';

/** Up to this difference a picture may be stretched. Beyond it the ball would look like an egg. */
const MAX_STRETCH = 1.35;

/** Horizontal and vertical scale that fit a stage into an area, with borders or stretched to the edges. */
export function stageScale(width: number, height: number, areaWidth: number, areaHeight: number, stretch: boolean): [number, number] {
  const x = areaWidth / width;
  const y = areaHeight / height;
  if (stretch && Math.max(x, y) / Math.min(x, y) <= MAX_STRETCH) return [x, y];
  return [Math.min(x, y), Math.min(x, y)];
}

/** Scales a fixed-size stage into the window, optionally rotated for an unrotated portrait screen. */
export function fitStage(
  el: HTMLElement, width: number, height: number, rotation: () => Rotation,
  scaled?: (scale: number) => void, stretch: () => boolean = () => false,
) {
  const apply = () => {
    const r = rotation();
    const [w, h] = r === 0 ? [innerWidth, innerHeight] : [innerHeight, innerWidth];
    const [x, y] = stageScale(width, height, w, h, stretch());
    el.style.cssText =
      `position:absolute;left:50%;top:50%;width:${width}px;height:${height}px;` +
      `transform:translate(-50%,-50%) rotate(${r}deg) scale(${x},${y})`;
    scaled?.(Math.max(x, y));
  };
  addEventListener('resize', apply);
  apply();
  return apply;
}

export function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}
