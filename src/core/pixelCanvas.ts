export const VIEW_W = 640;
export const VIEW_H = 360;

/** 4x4 Bayer ordered dithering matrix for authentic pixel-art light halos. */
const BAYER4 = [
  0, 8, 2, 10,
  12, 4, 14, 6,
  3, 11, 1, 9,
  15, 7, 13, 5
];

export type RGB = [number, number, number];

export function lerpRGB(a: RGB, b: RGB, t: number): RGB {
  const k = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k)
  ];
}

export function rgb(c: RGB, alpha = 1): string {
  return alpha >= 1
    ? `rgb(${c[0]},${c[1]},${c[2]})`
    : `rgba(${c[0]},${c[1]},${c[2]},${alpha.toFixed(3)})`;
}

export function px(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

export function drawDitherGlow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: string,
  intensity: number,
  alpha = 0.28
): void {
  if (intensity <= 0.02 || alpha <= 0.01) return;
  const step = 2;
  const r2 = radius * radius;
  const ix = Math.round(cx);
  const iy = Math.round(cy);
  const cw = ctx.canvas.width;
  const ch = ctx.canvas.height;
  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha;
  for (let dy = -radius; dy <= radius; dy += step) {
    const py = iy + dy;
    if (py < 0 || py >= ch) continue;
    for (let dx = -radius; dx <= radius; dx += step) {
      const d2 = dx * dx + dy * dy;
      if (d2 > r2) continue;
      const pxX = ix + dx;
      if (pxX < 0 || pxX >= cw) continue;
      const falloff = 1 - Math.sqrt(d2) / radius;
      const thr = BAYER4[((py >> 1) & 3) * 4 + ((pxX >> 1) & 3)] / 16;
      if (falloff * falloff * intensity > thr * 0.92 + 0.05) {
        ctx.fillRect(pxX, py, step, step);
      }
    }
  }
  ctx.restore();
}
