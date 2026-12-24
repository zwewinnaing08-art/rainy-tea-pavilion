import type { RGB } from '../core/pixelCanvas.ts';
import { lerpRGB, px, rgb } from '../core/pixelCanvas.ts';
import type { Palette } from './palettes.ts';

/** Deterministic spatial hash for organic pixel texture grain without frame flicker. */
export function hash2(x: number, y: number, seed = 1337): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function shade(c: RGB, delta: number): RGB {
  return [
    Math.max(0, Math.min(255, Math.round(c[0] + delta))),
    Math.max(0, Math.min(255, Math.round(c[1] + delta))),
    Math.max(0, Math.min(255, Math.round(c[2] + delta)))
  ];
}

/** Paint a finely textured pixel rectangle with noise speckle and beveled edge lighting. */
export function paintBevelStone(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  base: RGB,
  mortar: RGB,
  moss: RGB,
  seed: number,
  hasMoss: boolean,
  hasCrack: boolean,
  wetPuddle: boolean,
  isNight: boolean
): void {
  const hi = shade(base, isNight ? 12 : 16);
  const lo = shade(base, -14);
  // Base mortar bed
  px(ctx, x, y, w, h, rgb(mortar));
  // Stone inner slab (1px recessed mortar gap)
  px(ctx, x + 1, y + 1, w - 2, h - 2, rgb(base));
  // Top & left catch-light bevel
  px(ctx, x + 1, y + 1, w - 2, 1, rgb(hi));
  px(ctx, x + 1, y + 1, 1, h - 2, rgb(hi));
  // Bottom & right AO bevel
  px(ctx, x + 1, y + h - 2, w - 2, 1, rgb(lo));
  px(ctx, x + w - 2, y + 1, 1, h - 2, rgb(lo));

  // Subtle surface grain dots
  for (let py = y + 2; py < y + h - 2; py += 2) {
    for (let pxX = x + 2; pxX < x + w - 2; pxX += 2) {
      const r = hash2(pxX, py, seed);
      if (r < 0.14) px(ctx, pxX, py, 1, 1, rgb(shade(base, -9)));
      else if (r > 0.90) px(ctx, pxX, py, 1, 1, rgb(shade(base, 9)));
    }
  }

  // Hairline diagonal crack
  if (hasCrack) {
    const cx = x + 4 + Math.floor(hash2(x, y, seed + 5) * (w - 10));
    const cy = y + 3;
    const col = rgb(shade(mortar, -8));
    for (let i = 0; i < 6; i++) {
      px(ctx, cx + (i > 2 ? 1 : 0) + (i > 4 ? 1 : 0), cy + i, 1, 1, col);
    }
  }

  // Organic moss creeping out of mortar seams
  if (hasMoss) {
    const mx = x + 1 + Math.floor(hash2(x, y, seed + 17) * (w - 8));
    const mc = rgb(moss);
    const md = rgb(shade(moss, -18));
    px(ctx, mx, y + h - 3, 5, 2, md);
    px(ctx, mx + 1, y + h - 4, 3, 2, mc);
    px(ctx, mx + 4, y + h - 2, 2, 1, mc);
  }

  // Specular wet puddle patch
  if (wetPuddle) {
    ctx.fillStyle = isNight ? 'rgba(136, 186, 208, 0.17)' : 'rgba(244, 248, 244, 0.24)';
    ctx.fillRect(x + 3, y + 5, w - 7, Math.max(3, h - 12));
    ctx.fillStyle = isNight ? 'rgba(196, 224, 238, 0.22)' : 'rgba(255, 255, 255, 0.30)';
    ctx.fillRect(x + 4, y + 6, Math.max(3, Math.floor((w - 10) * 0.6)), 1);
  }
}

/** Paint realistic weathered cedar plank strip with alternating wood grain knots and nail heads. */
export function paintWoodPlank(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  base: RGB,
  dark: RGB,
  seed: number,
  verticalSeamSpacing = 36
): void {
  const hi = shade(base, 12);
  const lo = shade(base, -12);
  px(ctx, x, y, w, h, rgb(base));
  px(ctx, x, y, w, 1, rgb(hi));
  px(ctx, x, y + h - 1, w, 1, rgb(dark));

  // Fine horizontal grain streaks
  for (let gx = x + 2; gx < x + w - 2; gx += 4) {
    const r = hash2(gx, y, seed);
    if (r < 0.22) {
      const len = 6 + Math.floor(r * 28);
      const gy = y + 2 + Math.floor(hash2(gx, y, seed + 3) * Math.max(1, h - 4));
      px(ctx, gx, gy, Math.min(len, x + w - gx - 1), 1, rgb(lo));
    } else if (r > 0.88) {
      const gy = y + 1 + Math.floor(hash2(gx, y, seed + 7) * Math.max(1, h - 3));
      px(ctx, gx, gy, 5, 1, rgb(hi));
    }
  }

  // Plank butt-joints & tiny iron nail dots
  const offset = (seed * 11) % verticalSeamSpacing;
  for (let sx = x + 12 + offset; sx < x + w - 8; sx += verticalSeamSpacing) {
    px(ctx, sx, y, 1, h, rgb(dark));
    px(ctx, sx - 2, y + 2, 1, 1, rgb(shade(dark, -10)));
    px(ctx, sx - 2, y + h - 3, 1, 1, rgb(shade(dark, -10)));
    px(ctx, sx + 2, y + 2, 1, 1, rgb(shade(dark, -10)));
    px(ctx, sx + 2, y + h - 3, 1, 1, rgb(shade(dark, -10)));
  }
}

/** Paint a finely layered scalloped clay tile (小青瓦) roof slope with curved eave ridge & drip caps. */
export function paintClayRoof(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  pal: Palette,
  includeUpturnedTips = true
): void {
  const rDark = rgb(pal.roofDark);
  const rMid = rgb(pal.roofMid);
  const rEdge = rgb(pal.roofEdge);
  const rHi = rgb(shade(pal.roofEdge, 22));
  const rDeep = rgb(shade(pal.roofDark, -14));

  // Tapered hip-gable silhouette rows with overlapping barrel-tile ribs
  const rowCount = Math.max(6, Math.floor(h / 7));
  for (let row = 0; row < rowCount; row++) {
    const t = row / Math.max(1, rowCount - 1);
    // Gentle concave Jiangnan curve (举折)
    const curve = Math.pow(t, 1.35);
    const inset = Math.round((1 - curve) * 44);
    const rx = x + inset;
    const rw = w - inset * 2;
    const ry = y + Math.floor(t * (h - 7));
    const rh = Math.ceil(h / rowCount) + 1;

    // Tile base shadow
    px(ctx, rx, ry, rw, rh, rDark);
    px(ctx, rx, ry + 1, rw, Math.max(2, rh - 2), row % 2 === 0 ? rMid : rDark);

    // Individual barrel tile ribs (筒瓦) & curved shadow valleys
    const pitch = 9;
    const stagger = (row % 2) * 4;
    for (let tx = rx + 3 + stagger; tx < rx + rw - 4; tx += pitch) {
      px(ctx, tx, ry, 2, rh - 1, rEdge);
      px(ctx, tx, ry, 1, rh - 2, rHi);
      px(ctx, tx + 2, ry + 1, 1, rh - 1, rDeep);
    }

    // Subtle rain-wet rim glint on alternating rows
    if (pal.isNight && row % 3 === 1) {
      ctx.fillStyle = 'rgba(130, 174, 194, 0.14)';
      ctx.fillRect(rx + 6, ry + 1, rw - 12, 1);
    }
  }

  // Heavy lower eave fascia & semicircular drip-tile caps (瓦当)
  const eaveY = y + h - 7;
  px(ctx, x - 10, eaveY, w + 20, 6, rDeep);
  px(ctx, x - 8, eaveY - 2, w + 16, 4, rDark);
  // Subtle carved wooden rafter tails (椽头) tucked beneath the fascia
  for (let rxT = x + 2; rxT < x + w - 4; rxT += 10) {
    px(ctx, rxT, eaveY + 6, 3, 2, rgb(pal.woodDark));
  }
  for (let tx = x - 6; tx < x + w + 6; tx += 9) {
    px(ctx, tx, eaveY + 4, 5, 3, rEdge);
    px(ctx, tx + 1, eaveY + 5, 3, 2, rHi);
    px(ctx, tx + 1, eaveY + 7, 3, 1, rDeep);
  }
  // Warm underside timber reflection rim along front eave
  if (pal.lanternPower > 0.25) {
    ctx.fillStyle = `rgba(220, 152, 74, ${(0.28 * pal.lanternPower).toFixed(3)})`;
    ctx.fillRect(x + 4, eaveY + 8, w - 8, 1);
  }

  // Main upper ridge beam (正脊) with traditional dragon-tail upturned finials (吻兽/翘角)
  const ridgeInset = 44;
  const rx = x + ridgeInset;
  const rw = w - ridgeInset * 2;
  px(ctx, rx, y - 3, rw, 5, rDeep);
  px(ctx, rx + 2, y - 5, rw - 4, 3, rEdge);
  px(ctx, rx + 4, y - 6, rw - 8, 2, rHi);
  // Subtle hollow ridge decoration dots
  for (let dx = rx + 12; dx < rx + rw - 12; dx += 12) {
    px(ctx, dx, y - 3, 4, 2, rMid);
  }
  // End finials
  px(ctx, rx - 3, y - 10, 6, 8, rEdge);
  px(ctx, rx - 5, y - 12, 4, 4, rHi);
  px(ctx, rx + rw - 3, y - 10, 6, 8, rEdge);
  px(ctx, rx + rw + 1, y - 12, 4, 4, rHi);

  // Flying upturned lower corners (飞檐翘角)
  if (includeUpturnedTips) {
    // Left wing
    px(ctx, x - 18, eaveY - 3, 12, 6, rDark);
    px(ctx, x - 26, eaveY - 7, 10, 5, rEdge);
    px(ctx, x - 31, eaveY - 12, 7, 5, rEdge);
    px(ctx, x - 34, eaveY - 16, 4, 5, rHi);
    // Right wing
    px(ctx, x + w + 6, eaveY - 3, 12, 6, rDark);
    px(ctx, x + w + 16, eaveY - 7, 10, 5, rEdge);
    px(ctx, x + w + 24, eaveY - 12, 7, 5, rEdge);
    px(ctx, x + w + 30, eaveY - 16, 4, 5, rHi);
  }
}

/** Paint a natural multi-tiered bamboo stalk with tapered leaves and node rings. */
export function paintBambooStalk(
  ctx: CanvasRenderingContext2D,
  baseX: number,
  topY: number,
  bottomY: number,
  width: number,
  dark: RGB,
  light: RGB,
  seed: number,
  sway = 0
): void {
  const height = bottomY - topY;
  const hi = shade(light, 16);
  const segH = 12;
  for (let y = bottomY; y > topY; y -= segH) {
    const t = (bottomY - y) / Math.max(1, height);
    const ox = Math.round(baseX + sway * t * t);
    const h = Math.min(segH - 1, y - topY);
    px(ctx, ox, y - h, width, h, rgb(lerpRGB(dark, light, 0.35 + 0.4 * hash2(baseX, y, seed))));
    if (width >= 3) px(ctx, ox, y - h, 1, h, rgb(hi));
    // Crisp darker node joint
    px(ctx, ox - 1, y - h - 1, width + 2, 1, rgb(shade(dark, -10)));
    // Slender ink-brush diagonal bamboo leaf blades
    if (t > 0.25 && hash2(baseX, y, seed + 29) > 0.25) {
      const dir = hash2(baseX, y, seed + 41) > 0.5 ? 1 : -1;
      const lx = ox + (dir > 0 ? width : 0);
      const ly = y - h;
      const drawBlade = (bx: number, by: number, len: number, slope: number, col: string) => {
        for (let k = 0; k < len; k++) {
          const btx = bx + dir * k;
          const bty = by + Math.floor(k * slope);
          px(ctx, btx, bty, 1, k > 1 && k < len - 2 ? 2 : 1, col);
        }
      };
      drawBlade(lx + dir, ly - 1, 9, 0.25, rgb(hi));
      drawBlade(lx, ly + 1, 10, 0.48, rgb(light));
      drawBlade(lx, ly + 2, 7, 0.65, rgb(dark));
      if (hash2(baseX, y, seed + 53) > 0.4) {
        const opp = -dir;
        for (let k = 0; k < 8; k++) {
          px(ctx, ox + opp * (k + 1), ly + Math.floor(k * 0.42), 1, k > 1 && k < 5 ? 2 : 1, k < 4 ? rgb(light) : rgb(dark));
        }
      }
    }
  }
}

/** Draw an organic scalloped pixel foliage cluster (elliptical with notched leaf tufts). */
function paintLeafCluster(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  dark: string,
  mid: string,
  hi: string,
  seed: number
): void {
  for (let dy = -ry; dy <= ry; dy++) {
    const ny = dy / Math.max(1, ry);
    const span = Math.sqrt(Math.max(0, 1 - ny * ny)) * rx;
    const jL = Math.round((hash2(cx, cy + dy, seed) - 0.5) * 3.5);
    const jR = Math.round((hash2(cx + 11, cy + dy, seed + 3) - 0.5) * 3.5);
    const x0 = Math.round(cx - span) + jL;
    const x1 = Math.round(cx + span) + jR;
    if (x1 <= x0) continue;
    px(ctx, x0, cy + dy, x1 - x0, 1, dark);
    if (dy < ry - 1 && x1 - x0 > 4) {
      const m0 = x0 + 2;
      const m1 = x1 - (dy > 1 ? 3 : 2);
      if (m1 > m0) px(ctx, m0, cy + dy, m1 - m0, 1, mid);
    }
    if (dy < -Math.floor(ry * 0.15) && x1 - x0 > 8) {
      const h0 = x0 + Math.floor((x1 - x0) * 0.25);
      const h1 = x1 - Math.floor((x1 - x0) * 0.2);
      if (h1 > h0) px(ctx, h0, cy + dy, h1 - h0, 1, hi);
    }
  }
}

/** Paint a lush multi-shaded weeping willow with gnarled trunk and graceful drooping curtain. */
export function paintWeepingWillow(
  ctx: CanvasRenderingContext2D,
  trunkX: number,
  baseY: number,
  pal: Palette,
  time: number
): void {
  const bark = rgb(pal.woodDark);
  const barkMid = rgb(pal.woodSide);
  const barkHi = rgb(shade(pal.woodSide, 16));
  const leafDark = rgb(pal.bambooDark);
  const leafMid = rgb(pal.bambooLight);
  const leafHi = rgb(shade(pal.bambooLight, 18));

  // Mossy root mound
  px(ctx, trunkX - 18, baseY - 4, 38, 10, rgb(shade(pal.grassA, -8)));
  px(ctx, trunkX - 14, baseY - 7, 30, 8, rgb(pal.moss));
  px(ctx, trunkX - 8, baseY - 9, 18, 4, rgb(shade(pal.moss, 14)));

  // Gnarled leaning trunk rising smoothly
  for (let i = 0; i < 96; i += 2) {
    const t = i / 96;
    const curve = Math.sin(t * 1.4) * 10 - (t > 0.5 ? (t - 0.5) * 10 : 0);
    const w = Math.max(5, Math.round(13 - t * 7));
    const tx = Math.round(trunkX + curve - w / 2);
    const ty = baseY - i;
    px(ctx, tx, ty, w, 3, bark);
    px(ctx, tx + 1, ty, Math.max(2, w - 4), 2, barkMid);
    if (i % 6 === 0) px(ctx, tx + 2, ty, 2, 2, barkHi);
  }

  // Sweeping crown branches tucked behind foliage tufts
  for (let b = 0; b < 5; b++) {
    const bx = trunkX - 18 + b * 12;
    const by = baseY - 94 + Math.abs(b - 2) * 5;
    px(ctx, bx, by, 14, 3, bark);
  }

  // Organic scalloped foliage canopy clusters (no flat rectangles!)
  const clusters: Array<[number, number, number, number, number]> = [
    [-26, -86, 16, 10, 11],
    [28, -86, 16, 10, 23],
    [-16, -98, 18, 11, 37],
    [16, -98, 18, 11, 49],
    [0, -108, 20, 11, 61],
    [-2, -91, 24, 10, 73]
  ];
  for (const [ox, oy, rx, ry, seed] of clusters) {
    paintLeafCluster(ctx, trunkX + ox, baseY + oy, rx, ry, leafDark, leafMid, leafHi, seed);
  }

  // Graceful layered weeping curtains swaying gently and stopping cleanly above water edge
  const maxCurtainY = baseY + 10;
  for (let i = 0; i < 19; i++) {
    const sx = trunkX - 34 + i * 3.9;
    const top = baseY - 92 + Math.abs(i - 9) * 2.2;
    const rawLen = 40 + ((i * 23) % 48);
    const len = Math.min(rawLen, Math.max(20, maxCurtainY - top));
    const sway = Math.sin(time * 1.15 + i * 0.48) * 3.0;
    for (let seg = 0; seg < len; seg += 3) {
      const k = seg / len;
      const fx = Math.round(sx + sway * k * k);
      const fy = Math.round(top + seg);
      const col = (seg + i) % 9 < 3 ? leafHi : (seg % 6 === 0 ? leafMid : leafDark);
      const lw = k > 0.72 ? 1 : 2;
      px(ctx, fx, fy, lw, 3, col);
      // Occasional delicate side leaflet
      if (seg % 12 === 3 && k < 0.78) px(ctx, fx + (i % 2 === 0 ? 2 : -1), fy + 1, 1, 2, leafMid);
    }
  }
}

/** Paint a finely detailed mossy carved stone lantern (石灯笼) with bevels and roof flare. */
export function paintStoneLantern(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  pal: Palette,
  flicker: number
): void {
  const sDark = rgb(pal.stoneEdge);
  const sMid = rgb(pal.stoneA);
  const sHi = rgb(pal.stoneB);
  const sGlow = '#fff2be';
  const sAmber = '#f4a940';

  // Wide hexagonal moss-rimmed pedestal base
  px(ctx, x - 11, y - 4, 22, 5, sDark);
  px(ctx, x - 10, y - 5, 20, 4, sMid);
  px(ctx, x - 9, y - 5, 18, 1, sHi);
  px(ctx, x - 9, y - 2, 4, 2, rgb(pal.moss));
  px(ctx, x + 5, y - 2, 4, 1, rgb(pal.moss));

  // Tapered carved pillar shaft
  px(ctx, x - 5, y - 16, 10, 11, sDark);
  px(ctx, x - 4, y - 16, 8, 11, sMid);
  px(ctx, x - 3, y - 16, 2, 11, sHi);
  px(ctx, x - 7, y - 17, 14, 2, sHi);

  // Firebox chamber (火袋) with carved window mullions
  px(ctx, x - 7, y - 26, 14, 9, sDark);
  px(ctx, x - 5, y - 24, 10, 5, flicker > 0.2 ? sAmber : rgb(shade(pal.stoneEdge, 8)));
  if (flicker > 0.2) {
    px(ctx, x - 3, y - 23, 6, 3, sGlow);
  }
  px(ctx, x - 1, y - 25, 2, 7, sDark); // stone mullion bar

  // Curved flared pagoda stone cap (笠)
  px(ctx, x - 12, y - 28, 24, 3, sDark);
  px(ctx, x - 11, y - 29, 22, 2, sMid);
  px(ctx, x - 9, y - 31, 18, 2, sHi);
  px(ctx, x - 5, y - 33, 10, 2, sMid);
  // Upturned cap corners & lotus finial (宝珠)
  px(ctx, x - 13, y - 29, 2, 2, sHi);
  px(ctx, x + 11, y - 29, 2, 2, sHi);
  px(ctx, x - 2, y - 36, 4, 3, sHi);
  px(ctx, x - 1, y - 37, 2, 1, sMid);
}

/** Paint a handcrafted notched lotus pad with subtle radial veins and blossom. */
export function paintLotusPad(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  flower: boolean,
  whiteLotus = false,
  isNight = true
): void {
  const darkLeaf = isNight ? '#1c3932' : '#2e5d4e';
  const midLeaf = isNight ? '#2c594b' : '#4a856b';
  const hiLeaf = isNight ? '#447864' : '#70ab89';

  const ry = Math.max(4, Math.round(rx * 0.42));
  // Subtle dark contact ring under pad
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(x, y + 2, rx + 1, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  // Notched ellipse leaf
  ctx.fillStyle = darkLeaf;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0.25, Math.PI * 2 - 0.15);
  ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = midLeaf;
  ctx.beginPath();
  ctx.ellipse(x, y - 1, rx - 1, ry - 1, 0, 0.28, Math.PI * 2 - 0.18);
  ctx.lineTo(x, y - 1);
  ctx.closePath();
  ctx.fill();

  // Crisp highlight rim + delicate radial vein pixels
  px(ctx, x - rx + 3, y - ry + 1, Math.floor(rx * 0.7), 1, hiLeaf);
  px(ctx, x - 2, y - 1, 1, 1, hiLeaf);
  px(ctx, x - 6, y, 2, 1, darkLeaf);
  px(ctx, x + 3, y - 2, 2, 1, darkLeaf);

  if (flower) {
    const outer = whiteLotus ? '#d9ebe4' : '#d68996';
    const mid = whiteLotus ? '#f2faf6' : '#efb8c0';
    const tip = whiteLotus ? '#ffffff' : '#fce3e7';
    // Petals stacked gracefully
    px(ctx, x - 6, y - 4, 12, 3, outer);
    px(ctx, x - 5, y - 6, 10, 3, mid);
    px(ctx, x - 3, y - 8, 6, 3, tip);
    px(ctx, x - 1, y - 9, 2, 1, tip);
    px(ctx, x - 2, y - 5, 4, 2, '#f4cf62');
  }
}

/** Paint a finely curved traditional Jiangnan wupeng woven-bamboo boat (乌篷船). */
export function paintWupengBoat(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  pal: Palette,
  time: number
): void {
  const hullDark = rgb(pal.woodDark);
  const hullMid = rgb(pal.woodSide);
  const hullHi = rgb(pal.woodTop);
  const bambooDark = '#1c2227';
  const bambooMid = '#303940';
  const bambooRib = '#4f5d66';

  // Water contact wake shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
  ctx.fillRect(Math.round(bx - 36), Math.round(by + 7), 78, 3);

  // Gracefully curved wooden hull with raised upturned prow & stern
  px(ctx, bx - 30, by + 2, 66, 6, hullDark);
  px(ctx, bx - 36, by - 1, 78, 4, hullMid);
  px(ctx, bx - 38, by - 3, 82, 2, hullHi);
  // Upturned bow (left)
  px(ctx, bx - 44, by - 5, 8, 3, hullMid);
  px(ctx, bx - 48, by - 9, 6, 5, hullHi);
  px(ctx, bx - 50, by - 11, 3, 3, hullHi);
  // Upturned stern (right)
  px(ctx, bx + 40, by - 5, 6, 3, hullMid);
  px(ctx, bx + 44, by - 8, 4, 4, hullHi);
  // Trailing wooden sculling oar (摇橹)
  const oarBob = Math.round(Math.sin(time * 2.2) * 1.5);
  px(ctx, bx + 26, by - 4, 16, 2, hullHi);
  px(ctx, bx + 40, by - 2 + oarBob, 12, 2, hullMid);

  // Arched woven-bamboo canopy (乌篷) with ribbed seams
  px(ctx, bx - 16, by - 18, 36, 15, bambooDark);
  px(ctx, bx - 13, by - 22, 30, 5, bambooMid);
  px(ctx, bx - 9, by - 24, 22, 3, bambooRib);
  for (let rx = bx - 12; rx <= bx + 16; rx += 7) {
    px(ctx, rx, by - 21, 1, 18, bambooRib);
  }
  // Tiny warm lantern hanging from the curved bow pole
  px(ctx, bx - 44, by - 16, 1, 9, hullDark);
  px(ctx, bx - 47, by - 16, 4, 1, hullDark);
  px(ctx, bx - 49, by - 15, 5, 7, '#993228');
  px(ctx, bx - 48, by - 14, 3, 5, '#f4ae46');
  px(ctx, bx - 47, by - 13, 1, 3, '#fff0be');
}
