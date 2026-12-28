import type { Rotation } from './cabinet';

/** Scales a fixed-size stage into the window, optionally rotated for an unrotated portrait screen. */
export function fitStage(el: HTMLElement, width: number, height: number, rotation: () => Rotation, scaled?: (scale: number) => void) {
  const apply = () => {
    const r = rotation();
    const [w, h] = r === 0 ? [width, height] : [height, width];
    const s = Math.min(innerWidth / w, innerHeight / h);
    el.style.cssText =
      `position:absolute;left:50%;top:50%;width:${width}px;height:${height}px;` +
      `transform:translate(-50%,-50%) rotate(${r}deg) scale(${s})`;
    scaled?.(s);
  };
  addEventListener('resize', apply);
  apply();
  return apply;
}

export function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}
