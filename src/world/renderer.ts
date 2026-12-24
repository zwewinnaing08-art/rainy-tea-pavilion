import type { CharacterId, GameSave } from '../core/save.ts';
import { VIEW_W, VIEW_H, drawDitherGlow, lerpRGB, px, rgb } from '../core/pixelCanvas.ts';
import type { Palette } from './palettes.ts';
import type { SpriteAtlas } from '../assets/spriteAtlas.ts';
import type { FishingState } from '../gameplay/fishing.ts';
import {
  WATER_Y,
  PAVILION_DECK,
  PIER_RECT,
  BRIDGE_RECT,
  SEATS,
  TABLE_POS,
  STOVE_POS,
  PIER_CAT_POS,
  STONE_LANTERN_POS
} from './courtyardMap.ts';
import { CATCH_TABLE, DECOR_ANCHORS, SCROLL_SEALS } from '../gameplay/data.ts';
import type { GuestId } from '../gameplay/data.ts';
import {
  hash2,
  shade,
  paintBevelStone,
  paintWoodPlank,
  paintClayRoof,
  paintBambooStalk,
  paintWeepingWillow,
  paintStoneLantern,
  paintLotusPad,
  paintWupengBoat
} from './scenePainter.ts';

export interface ActiveGuest {
  uid: string;
  id: GuestId;
  seatIdx: 0 | 1;
  wantTea: string;
  state: 'arriving' | 'waiting' | 'toasting' | 'sipping' | 'leaving';
  x: number;
  y: number;
  facing: number;
  animFrame: number;
  walkT: number;
  stateTimer: number;
  toastTimer: number;
}

export interface Ripple {
  x: number;
  y: number;
  r: number;
  maxR: number;
  color?: string;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
  kind: 'steam' | 'petal' | 'spark' | 'drop' | 'splash' | 'dust';
}

export interface RainDrop {
  x: number;
  y: number;
  len: number;
  spd: number;
}

export interface RenderState {
  time: number;
  pal: Palette;
  rainIntensity: number;
  save: GameSave;
  atlas: SpriteAtlas;
  player: {
    x: number;
    y: number;
    facing: number;
    moving: boolean;
    running: boolean;
    walkT: number;
    anim: 'idle' | 'toast_tea';
    toastFrame: number;
  };
  guests: ActiveGuest[];
  roofAlpha: number;
  fishing: FishingState;
  ripples: Ripple[];
  particles: Particle[];
  rainDrops: RainDrop[];
  boat: { active: boolean; x: number };
  catPurrTimer: number;
  lanternFlare: number;
  chimeSwing: number;
  toastSparkle: number;
  highlightAnchors: boolean;
  endingMode: { active: boolean; grandLanternProgress: number; lineUp: boolean };
}

export class CourtyardRenderer {
  private northBuf: HTMLCanvasElement;
  private nctx: CanvasRenderingContext2D;
  private roofBuf: HTMLCanvasElement;
  private rctx: CanvasRenderingContext2D;

  constructor() {
    this.northBuf = document.createElement('canvas');
    this.northBuf.width = VIEW_W;
    this.northBuf.height = WATER_Y;
    const ctx = this.northBuf.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('2D context unavailable');
    ctx.imageSmoothingEnabled = false;
    this.nctx = ctx;

    this.roofBuf = document.createElement('canvas');
    this.roofBuf.width = VIEW_W;
    this.roofBuf.height = 140;
    const rctx = this.roofBuf.getContext('2d');
    if (!rctx) throw new Error('Roof buffer unavailable');
    rctx.imageSmoothingEnabled = false;
    this.rctx = rctx;
  }

  render(ctx: CanvasRenderingContext2D, st: RenderState): void {
    const { pal, save, time } = st;
    const nc = this.nctx;

    this.renderSkyAndGarden(nc, st);
    this.renderCourtyardAndWall(nc, st);
    this.renderPavilionBase(nc, st);

    // Y-sorted actors/props north of water
    const actors: Array<{ y: number; fn: () => void }> = [];

    actors.push({
      y: STONE_LANTERN_POS.y,
      fn: () => {
        const flick = pal.lanternPower * (0.88 + Math.sin(time * 7.2) * 0.1 + st.lanternFlare * 0.5);
        paintStoneLantern(nc, STONE_LANTERN_POS.x, STONE_LANTERN_POS.y, pal, flick);
        drawDitherGlow(nc, STONE_LANTERN_POS.x, STONE_LANTERN_POS.y - 22, Math.round(38 + st.lanternFlare * 16), '#ffbe55', Math.min(1, flick * 0.58), 0.28);
      }
    });

    for (const a of DECOR_ANCHORS) {
      if (!save.anchors[a.id]) continue;
      if (a.zone === 'yard' || a.zone === 'pavilion') {
        actors.push({ y: a.y, fn: () => this.drawAnchorItem(nc, a.id, a.x, a.y, st) });
      }
    }

    actors.push({ y: TABLE_POS.y, fn: () => this.drawTeaTable(nc, TABLE_POS.x, TABLE_POS.y, st) });
    actors.push({ y: STOVE_POS.y, fn: () => this.drawBrazier(nc, STOVE_POS.x, STOVE_POS.y, st) });

    for (const g of st.guests) {
      if (g.y <= WATER_Y + 4) actors.push({ y: g.y, fn: () => this.drawGuest(nc, g, st) });
    }
    if (st.player.y <= WATER_Y + 2) {
      actors.push({ y: st.player.y, fn: () => this.drawPlayer(nc, st) });
    }

    actors.sort((a, b) => a.y - b.y);
    for (const a of actors) a.fn();

    // Render weeping willow canopy in foreground-left margin so leaves drape naturally
    paintWeepingWillow(nc, 34, 198, pal, time);

    this.renderPavilionRoof(nc, st);
    ctx.drawImage(this.northBuf, 0, 0);

    this.renderPondAndReflection(ctx, st);
    this.renderBridgeAndPier(ctx, st);
    if (st.player.y > WATER_Y + 2) this.drawPlayer(ctx, st);
    for (const g of st.guests) {
      if (g.y > WATER_Y + 4) this.drawGuest(ctx, g, st);
    }

    this.renderPondSurfaceProps(ctx, st);

    if (st.toastSparkle > 0) {
      const mx = TABLE_POS.x;
      const my = TABLE_POS.y - 32;
      drawDitherGlow(ctx, mx, my, 24, '#ffe49e', st.toastSparkle * 0.9, 0.36);
      const r = 4 + (1 - st.toastSparkle) * 15;
      px(ctx, mx - r, my, 2, 2, '#fff5d4');
      px(ctx, mx + r, my, 2, 2, '#fff5d4');
      px(ctx, mx, my - r, 2, 2, '#f7c56b');
      px(ctx, mx, my + r, 2, 2, '#f7c56b');
    }

    if (st.highlightAnchors) {
      for (const a of DECOR_ANCHORS) {
        if (save.anchors[a.id]) continue;
        const pulse = 0.55 + Math.sin(time * 4.5 + a.x) * 0.35;
        ctx.save();
        ctx.strokeStyle = save.coins >= a.cost ? '#f7c96b' : '#8da3ad';
        ctx.globalAlpha = pulse;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(a.x, a.y, 8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = save.coins >= a.cost ? 'rgba(247, 201, 107, 0.25)' : 'rgba(141, 163, 173, 0.14)';
        ctx.fill();
        ctx.restore();
      }
    }

    this.renderFishing(ctx, st);
    this.renderAtmosphere(ctx, st);

    if (st.boat.active) {
      paintWupengBoat(ctx, st.boat.x, WATER_Y + 26, pal, time);
      drawDitherGlow(ctx, st.boat.x - 47, WATER_Y + 14, 28, '#ffbe55', pal.lanternPower * 0.52, 0.28);
    }

    // Subtle dark vignette frame
    ctx.strokeStyle = pal.isNight ? 'rgba(6, 10, 16, 0.44)' : 'rgba(28, 38, 36, 0.14)';
    ctx.lineWidth = 6;
    ctx.strokeRect(0, 0, VIEW_W, VIEW_H);
  }

  private renderSkyAndGarden(c: CanvasRenderingContext2D, st: RenderState): void {
    const { pal, time, save } = st;
    const bands = 16;
    for (let i = 0; i < bands; i++) {
      const col = lerpRGB(pal.skyTop, pal.skyBot, i / (bands - 1));
      const y0 = Math.floor((i / bands) * WATER_Y);
      const y1 = Math.ceil(((i + 1) / bands) * WATER_Y);
      px(c, 0, y0, VIEW_W, y1 - y0, rgb(col));
    }

    // Faint drifting cloud wisps
    const cloudCol = pal.isNight ? 'rgba(72, 98, 114, 0.22)' : 'rgba(255, 250, 238, 0.34)';
    for (let i = 0; i < 3; i++) {
      const cx = ((time * (2.6 + i * 0.9) + i * 240) % (VIEW_W + 140)) - 70;
      const cy = 14 + i * 11;
      px(c, cx, cy, 68 + i * 12, 3, cloudCol);
      px(c, cx + 10, cy - 3, 44 + i * 8, 3, cloudCol);
    }

    // Faint stars on rainy night peeking through cloud breaks
    if (pal.isNight && st.rainIntensity < 0.85) {
      for (let i = 0; i < 20; i++) {
        const sx = (i * 97 + 19) % VIEW_W;
        const sy = 5 + ((i * 23) % 34);
        const tw = 0.25 + Math.sin(time * 2.4 + i) * 0.25;
        c.globalAlpha = tw;
        px(c, sx, sy, 1, 1, '#f4ebd2');
      }
      c.globalAlpha = 1;
    }

    // Moon / dawn glow disc with craters/soft rim
    const mx = 146;
    const my = pal.key === 'dusk_glow' ? 40 : 30;
    drawDitherGlow(c, mx, my, 46, pal.isNight ? '#c8d6d2' : '#f7f0dc', pal.isNight ? 0.32 : 0.26, 0.24);
    for (let dy = -11; dy <= 11; dy++) {
      const hw = Math.floor(Math.sqrt(121 - dy * dy));
      px(c, mx - hw, my + dy, hw * 2 + 1, 1, pal.isNight ? '#f4ead2' : '#fff8e4');
    }
    if (pal.isNight) {
      px(c, mx - 4, my - 3, 4, 3, 'rgba(186, 178, 152, 0.38)');
      px(c, mx + 2, my + 2, 3, 2, 'rgba(186, 178, 152, 0.32)');
    }

    // Two layered distant misty Jiangnan mountain silhouettes
    const farPeak = rgb(lerpRGB(pal.skyBot, pal.stoneMortar, 0.34));
    const nearPeak = rgb(lerpRGB(pal.skyBot, pal.stoneMortar, 0.56));
    for (let x = 0; x < VIEW_W; x += 2) {
      const h1 = 44 + Math.sin(x * 0.008 + 0.5) * 16 + Math.cos(x * 0.019) * 6;
      px(c, x, Math.floor(h1) - 16, 2, 68, farPeak);
      const h2 = 52 + Math.sin(x * 0.012 + 2.4) * 10 + Math.cos(x * 0.029) * 4;
      px(c, x, Math.floor(h2) - 8, 2, 60, nearPeak);
    }

    // Detailed distant Jiangnan pagoda on far hill (lights up permanently with Scholar seal!)
    const pgx = 228;
    const pgy = 52;
    px(c, pgx - 4, pgy - 22, 8, 22, nearPeak);
    for (let k = 0; k < 4; k++) {
      const rw = 10 + k * 4;
      const ry = pgy - 19 + k * 5;
      px(c, pgx - Math.floor(rw / 2), ry, rw, 2, rgb(shade(pal.roofDark, 6)));
      px(c, pgx - Math.floor(rw / 2) - 1, ry - 1, 2, 1, nearPeak);
      px(c, pgx + Math.floor(rw / 2) - 1, ry - 1, 2, 1, nearPeak);
    }
    px(c, pgx - 1, pgy - 27, 2, 5, nearPeak);
    if (save.seals.seal_scholar || pal.isNight) {
      const lit = Boolean(save.seals.seal_scholar);
      px(c, pgx - 1, pgy - 11, 2, 3, lit ? '#ffe6a3' : '#f0b85c');
      if (lit) drawDitherGlow(c, pgx, pgy - 10, 18, '#ffc25c', 0.65, 0.28);
    }

    // Natural multi-jointed bamboo grove behind whitewashed courtyard wall
    const bambooSpecs = [
      [20, 3, 2], [36, 2, 4], [58, 3, 1], [86, 2, 3], [108, 3, 5],
      [164, 2, 2], [194, 3, 4], [244, 2, 6], [286, 3, 3], [336, 2, 7],
      [412, 3, 5], [478, 2, 2], [534, 3, 8], [574, 2, 4], [608, 3, 6], [626, 2, 9]
    ];
    bambooSpecs.forEach(([bx, bw, top], i) => {
      const sw = Math.sin(time * 0.9 + i * 1.15) * 1.8;
      paintBambooStalk(c, bx, top, 58, bw, pal.bambooDark, pal.bambooLight, i * 19 + 3, sw);
    });

    if (save.seals.seal_fox) {
      const fx = 282;
      const fy = 104;
      px(c, fx - 3, fy - 4, 6, 8, '#ffbe55');
      px(c, fx - 2, fy - 3, 4, 6, '#fff0c4');
      drawDitherGlow(c, fx, fy, 24, '#ffbe55', 0.72, 0.30);
    }
  }

  private renderCourtyardAndWall(c: CanvasRenderingContext2D, st: RenderState): void {
    const { pal, rainIntensity } = st;
    const wFace = pal.wallFace;
    const wShade = pal.wallShade;

    // Textured whitewashed Jiangnan wall (粉墙) with damp plaster base AO
    px(c, 0, 56, VIEW_W, 56, rgb(wShade));
    px(c, 0, 62, VIEW_W, 44, rgb(wFace));
    for (let wx = 0; wx < VIEW_W; wx += 4) {
      for (let wy = 62; wy < 108; wy += 4) {
        const r = hash2(wx, wy, 91);
        if (r < 0.08) px(c, wx, wy, 2, 2, rgb(shade(wFace, -8)));
        else if (r > 0.94) px(c, wx, wy, 2, 1, rgb(shade(wFace, 8)));
      }
      // Subtle damp rain-drip stains falling softly beneath coping overhang
      if (hash2(wx, 62, 137) > 0.84) {
        const streakH = 5 + Math.floor(hash2(wx, 63, 139) * 14);
        c.fillStyle = pal.isNight ? 'rgba(64, 78, 84, 0.22)' : 'rgba(132, 128, 114, 0.16)';
        c.fillRect(wx, 62, 2, streakH);
      }
    }
    // Delicate weathered hairline plaster cracks along wall edges (keeping poem area clean)
    const crackCol = rgb(shade(wFace, -22));
    for (let i = 0; i < 6; i++) {
      px(c, 74 + (i > 2 ? 1 : 0), 70 + i * 2, 1, 2, crackCol);
      px(c, 286 - (i > 3 ? 1 : 0), 78 + i * 2, 1, 2, crackCol);
    }
    // Lower damp moss baseboard along wall foot
    px(c, 0, 106, VIEW_W, 6, rgb(shade(wShade, -10)));
    for (let mx = 0; mx < VIEW_W; mx += 12) {
      if (hash2(mx, 106, 23) > 0.45) px(c, mx, 104, 7, 3, rgb(pal.moss));
    }

    // Wall coping ridge with individual clay barrel tiles
    px(c, 0, 48, VIEW_W, 10, rgb(pal.roofDark));
    px(c, 0, 46, VIEW_W, 3, rgb(pal.roofEdge));
    for (let tx = 0; tx < VIEW_W; tx += 9) {
      px(c, tx, 49, 4, 8, rgb(pal.roofMid));
      px(c, tx + 1, 56, 4, 2, rgb(pal.roofEdge));
    }

    // Ornate Circular Moon Gate (月洞门) with layered brick rim & misty bamboo inside
    const mgx = 128;
    const mgy = 86;
    for (let dy = -22; dy <= 22; dy++) {
      const hw = Math.floor(Math.sqrt(484 - dy * dy));
      px(c, mgx - hw, mgy + dy, hw * 2 + 1, 1, rgb(shade(pal.roofDark, -6)));
    }
    for (let dy = -20; dy <= 20; dy++) {
      const hw = Math.floor(Math.sqrt(400 - dy * dy));
      px(c, mgx - hw, mgy + dy, hw * 2 + 1, 1, rgb(pal.stoneB));
    }
    for (let dy = -18; dy <= 18; dy++) {
      const hw = Math.floor(Math.sqrt(324 - dy * dy));
      const depthCol = lerpRGB(pal.isNight ? [20, 34, 42] : [132, 160, 152], pal.isNight ? [32, 54, 62] : [86, 118, 110], (dy + 18) / 36);
      px(c, mgx - hw, mgy + dy, hw * 2 + 1, 1, rgb(depthCol));
    }
    // Garden scene glimpsed inside the Moon Gate
    paintBambooStalk(c, mgx - 7, mgy - 14, mgy + 16, 2, pal.bambooDark, pal.bambooLight, 404, 0.5);
    paintBambooStalk(c, mgx + 5, mgy - 12, mgy + 16, 2, pal.bambooDark, pal.bambooLight, 409, -0.5);
    // Curved stone lattice mullions (海棠窗格)
    px(c, mgx - 1, mgy - 18, 2, 36, rgb(pal.roofDark));
    px(c, mgx - 18, mgy - 1, 36, 2, rgb(pal.roofDark));
    px(c, mgx - 9, mgy - 9, 18, 1, rgb(pal.roofDark));
    px(c, mgx - 9, mgy + 8, 18, 1, rgb(pal.roofDark));
    px(c, mgx - 9, mgy - 9, 1, 18, rgb(pal.roofDark));
    px(c, mgx + 8, mgy - 9, 1, 18, rgb(pal.roofDark));

    // Detailed mossy grass bed & beveled cracked bluestone courtyard pavers (青石板)
    px(c, 0, 112, VIEW_W, WATER_Y - 112, rgb(pal.grassA));
    for (let gx = 0; gx < 320; gx += 6) {
      for (let gy = 112; gy < WATER_Y - 12; gy += 6) {
        if (hash2(gx, gy, 77) > 0.72) px(c, gx, gy, 2, 2, rgb(pal.grassB));
      }
    }
    for (let gy = 0; gy < 4; gy++) {
      for (let gx = 0; gx < 14; gx++) {
        const stagger = (gy % 2) * 8;
        const tx = 44 + gx * 20 + stagger;
        const ty = 118 + gy * 22;
        if (tx > 304) continue;
        const base = (gx + gy) % 2 === 0 ? pal.stoneA : pal.stoneB;
        const seed = gx * 31 + gy * 17;
        paintBevelStone(
          c,
          tx,
          ty,
          20,
          22,
          base,
          pal.stoneMortar,
          pal.moss,
          seed,
          hash2(gx, gy, 5) > 0.62,
          hash2(gx, gy, 9) > 0.72,
          rainIntensity > 0.1 && hash2(gx, gy, 13) > 0.68,
          pal.isNight
        );
      }
    }

    // Carved stone bank retaining wall facing foreground pond with waterline moss
    px(c, 0, WATER_Y - 14, VIEW_W, 14, rgb(pal.stoneEdge));
    for (let bx = 0; bx < VIEW_W; bx += 22) {
      px(c, bx + 1, WATER_Y - 13, 20, 4, rgb(pal.stoneB));
      px(c, bx + 1, WATER_Y - 13, 20, 1, rgb(shade(pal.stoneB, 14)));
      px(c, bx + 1, WATER_Y - 8, 20, 6, rgb(shade(pal.stoneEdge, -6)));
      if (hash2(bx, WATER_Y, 19) > 0.4) px(c, bx + 4, WATER_Y - 4, 8, 3, rgb(pal.moss));
    }

    // Ornate carved wooden railing along west bank edge
    px(c, 36, WATER_Y - 24, 82, 3, rgb(pal.woodTop));
    px(c, 36, WATER_Y - 24, 82, 1, rgb(shade(pal.woodTop, 16)));
    px(c, 36, WATER_Y - 18, 82, 2, rgb(pal.woodDark));
    [38, 66, 94, 114].forEach(rx => {
      px(c, rx, WATER_Y - 27, 5, 16, rgb(pal.woodDark));
      px(c, rx + 1, WATER_Y - 26, 2, 14, rgb(pal.woodTop));
      px(c, rx - 1, WATER_Y - 28, 7, 2, rgb(shade(pal.woodTop, 12)));
    });
  }

  private renderPavilionBase(c: CanvasRenderingContext2D, st: RenderState): void {
    const { pal, save } = st;
    const { x, y, w } = PAVILION_DECK;

    // Stone foundation blocks supporting raised cedar deck over the pond
    for (let pxX = x + 6; pxX < x + w - 10; pxX += 54) {
      px(c, pxX, WATER_Y - 10, 12, 12, rgb(pal.stoneEdge));
      px(c, pxX + 2, WATER_Y - 10, 8, 3, rgb(pal.stoneB));
    }

    // Rich planked cedar wood pavilion interior floor with grain & nails!
    px(c, x, y, w, WATER_Y - y - 6, rgb(pal.woodDark));
    for (let fy = y + 4; fy < WATER_Y - 14; fy += 9) {
      paintWoodPlank(
        c,
        x + 6,
        fy,
        w - 12,
        9,
        fy % 18 === 4 ? [116, 76, 54] : [126, 84, 60],
        pal.woodDark,
        fy,
        42
      );
    }
    // Veranda front edge beam
    paintWoodPlank(c, x, WATER_Y - 14, w, 6, pal.woodTop, pal.woodDark, 301, 48);
    px(c, x, WATER_Y - 8, w, 6, rgb(pal.woodSide));

    // Detailed glowing shoji lattice back wall with painted misty ink mountain silhouettes!
    px(c, x + 8, y - 4, w - 16, 32, rgb(pal.woodDark));
    px(c, x + 12, y, w - 24, 24, rgb(pal.windowWarm));
    px(c, x + 44, y + 3, w - 88, 18, rgb(pal.windowCore));
    // Subtle painted mountain ink wash across translucent paper screen
    c.fillStyle = pal.isNight ? 'rgba(148, 92, 42, 0.28)' : 'rgba(68, 86, 76, 0.22)';
    for (let sx = x + 16; sx < x + w - 16; sx += 2) {
      const mh = 6 + Math.sin(sx * 0.055) * 6 + Math.cos(sx * 0.11) * 3;
      c.fillRect(sx, Math.floor(y + 23 - mh), 2, Math.floor(mh));
    }
    // Fine shoji wooden mullions
    for (let gx = x + 12; gx < x + w - 12; gx += 18) {
      px(c, gx, y - 2, 2, 28, rgb(pal.woodSide));
    }
    px(c, x + 12, y + 8, w - 24, 1, rgb(pal.woodSide));
    px(c, x + 12, y + 16, w - 24, 1, rgb(pal.woodSide));

    drawDitherGlow(c, TABLE_POS.x, TABLE_POS.y - 14, 128, '#ffbe55', pal.lanternPower * 0.46, 0.24);

    // Wall-hung Blank Ink-Wash Scroll (壁上留白长卷) with brocade borders & jade roller ends!
    const scx = 444;
    const scy = 104;
    px(c, scx - 1, scy - 7, 2, 4, '#2c1e14'); // hanging cord & nail
    px(c, scx - 12, scy - 4, 24, 1, '#5e4934');
    px(c, scx - 32, scy - 2, 64, 30, '#4f3a2a');
    px(c, scx - 29, scy, 58, 26, '#8c7250'); // brocade silk mount
    px(c, scx - 26, scy + 2, 52, 22, '#ece1c8'); // xuan paper
    // Faint misty ink-wash mountain base silhouette (留白淡墨山水)
    for (let sx = -24; sx <= 22; sx += 2) {
      const mh = Math.max(2, Math.round(5 + Math.sin(sx * 0.16) * 4 + Math.cos(sx * 0.27) * 2));
      c.fillStyle = 'rgba(72, 86, 82, 0.22)';
      c.fillRect(scx + sx, scy + 22 - mh, 2, mh);
    }
    px(c, scx - 34, scy - 3, 68, 2, '#2c1e14');
    px(c, scx - 34, scy + 27, 68, 3, '#2c1e14');
    px(c, scx - 35, scy + 27, 2, 3, '#d9cfc0'); // ivory roller tips
    px(c, scx + 33, scy + 27, 2, 3, '#d9cfc0');
    SCROLL_SEALS.forEach((seal, idx) => {
      if (!save.seals[seal.id]) return;
      const dx = scx - 20 + idx * 8;
      const dy = scy + 6 + (idx % 2) * 5;
      px(c, dx, dy, 5, 5, '#3b4a4e');
      px(c, dx + 1, dy + 7, 2, 2, '#b83b32');
    });

    // Woven brocade seating cushions (蒲团)
    for (const seat of SEATS) {
      px(c, seat.x - 18, seat.y - 7, 36, 16, '#261a14');
      px(c, seat.x - 17, seat.y - 6, 34, 14, seat.matColor);
      px(c, seat.x - 14, seat.y - 4, 28, 10, 'rgba(255,244,224,0.16)');
      px(c, seat.x - 12, seat.y - 3, 24, 1, 'rgba(255,244,224,0.22)');
    }

    // Ornate multi-tier East Tea Cabinet (博古架)
    px(c, 536, 110, 52, 32, rgb(pal.woodDark));
    px(c, 538, 112, 48, 12, rgb(shade(pal.woodSide, -8)));
    px(c, 538, 126, 48, 12, rgb(shade(pal.woodSide, -8)));
    // Celadon jar, cinnabar tea caddy, porcelain scroll vase, folded books
    px(c, 542, 114, 8, 9, '#5e918a'); px(c, 544, 113, 4, 2, '#99ccc4');
    px(c, 555, 115, 8, 8, '#b8483c'); px(c, 556, 114, 6, 2, '#e6b85c');
    px(c, 569, 113, 6, 10, '#dfd5c4'); px(c, 570, 111, 4, 2, '#f5eee0');
    px(c, 543, 129, 12, 7, '#3f525c'); px(c, 545, 130, 8, 2, '#d9cfc0');
    px(c, 564, 130, 14, 6, '#875c3e');
  }

  private renderPavilionRoof(c: CanvasRenderingContext2D, st: RenderState): void {
    const { pal, time, roofAlpha, save } = st;
    const { x, w } = PAVILION_DECK;

    // Corner cedar pillars with carved stone drum plinths (柱础)
    [x + 6, x + w - 12].forEach(cx => {
      px(c, cx, 102, 7, 100, rgb(pal.woodDark));
      px(c, cx + 1, 102, 3, 100, rgb(pal.woodTop));
      px(c, cx - 2, 198, 11, 5, rgb(pal.stoneB));
      px(c, cx - 2, 202, 11, 2, rgb(pal.stoneEdge));
    });
    // Middle front pillars fade softly with roof
    c.save();
    c.globalAlpha = Math.max(0.18, roofAlpha);
    [x + 88, x + 186].forEach(cx => {
      px(c, cx, 102, 6, 100, rgb(pal.woodDark));
      px(c, cx + 1, 102, 2, 100, rgb(pal.woodTop));
    });
    c.restore();

    // Paint handcrafted scalloped clay-tile roof onto dedicated buffer so alpha blend is seamless!
    this.rctx.clearRect(0, 0, this.roofBuf.width, this.roofBuf.height);
    paintClayRoof(this.rctx, x - 12, 22, w + 24, 86, pal, true);
    c.save();
    c.globalAlpha = roofAlpha;
    c.drawImage(this.roofBuf, 0, 0);
    c.restore();

    // Swaying silk paper lanterns beneath eaves
    [
      { lx: x - 8, ly: 108, center: false },
      { lx: x + w / 2, ly: 110, center: true },
      { lx: x + w + 8, ly: 108, center: false }
    ].forEach((lt, i) => {
      const sw = Math.round(Math.sin(time * 1.45 + i * 2) * 1.6);
      const a = lt.center ? Math.max(0.2, roofAlpha) : 1;
      c.save();
      c.globalAlpha = a;
      px(c, lt.lx, 100, 1, 8, rgb(pal.woodDark));
      px(c, lt.lx + sw - 5, lt.ly, 11, 14, '#7d2a22');
      px(c, lt.lx + sw - 4, lt.ly + 1, 9, 12, '#f2a441');
      px(c, lt.lx + sw - 3, lt.ly + 3, 7, 8, '#ffe7ad');
      // Subtle lantern bamboo hoop ribs
      px(c, lt.lx + sw - 4, lt.ly + 5, 9, 1, 'rgba(130, 56, 32, 0.45)');
      px(c, lt.lx + sw - 4, lt.ly + 9, 9, 1, 'rgba(130, 56, 32, 0.45)');
      px(c, lt.lx + sw - 4, lt.ly, 9, 1, '#362119');
      px(c, lt.lx + sw - 4, lt.ly + 13, 9, 1, '#362119');
      px(c, lt.lx + sw, lt.ly + 14, 1, 5, '#c74b3d');
      drawDitherGlow(c, lt.lx + sw, lt.ly + 7, 38, '#ffbe55', pal.lanternPower * 0.54, 0.26 * a);
      c.restore();
    });

    if (save.anchors.eave_chime) {
      const chSw = Math.round(Math.sin(time * 2.2) * (1.5 + st.chimeSwing * 3.0));
      px(c, 310, 100, 1, 10, '#3b2c22');
      px(c, 307 + chSw, 110, 7, 8, '#6ea39a');
      px(c, 308 + chSw, 111, 5, 5, '#96cdc2');
      px(c, 310 + chSw, 118, 1, 4, '#c44b3d');
      px(c, 309 + chSw * 2, 122, 3, 10, '#efe3cb');
    }
    if (save.anchors.corner_plum) {
      px(c, 586, 0, 54, 6, '#3c2925');
      px(c, 548, 14, 48, 5, '#3c2925');
      px(c, 520, 26, 34, 4, '#3c2925');
      [[524, 24], [540, 18], [556, 12], [572, 22], [588, 10], [604, 20], [622, 8], [630, 24]].forEach(([bx, by]) => {
        px(c, bx, by, 5, 4, '#de7680');
        px(c, bx + 1, by + 1, 3, 2, '#ffd9de');
      });
    }
  }

  private renderPondAndReflection(ctx: CanvasRenderingContext2D, st: RenderState): void {
    const { pal, time } = st;
    const pondH = VIEW_H - WATER_Y;
    for (let i = 0; i < 14; i++) {
      const t = i / 13;
      px(ctx, 0, WATER_Y + Math.floor(t * pondH), VIEW_W, Math.ceil(pondH / 14) + 1, rgb(lerpRGB(pal.waterTop, pal.waterBot, t)));
    }

    // Real-time scanline distorted reflection of north world
    const baseAlpha = pal.isNight ? 0.52 : 0.42;
    for (let wy = 0; wy < pondH; wy += 2) {
      const srcY = WATER_Y - 2 - Math.floor(wy * 1.15);
      if (srcY < 32) break;
      const fade = 1 - wy / (pondH * 1.15);
      ctx.globalAlpha = Math.max(0, baseAlpha * fade);
      const dx = Math.round(Math.sin(wy * 0.23 + time * 2.8) * (1.0 + (wy / pondH) * 2.5));
      ctx.drawImage(this.northBuf, 0, srcY, VIEW_W, 2, dx, WATER_Y + wy, VIEW_W, 2);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = rgb(pal.waterBot, pal.isNight ? 0.26 : 0.16);
    ctx.fillRect(0, WATER_Y, VIEW_W, pondH);

    // Subtle drifting horizon mist ribbons
    px(ctx, 0, WATER_Y, VIEW_W, 1, 'rgba(218, 232, 230, 0.34)');
    const mShift = Math.sin(time * 0.24) * 32;
    ctx.fillStyle = pal.isNight ? `rgba(116, 152, 166, ${(pal.mistAlpha * 0.55).toFixed(3)})` : `rgba(236, 236, 224, ${(pal.mistAlpha * 0.55).toFixed(3)})`;
    ctx.fillRect(Math.round(30 + mShift), WATER_Y - 7, 175, 5);
    ctx.fillRect(Math.round(280 - mShift), WATER_Y - 5, 200, 4);
    ctx.fillRect(Math.round(490 + mShift * 0.6), WATER_Y - 8, 130, 5);

    // Shimmering vertical amber lantern reflection streaks
    if (pal.lanternPower > 0.28) {
      [STONE_LANTERN_POS.x, 310, 458, 606].forEach(lx => {
        for (let dy = 6; dy < 92; dy += 3) {
          const sx = lx + Math.round(Math.sin(dy * 0.22 + time * 3.4 + lx) * 3.2);
          const sw = Math.max(2, Math.round(13 * (1 - dy / 110)));
          const pulse = 0.72 + Math.sin(time * 4 + dy * 0.3 + lx) * 0.28;
          ctx.fillStyle = `rgba(255, 198, 92, ${(pal.lanternPower * (0.29 - dy / 350) * pulse).toFixed(3)})`;
          ctx.fillRect(sx - Math.floor(sw / 2), WATER_Y + dy, sw, 1);
        }
      });
    }

    // Live underwater fish gliding cleanly beneath surface
    for (const f of st.save.pondFish) {
      const meta = CATCH_TABLE.find(c => c.id === f.id) ?? CATCH_TABLE[0];
      const fx = Math.round(f.x);
      const fy = Math.round(f.y + Math.sin(time * 2.3 + f.phase) * 1.5);
      const dir = f.vx >= 0 ? 1 : -1;
      ctx.globalAlpha = 0.85;
      px(ctx, fx - 5, fy, 11, 4, meta.color);
      px(ctx, fx + dir * 2, fy + 1, 3, 2, meta.accent);
      const tw = Math.sin(time * 7 + f.phase) > 0 ? 1 : -1;
      px(ctx, fx - dir * 8, fy + tw, 3, 3, meta.color);
      if (meta.id === 'lantern_fish' && pal.isNight) {
        drawDitherGlow(ctx, fx, fy + 2, 16, '#62f2df', 0.42, 0.28);
      }
      ctx.globalAlpha = 1;
    }
  }

  private renderBridgeAndPier(ctx: CanvasRenderingContext2D, st: RenderState): void {
    const { pal, save, time } = st;
    const bx0 = BRIDGE_RECT.x;
    const bw = BRIDGE_RECT.w;
    const by0 = BRIDGE_RECT.y;
    const bh = BRIDGE_RECT.h;

    const getArch = (lx: number) => Math.round(Math.sin(((lx - bx0) / bw) * Math.PI) * 5);

    // Subtle bridge water-contact shadow strip beneath arch
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.fillRect(bx0 + 4, by0 + bh + 6, bw - 8, 4);

    // Stone bridge abutment blocks anchoring both ends
    px(ctx, bx0 - 4, by0 + 2, 7, bh + 2, rgb(pal.stoneEdge));
    px(ctx, bx0 - 3, by0 + 2, 5, 4, rgb(pal.stoneB));
    px(ctx, bx0 + bw - 3, by0 + 2, 7, bh + 2, rgb(pal.stoneEdge));
    px(ctx, bx0 + bw - 2, by0 + 2, 5, 4, rgb(pal.stoneB));

    // Individual arched transverse cedar plank slats (小木桥横板) with seams, grain & nails
    const plankW = 6;
    for (let bx = bx0; bx < bx0 + bw; bx += plankW) {
      const w = Math.min(plankW, bx0 + bw - bx);
      const arch = getArch(bx + w / 2);
      const py = by0 - arch;
      const alt = Math.floor((bx - bx0) / plankW) % 2 === 0;
      const slatBase = shade(pal.woodTop, alt ? 3 : -4);
      // Dark plank gap seam
      px(ctx, bx, py, w, bh, rgb(pal.woodDark));
      px(ctx, bx + 1, py + 1, w - 1, bh - 2, rgb(slatBase));
      // Top bevel catch-light along back edge
      px(ctx, bx + 1, py + 1, w - 1, 1, rgb(shade(slatBase, 14)));
      // Subtle weathered wood grain pixel
      if (hash2(bx, by0, 41) > 0.35) {
        px(ctx, bx + 2, py + 6 + Math.floor(hash2(bx, by0, 43) * (bh - 14)), 1, 5, rgb(shade(slatBase, -12)));
      }
      // Iron nail pins near top & bottom curbs
      px(ctx, bx + 2, py + 4, 1, 1, rgb(shade(pal.woodDark, -10)));
      px(ctx, bx + 2, py + bh - 5, 1, 1, rgb(shade(pal.woodDark, -10)));
      // Arched front timber beam skirt over water
      px(ctx, bx, py + bh, w, 6, rgb(pal.woodSide));
      px(ctx, bx, py + bh + 5, w, 2, rgb(pal.woodDark));
      px(ctx, bx + 1, py + bh + 1, w - 1, 1, rgb(shade(pal.woodSide, 12)));
    }

    // Continuous curved front & back timber deck curbs
    for (let bx = bx0; bx < bx0 + bw; bx += 2) {
      const arch = getArch(bx);
      px(ctx, bx, by0 - arch, 2, 2, rgb(shade(pal.woodTop, 10)));
      px(ctx, bx, by0 + bh - 2 - arch, 2, 2, rgb(shade(pal.woodDark, -4)));
    }

    // Graceful arched back wooden handrail connecting 4 carved posts + thin balusters
    for (let bx = bx0 + 6; bx < bx0 + bw - 6; bx += 2) {
      const arch = getArch(bx);
      const ry = by0 - arch - 9;
      px(ctx, bx, ry, 2, 2, rgb(pal.woodDark));
      px(ctx, bx, ry - 1, 2, 1, rgb(shade(pal.woodTop, 14)));
      // Lower horizontal rail bar
      px(ctx, bx, ry + 5, 2, 1, rgb(pal.woodDark));
      // Subtle vertical baluster spindles
      if ((bx - bx0) % 10 === 4) {
        px(ctx, bx, ry + 2, 1, 7, rgb(pal.woodSide));
      }
    }
    [bx0 + 6, bx0 + 38, bx0 + 72, bx0 + bw - 10].forEach(rx => {
      const arch = getArch(rx + 2);
      px(ctx, rx, by0 - arch - 12, 5, 13, rgb(pal.woodDark));
      px(ctx, rx + 1, by0 - arch - 11, 2, 11, rgb(pal.woodTop));
      px(ctx, rx - 1, by0 - arch - 13, 7, 2, rgb(shade(pal.woodTop, 14)));
    });

    // Weathered planked fishing pier projecting over foreground pond
    for (let py = PIER_RECT.y; py < PIER_RECT.y + PIER_RECT.h; py += 8) {
      paintWoodPlank(ctx, PIER_RECT.x, py, PIER_RECT.w, 8, pal.woodTop, pal.woodDark, py, 38);
    }
    px(ctx, PIER_RECT.x, PIER_RECT.y + PIER_RECT.h, PIER_RECT.w, 10, rgb(pal.woodSide));
    [PIER_RECT.x + 6, PIER_RECT.x + 54, PIER_RECT.x + PIER_RECT.w - 14].forEach(pxX => {
      px(ctx, pxX, PIER_RECT.y + PIER_RECT.h + 4, 7, 13, rgb(pal.woodDark));
      px(ctx, pxX + 1, PIER_RECT.y + PIER_RECT.h + 4, 2, 13, rgb(pal.woodSide));
      // Water foam line lapping pier post base
      px(ctx, pxX - 1, PIER_RECT.y + PIER_RECT.h + 15, 9, 1, 'rgba(205, 226, 228, 0.35)');
    });
    // Coiled hemp mooring rope on pier edge
    px(ctx, PIER_RECT.x + 8, PIER_RECT.y + PIER_RECT.h - 10, 10, 6, '#7a5c3a');
    px(ctx, PIER_RECT.x + 10, PIER_RECT.y + PIER_RECT.h - 9, 6, 4, '#b8945e');

    if (save.anchors.pier_jar) {
      px(ctx, 126, 206, 14, 12, '#694e31');
      px(ctx, 128, 208, 10, 8, '#9b7646');
      px(ctx, 128, 206, 10, 2, '#c2985d');
    }

    if (save.anchors.pier_cushion) {
      px(ctx, PIER_CAT_POS.x - 14, PIER_CAT_POS.y - 4, 28, 10, '#854236');
      px(ctx, PIER_CAT_POS.x - 12, PIER_CAT_POS.y - 2, 24, 6, '#b85c48');
    }
    // Curled sleeping orange tabby cat with pointed ears, curled tail, and resting eyes
    const purr = st.catPurrTimer > 0 ? Math.sin(time * 22) * 0.6 : 0;
    const cy = Math.round(PIER_CAT_POS.y - 4 + purr);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.fillRect(PIER_CAT_POS.x - 9, cy + 7, 18, 3);
    px(ctx, PIER_CAT_POS.x - 7, cy + 1, 14, 7, '#332018');
    px(ctx, PIER_CAT_POS.x - 6, cy, 12, 7, '#332018');
    px(ctx, PIER_CAT_POS.x - 6, cy + 1, 12, 6, '#d98a4a');
    px(ctx, PIER_CAT_POS.x - 5, cy + 1, 10, 2, '#ebb073'); // sunlit back ridge
    px(ctx, PIER_CAT_POS.x - 3, cy + 1, 2, 2, '#a85d2d'); // tabby stripe
    px(ctx, PIER_CAT_POS.x + 1, cy + 1, 2, 2, '#a85d2d'); // tabby stripe
    px(ctx, PIER_CAT_POS.x - 6, cy + 3, 5, 3, '#f2ddc0'); // cream cheek
    px(ctx, PIER_CAT_POS.x - 5, cy + 4, 1, 1, '#332018'); // shut eye
    px(ctx, PIER_CAT_POS.x - 3, cy + 4, 1, 1, '#332018'); // shut eye
    px(ctx, PIER_CAT_POS.x - 7, cy - 2, 2, 3, '#d98a4a'); // left ear
    px(ctx, PIER_CAT_POS.x - 2, cy - 2, 2, 3, '#d98a4a'); // right ear
    px(ctx, PIER_CAT_POS.x + 6, cy + 5, 3, 2, '#a85d2d'); // curled tail tip
    px(ctx, PIER_CAT_POS.x + 7, cy + 4, 2, 1, '#f2ddc0');
    if (st.catPurrTimer > 0) {
      const hy = cy - 10 - (2 - st.catPurrTimer) * 3;
      px(ctx, PIER_CAT_POS.x - 2, hy, 2, 2, '#e36b5b');
      px(ctx, PIER_CAT_POS.x + 1, hy, 2, 2, '#e36b5b');
      px(ctx, PIER_CAT_POS.x - 1, hy + 2, 3, 2, '#e36b5b');
    }
  }

  private renderPondSurfaceProps(ctx: CanvasRenderingContext2D, st: RenderState): void {
    const { pal, save, time } = st;

    // Handcrafted notched veined lotus pads & flowers
    [
      { x: 64, y: 262, r: 12, fl: true },
      { x: 96, y: 316, r: 9, fl: false },
      { x: 344, y: 270, r: 13, fl: true },
      { x: 486, y: 312, r: 11, fl: true },
      { x: 582, y: 256, r: 10, fl: false },
      { x: 598, y: 320, r: 12, fl: true }
    ].forEach((lp, i) => {
      const by = Math.round(lp.y + Math.sin(time * 1.2 + i) * 0.9);
      paintLotusPad(ctx, lp.x, by, lp.r, lp.fl, false, pal.isNight);
    });

    if (save.seals.seal_frog) {
      const lx = 58;
      const ly = Math.round(238 + Math.sin(time * 1.3) * 0.8);
      paintLotusPad(ctx, lx, ly, 15, true, true, pal.isNight);
      paintLotusPad(ctx, lx + 14, ly + 4, 11, true, true, pal.isNight);
      drawDitherGlow(ctx, lx + 6, ly - 5, 22, '#d8f5ec', 0.45, 0.24);
    }

    for (const a of DECOR_ANCHORS) {
      if (!save.anchors[a.id] || a.zone !== 'pond') continue;
      if (a.itemId === 'lotus_lantern') {
        const fy = Math.round(a.y + Math.sin(time * 1.5 + a.x) * 1.1);
        px(ctx, a.x - 7, fy + 1, 14, 3, '#2c5448');
        px(ctx, a.x - 5, fy - 3, 10, 4, '#f5b8bd');
        px(ctx, a.x - 3, fy - 6, 6, 5, '#ffcf6b');
        px(ctx, a.x - 1, fy - 5, 2, 3, '#fff6d6');
        drawDitherGlow(ctx, a.x, fy - 2, 24, '#ffc25c', pal.lanternPower * 0.48 + 0.16, 0.28);
      } else if (a.itemId === 'twin_lotus') {
        paintLotusPad(ctx, a.x, a.y, 13, true, true, pal.isNight);
      }
    }

    if (st.endingMode.active && st.endingMode.grandLanternProgress > 0) {
      const p = st.endingMode.grandLanternProgress;
      const gx = 320 + p * 60;
      const gy = 264 + p * 26 + Math.sin(time * 1.8) * 1.4;
      px(ctx, gx - 16, gy + 2, 32, 6, '#2d5749');
      px(ctx, gx - 12, gy - 5, 24, 8, '#f5c2c6');
      px(ctx, gx - 8, gy - 11, 16, 8, '#ffd26b');
      px(ctx, gx - 4, gy - 9, 8, 5, '#fff8e0');
      drawDitherGlow(ctx, gx, gy - 3, 48, '#ffd278', 0.85, 0.34);
    }

    for (const r of st.ripples) {
      ctx.strokeStyle = r.color ?? rgb(pal.ripple);
      ctx.globalAlpha = Math.max(0, (1 - r.r / r.maxR) * 0.72);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(Math.round(r.x), Math.round(r.y), Math.round(r.r * 1.55), Math.max(1, Math.round(r.r * 0.56)), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  private drawTeaTable(c: CanvasRenderingContext2D, x: number, y: number, st: RenderState): void {
    px(c, x - 30, y - 9, 60, 22, '#3d2418');
    px(c, x - 29, y - 12, 58, 19, '#7c5036');
    px(c, x - 28, y - 12, 56, 2, '#9e6b4c');
    // Subtle plank grain lines & rim bevel
    px(c, x - 26, y - 4, 20, 1, '#68412b');
    px(c, x + 6, y - 2, 18, 1, '#68412b');
    px(c, x - 28, y + 6, 56, 1, '#4f2f1e');
    // Subtle carved wooden table skirt legs
    px(c, x - 26, y + 7, 4, 8, '#2d1a11');
    px(c, x + 22, y + 7, 4, 8, '#2d1a11');
    // Teapot (purple-clay zisha upgrade!) with spout, handle, and faint rising steam
    const potCol = st.save.upgrades.zisha_pot ? '#8c3c30' : '#c6d6cf';
    const lidCol = st.save.upgrades.zisha_pot ? '#b85c48' : '#eee2cc';
    px(c, x - 5, y - 10, 11, 8, potCol);
    px(c, x - 8, y - 8, 3, 2, potCol); // spout
    px(c, x + 6, y - 9, 2, 5, potCol); // handle
    px(c, x - 3, y - 12, 5, 2, lidCol);
    px(c, x - 1, y - 14, 2, 2, lidCol);
    // Faint drifting steam pixel wisps
    const stOff = Math.floor(st.time * 4) % 8;
    c.globalAlpha = 0.42 - stOff * 0.04;
    px(c, x - 1 + Math.round(Math.sin(st.time * 2.5) * 1.5), y - 16 - stOff, 1, 2, '#f5eee0');
    c.globalAlpha = 1;
    // Teacups
    px(c, x - 18, y - 4, 5, 4, '#ecefe9');
    px(c, x - 17, y - 4, 3, 1, '#d8c298');
    px(c, x + 13, y - 4, 5, 4, '#ecefe9');
    px(c, x + 14, y - 4, 3, 1, '#d8c298');
    if (st.save.anchors.pav_sweets) {
      px(c, x - 11, y + 1, 22, 4, '#d9cfc0');
      px(c, x - 7, y - 1, 4, 3, '#e8b858');
      px(c, x + 3, y - 1, 4, 3, '#e0c784');
    }
  }

  private drawBrazier(c: CanvasRenderingContext2D, x: number, y: number, st: RenderState): void {
    const lit = Boolean(st.save.seals.seal_tanuki);
    // Dark slate hearth base slab resting on cedar planks
    px(c, x - 16, y + 6, 32, 6, '#232729');
    px(c, x - 15, y + 6, 30, 1, '#4b5254');
    px(c, x - 13, y - 8, 26, 17, '#2a2626');
    px(c, x - 11, y - 6, 22, 12, '#3d3938');
    px(c, x - 8, y - 5, 16, 6, (lit || Math.sin(st.time * 7) > 0) ? '#ff9940' : '#d6522d');
    px(c, x - 8, y - 16, 16, 10, st.save.upgrades.zisha_pot ? '#8c3b30' : '#4a3a35');
    px(c, x - 5, y - 18, 10, 2, '#7a635b');
    // Subtle kettle steam
    const ks = Math.floor(st.time * 5) % 10;
    c.globalAlpha = 0.45 - ks * 0.04;
    px(c, x + Math.round(Math.sin(st.time * 3) * 1.4), y - 20 - ks, 2, 2, '#f2ede0');
    c.globalAlpha = 1;
    if (lit) drawDitherGlow(c, x, y - 4, 28, '#ff9940', 0.50, 0.24);
  }

  private drawAnchorItem(c: CanvasRenderingContext2D, id: string, x: number, y: number, st: RenderState): void {
    if (id === 'yard_pine') {
      px(c, x - 11, y - 6, 22, 8, '#544034');
      px(c, x - 9, y - 5, 18, 5, '#7a5d4b');
      px(c, x - 3, y - 18, 6, 12, '#3b2820');
      px(c, x - 16, y - 26, 28, 9, '#24473a');
      px(c, x - 10, y - 32, 18, 7, '#467a63');
      px(c, x - 6, y - 33, 10, 3, '#699e82');
    } else if (id === 'yard_lantern') {
      paintStoneLantern(c, x, y + 6, st.pal, st.pal.lanternPower);
      drawDitherGlow(c, x, y - 14, 24, '#ffbe55', st.pal.lanternPower * 0.52, 0.26);
    } else if (id === 'yard_bamboo') {
      px(c, x - 18, y - 28, 36, 28, '#38574a');
      for (let bx = x - 14; bx < x + 16; bx += 6) px(c, bx, y - 28, 2, 28, '#20382f');
      px(c, x - 18, y - 28, 36, 2, '#7a5d3b');
      px(c, x - 18, y - 2, 36, 2, '#7a5d3b');
    } else if (id === 'pav_scroll_lamp') {
      px(c, x - 7, y - 24, 14, 24, '#4d3322');
      px(c, x - 5, y - 21, 10, 15, '#ffe29c');
      drawDitherGlow(c, x, y - 13, 36, '#ffbe55', st.pal.lanternPower * 0.58, 0.28);
    } else if (id === 'pav_incense') {
      px(c, x - 8, y - 9, 16, 9, '#4c756e');
      px(c, x - 5, y - 11, 10, 2, '#99c4bc');
    }
  }

  private drawPlayer(c: CanvasRenderingContext2D, st: RenderState): void {
    const p = st.player;
    const moveState: 'idle' | 'walk' | 'run' = p.moving ? (p.running ? 'run' : 'walk') : 'idle';
    const shadowW = p.moving && p.running ? 16 : 22;
    const idleBob = p.moving ? 0 : Math.round(Math.sin(st.time * 2.2) * 0.6);

    c.fillStyle = 'rgba(0,0,0,0.36)';
    c.fillRect(Math.round(p.x - shadowW / 2), Math.round(p.y - 3), shadowW, 5);

    const drew = st.atlas.drawCharacter(
      c,
      'keeper',
      p.x,
      p.y,
      p.anim,
      p.anim === 'toast_tea' ? p.toastFrame : 0,
      p.facing < 0,
      idleBob,
      moveState,
      p.walkT
    );
    if (!drew) {
      px(c, p.x - 7, p.y - 26 + idleBob, 14, 24, '#99362F');
      px(c, p.x - 6, p.y - 30 + idleBob, 12, 8, '#efe6d5');
    }

    const lx = p.x + p.facing * 12;
    const ly = p.y - 14 + (p.moving ? -Math.round(Math.abs(Math.sin(p.walkT)) * 2) : idleBob);
    if (p.anim !== 'toast_tea') {
      px(c, lx - 2, ly, 5, 6, '#f5a942');
      px(c, lx - 1, ly + 1, 3, 4, '#fff2c4');
      drawDitherGlow(c, lx, ly + 3, 30, '#ffbe55', st.pal.lanternPower * 0.48, 0.25);
    }
  }

  private drawGuest(c: CanvasRenderingContext2D, g: ActiveGuest, st: RenderState): void {
    const isMoving = g.state === 'arriving' || g.state === 'leaving';
    const idleBob = isMoving ? 0 : Math.round(Math.sin(st.time * 2.4 + g.x) * 0.6);
    c.fillStyle = 'rgba(0,0,0,0.34)';
    c.fillRect(Math.round(g.x - 10), Math.round(g.y - 3), 20, 5);

    const anim: 'idle' | 'toast_tea' = g.state === 'toasting' || g.state === 'sipping' ? 'toast_tea' : 'idle';
    const flip = g.seatIdx === 1 && anim === 'toast_tea' ? true : g.facing < 0;
    st.atlas.drawCharacter(
      c,
      g.id as CharacterId,
      g.x,
      g.y,
      anim,
      g.animFrame,
      flip,
      idleBob,
      isMoving ? 'walk' : 'idle',
      g.walkT
    );

    if (g.id === 'cat' && st.rainIntensity > 0.15 && (g.state === 'arriving' || g.state === 'leaving')) {
      px(c, g.x + 8, g.y - 44, 2, 24, '#473022');
      px(c, g.x - 6, g.y - 46, 28, 3, '#a03830');
      px(c, g.x - 2, g.y - 49, 20, 3, '#c84a3b');
    }

    if (g.state === 'waiting') {
      const by = Math.round(g.y - 50 + Math.sin(st.time * 3.4 + g.x) * 1.5);
      px(c, g.x - 9, by - 7, 18, 12, '#2a221c');
      px(c, g.x - 8, by - 6, 16, 10, '#f5ecd9');
      px(c, g.x - 2, by + 5, 4, 2, '#f5ecd9');
      px(c, g.x - 4, by - 3, 8, 5, '#47595e');
      px(c, g.x - 3, by - 3, 6, 2, g.wantTea === 'osmanthus_moon' ? '#f0c467' : g.wantTea === 'charcoal_puerh' ? '#a85a3a' : '#85cfb8');
    }
  }

  private renderFishing(ctx: CanvasRenderingContext2D, st: RenderState): void {
    const f = st.fishing;
    if (f.phase === 'idle') return;
    const tipX = Math.round(st.player.x + st.player.facing * 16);
    const tipY = Math.round(st.player.y - 26 + f.rodBend * 8);
    ctx.strokeStyle = st.save.upgrades.ebony_rod ? '#594238' : '#b29356';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(st.player.x + st.player.facing * 6, st.player.y - 16);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(240, 246, 234, 0.78)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.quadraticCurveTo((tipX + f.bobX) / 2, (tipY + f.bobY) / 2 + (f.phase === 'reeling' ? 0 : 12), f.bobX, f.bobY);
    ctx.stroke();

    const dip = f.phase === 'bite' ? 4 : Math.sin(st.time * 4) * 0.9;
    px(ctx, f.bobX - 2, f.bobY - 4 + dip, 4, 3, '#f6f0e2');
    px(ctx, f.bobX - 2, f.bobY - 1 + dip, 4, 3, '#d44b3e');

    if (f.phase === 'bite') {
      px(ctx, f.bobX - 4, f.bobY - 22, 9, 14, '#241813');
      px(ctx, f.bobX - 3, f.bobY - 21, 7, 12, '#f7c56b');
      px(ctx, f.bobX, f.bobY - 19, 2, 6, '#8f2920');
      px(ctx, f.bobX, f.bobY - 11, 2, 2, '#8f2920');
    }

    if (f.phase === 'reeling') {
      const gx = Math.round(Math.min(Math.max(f.bobX - 36, 20), VIEW_W - 92));
      const gy = Math.round(Math.max(f.bobY - 34, WATER_Y + 10));
      px(ctx, gx, gy, 72, 10, '#141c26');
      px(ctx, gx + 1, gy + 1, 70, 8, '#283645');
      const zw = st.save.upgrades.ebony_rod ? 25 : 18;
      px(ctx, gx + 1 + Math.round(f.zonePos * (70 - zw)), gy + 1, zw, 8, '#e3ad46');
      px(ctx, gx + 1 + Math.round(f.reelPos * 66), gy, 4, 10, '#fff7e0');
      px(ctx, gx, gy + 12, 72, 4, '#141c26');
      px(ctx, gx + 1, gy + 13, Math.round(f.progress * 70), 2, '#79d1a5');
    }
  }

  private renderAtmosphere(ctx: CanvasRenderingContext2D, st: RenderState): void {
    const { pal, rainIntensity, time } = st;
    for (const pt of st.particles) {
      const a = Math.max(0, pt.life / pt.maxLife);
      ctx.globalAlpha = pt.kind === 'steam' || pt.kind === 'dust' ? a * 0.5 : a;
      px(ctx, pt.x, pt.y, pt.size, pt.size, pt.color);
      ctx.globalAlpha = 1;
    }

    if (pal.fireflies > 0.05) {
      for (let i = 0; i < 18; i++) {
        const fx = 90 + ((i * 73) % 520) + Math.sin(time * 0.8 + i) * 18;
        const fy = 104 + ((i * 37) % 190) + Math.cos(time * 1.1 + i * 1.4) * 12;
        const a = (Math.sin(time * 2.8 + i * 1.7) * 0.5 + 0.5) * pal.fireflies;
        if (a < 0.2) continue;
        ctx.globalAlpha = a;
        px(ctx, fx, fy, 2, 2, '#fff4ad');
        ctx.globalAlpha = 1;
      }
    }

    if (rainIntensity > 0.04) {
      ctx.strokeStyle = pal.isNight ? `rgba(176, 206, 222, ${(0.34 * rainIntensity).toFixed(3)})` : `rgba(235, 224, 214, ${(0.28 * rainIntensity).toFixed(3)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      const count = Math.floor(st.rainDrops.length * Math.min(1, rainIntensity));
      for (let i = 0; i < count; i++) {
        const d = st.rainDrops[i];
        ctx.moveTo(Math.round(d.x), Math.round(d.y));
        ctx.lineTo(Math.round(d.x - d.len * 0.26), Math.round(d.y + d.len));
      }
      ctx.stroke();
    }
  }
}
