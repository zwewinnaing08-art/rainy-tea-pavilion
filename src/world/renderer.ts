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
  kind: 'steam' | 'petal' | 'spark' | 'drop' | 'splash';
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
  rainIntensity: number; // pal.rain * scroll attenuation
  save: GameSave;
  atlas: SpriteAtlas;
  player: {
    x: number;
    y: number;
    facing: number;
    moving: boolean;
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

  constructor() {
    this.northBuf = document.createElement('canvas');
    this.northBuf.width = VIEW_W;
    this.northBuf.height = WATER_Y;
    const ctx = this.northBuf.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('2D context unavailable');
    ctx.imageSmoothingEnabled = false;
    this.nctx = ctx;
  }

  render(ctx: CanvasRenderingContext2D, st: RenderState): void {
    const { pal, save, time } = st;
    const nc = this.nctx;

    // 1. Render north world (sky -> walls -> courtyard -> pavilion interior -> props) into offscreen buffer
    this.renderSkyAndGarden(nc, st);
    this.renderCourtyardAndWall(nc, st);
    this.renderPavilionBase(nc, st);

    // Draw Y-sorted interior actors/props above waterline
    const actors: Array<{ y: number; fn: () => void }> = [];

    // Stone lantern
    actors.push({
      y: STONE_LANTERN_POS.y,
      fn: () => this.drawStoneLantern(nc, STONE_LANTERN_POS.x, STONE_LANTERN_POS.y, st)
    });

    // Yard/pavilion decor anchors sitting north of water
    for (const a of DECOR_ANCHORS) {
      if (!save.anchors[a.id]) continue;
      if (a.zone === 'yard' || a.zone === 'pavilion') {
        actors.push({ y: a.y, fn: () => this.drawAnchorItem(nc, a.id, a.x, a.y, st) });
      }
    }

    // Low tea table
    actors.push({
      y: TABLE_POS.y,
      fn: () => this.drawTeaTable(nc, TABLE_POS.x, TABLE_POS.y, st)
    });

    // Charcoal stove & steaming clay kettle
    actors.push({
      y: STOVE_POS.y,
      fn: () => this.drawBrazier(nc, STOVE_POS.x, STOVE_POS.y, st)
    });

    // Guests
    for (const g of st.guests) {
      if (g.y <= WATER_Y + 4) {
        actors.push({ y: g.y, fn: () => this.drawGuest(nc, g, st) });
      }
    }

    // Player keeper (when north of pier waterline)
    if (st.player.y <= WATER_Y + 2) {
      actors.push({ y: st.player.y, fn: () => this.drawPlayer(nc, st) });
    }

    actors.sort((a, b) => a.y - b.y);
    for (const a of actors) a.fn();

    // Softly fading front pillars, roof eaves & hanging lanterns
    this.renderPavilionRoof(nc, st);

    // Blit north scene onto main 640x360 canvas
    ctx.drawImage(this.northBuf, 0, 0);

    // 2. Foreground Koi Pond with Real-Time Scanline Water Reflections!
    this.renderPondAndReflection(ctx, st);

    // 3. Fishing Pier, Bridge, Sleeping Pier Cat, and Actors on Pier
    this.renderBridgeAndPier(ctx, st);
    if (st.player.y > WATER_Y + 2) this.drawPlayer(ctx, st);
    for (const g of st.guests) {
      if (g.y > WATER_Y + 4) this.drawGuest(ctx, g, st);
    }

    // 4. Pond Decor Anchors, Lotus Blossoms, Ripples, Grand Finale Lantern
    this.renderPondSurfaceProps(ctx, st);

    // 5. Dual-guest Toast Sparkle between seats!
    if (st.toastSparkle > 0) {
      const mx = TABLE_POS.x;
      const my = TABLE_POS.y - 32;
      drawDitherGlow(ctx, mx, my, 22, '#ffe49e', st.toastSparkle * 0.9, 0.35);
      const r = 4 + (1 - st.toastSparkle) * 14;
      px(ctx, mx - r, my, 2, 2, '#fff5d4');
      px(ctx, mx + r, my, 2, 2, '#fff5d4');
      px(ctx, mx, my - r, 2, 2, '#f7c56b');
      px(ctx, mx, my + r, 2, 2, '#f7c56b');
    }

    // 6. Optional highlight markers when "诗意置景" drawer is open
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

    // 7. Fishing Line & Bobber + Reel Tension Bar
    this.renderFishing(ctx, st);

    // 8. Atmospheric Particles, Fireflies, Rain & Eave Drops
    this.renderAtmosphere(ctx, st);

    // 9. Wupeng boat drifting softly along left pond edge
    if (st.boat.active) {
      this.drawBoat(ctx, st.boat.x, WATER_Y + 26, st);
    }

    // 10. Subtle warm dark rim vignette
    ctx.strokeStyle = pal.isNight ? 'rgba(6, 10, 16, 0.42)' : 'rgba(28, 38, 36, 0.16)';
    ctx.lineWidth = 6;
    ctx.strokeRect(0, 0, VIEW_W, VIEW_H);
  }

  private renderSkyAndGarden(c: CanvasRenderingContext2D, st: RenderState): void {
    const { pal, time, save } = st;
    const bands = 14;
    for (let i = 0; i < bands; i++) {
      const col = lerpRGB(pal.skyTop, pal.skyBot, i / (bands - 1));
      const y0 = Math.floor((i / bands) * WATER_Y);
      const y1 = Math.ceil(((i + 1) / bands) * WATER_Y);
      px(c, 0, y0, VIEW_W, y1 - y0, rgb(col));
    }

    // Veiled moon / dawn glow disc
    const mx = 146;
    const my = pal.key === 'dusk_glow' ? 46 : 36;
    drawDitherGlow(c, mx, my, 46, pal.isNight ? '#c8d6d2' : '#f7f0dc', pal.isNight ? 0.30 : 0.26, 0.24);
    for (let dy = -12; dy <= 12; dy++) {
      const hw = Math.floor(Math.sqrt(144 - dy * dy));
      px(c, mx - hw, my + dy, hw * 2 + 1, 1, pal.isNight ? '#f4ead2' : '#fff7e0');
    }

    // Distant silhouette Jiangnan hill + pagoda
    const hillCol = rgb(lerpRGB(pal.skyBot, pal.stoneMortar, 0.52));
    for (let x = 0; x < VIEW_W; x += 2) {
      const h = 152 + Math.sin(x * 0.009 + 0.4) * 14 + Math.cos(x * 0.021) * 7;
      px(c, x, h - 108, 2, 120, hillCol);
    }
    // Distant little pagoda (lights up permanently when scholar seal unlocks!)
    const pgx = 228;
    const pgy = 54;
    px(c, pgx - 2, pgy - 18, 5, 18, hillCol);
    for (let k = 0; k < 4; k++) {
      const rw = 8 + k * 3;
      px(c, pgx - Math.floor(rw / 2), pgy - 15 + k * 4, rw, 2, hillCol);
    }
    if (save.seals.seal_scholar || pal.isNight) {
      const lit = Boolean(save.seals.seal_scholar);
      px(c, pgx, pgy - 9, 2, 2, lit ? '#ffe49e' : '#f0b85c');
      if (lit) drawDitherGlow(c, pgx + 1, pgy - 8, 16, '#ffc25c', 0.65, 0.28);
    }

    // Organic bamboo grove BEHIND whitewashed courtyard wall
    const bambooXs = [24, 42, 68, 102, 138, 166, 208, 250, 290, 344, 412, 488, 542, 588, 616];
    bambooXs.forEach((bx, i) => {
      const sw = Math.sin(time * 0.9 + i * 1.1) * 1.4;
      const bw = i % 2 === 0 ? 3 : 2;
      const col = i % 2 === 0 ? rgb(pal.bambooDark) : rgb(pal.bambooLight);
      px(c, bx + sw, 0, bw, 66, col);
      px(c, bx - 6 + sw, 8 + (i % 4) * 7, 14 + (i % 3) * 3, 3, rgb(pal.bambooLight));
      px(c, bx - 4 + sw, 17 + (i % 3) * 6, 10, 2, rgb(pal.bambooDark));
    });

    // Fox-fire lantern permanently tucked in the west bamboo path once fox seal unlocks!
    if (save.seals.seal_fox) {
      const fx = 282;
      const fy = 104;
      px(c, fx - 3, fy - 4, 6, 8, '#ffbe55');
      px(c, fx - 2, fy - 3, 4, 6, '#fff0c4');
      drawDitherGlow(c, fx, fy, 22, '#ffbe55', 0.72, 0.30);
    }
  }

  private renderCourtyardAndWall(c: CanvasRenderingContext2D, st: RenderState): void {
    const { pal, rainIntensity, time } = st;
    // Whitewashed Jiangnan rear wall (粉墙黛瓦)
    px(c, 0, 56, VIEW_W, 56, rgb(pal.wallShade));
    px(c, 0, 62, VIEW_W, 50, rgb(pal.wallFace));
    px(c, 0, 48, VIEW_W, 10, rgb(pal.roofDark));
    px(c, 0, 46, VIEW_W, 3, rgb(pal.roofEdge));

    // Classic circular Moon Gate (月洞门) framing the west bamboo path
    const mgx = 128;
    const mgy = 86;
    for (let dy = -20; dy <= 20; dy++) {
      const hw = Math.floor(Math.sqrt(400 - dy * dy));
      px(c, mgx - hw, mgy + dy, hw * 2 + 1, 1, rgb(pal.roofDark));
    }
    for (let dy = -17; dy <= 17; dy++) {
      const hw = Math.floor(Math.sqrt(289 - dy * dy));
      px(c, mgx - hw, mgy + dy, hw * 2 + 1, 1, pal.isNight ? '#1b2c35' : '#587872');
    }
    // Delicate misty bamboo inside moon gate
    px(c, mgx - 6, mgy - 14, 2, 28, rgb(pal.bambooDark));
    px(c, mgx + 4, mgy - 12, 2, 26, rgb(pal.bambooLight));
    px(c, mgx - 1, mgy - 17, 2, 34, rgb(pal.roofDark));
    px(c, mgx - 17, mgy - 1, 34, 2, rgb(pal.roofDark));

    // West Courtyard ground + bluestone pavers (青石板)
    px(c, 0, 112, VIEW_W, WATER_Y - 112, rgb(pal.grassA));
    for (let gy = 0; gy < 4; gy++) {
      for (let gx = 0; gx < 16; gx++) {
        const tx = 28 + gx * 20;
        const ty = 118 + gy * 22;
        if (tx > 304) continue;
        const col = (gx + gy) % 2 === 0 ? pal.stoneA : pal.stoneB;
        px(c, tx, ty, 19, 20, rgb(col));
        px(c, tx, ty + 20, 19, 2, rgb(pal.stoneMortar));
        px(c, tx + 19, ty, 1, 22, rgb(pal.stoneMortar));
        // Subtle mossy cracks
        if ((gx * 5 + gy * 11) % 7 === 0) {
          px(c, tx + 2, ty + 18, 6, 2, rgb(pal.moss));
        }
        // Wet rain puddle sheen reflecting sky!
        if (rainIntensity > 0.1 && (gx * 3 + gy * 7) % 4 === 0) {
          px(c, tx + 4, ty + 6, 10, 6, pal.isNight ? 'rgba(130, 178, 196, 0.14)' : 'rgba(240, 246, 242, 0.18)');
        }
      }
    }

    // Bank stone retaining wall facing foreground pond
    px(c, 0, WATER_Y - 12, VIEW_W, 12, rgb(pal.stoneEdge));
    px(c, 0, WATER_Y - 13, VIEW_W, 2, rgb(pal.stoneB));

    // West weeping willow fronds swaying gently
    px(c, 22, 86, 10, 96, rgb(pal.woodDark));
    px(c, 16, 174, 24, 14, rgb(pal.moss));
    for (let i = 0; i < 14; i++) {
      const vx = 4 + i * 5;
      const sway = Math.sin(time * 1.15 + i * 0.55) * 2.8;
      const len = 58 + ((i * 19) % 46);
      for (let seg = 0; seg < len; seg += 5) {
        const col = seg % 10 === 0 ? pal.bambooLight : pal.bambooDark;
        px(c, vx + sway * (seg / 50), 62 + seg, 2, 4, rgb(col));
      }
    }
    // Low wooden railing along west pond edge
    px(c, 34, WATER_Y - 22, 82, 3, rgb(pal.woodTop));
    px(c, 34, WATER_Y - 19, 82, 2, rgb(pal.woodDark));
    [38, 66, 94, 114].forEach(rx => px(c, rx, WATER_Y - 24, 4, 14, rgb(pal.woodDark)));
  }

  private renderPavilionBase(c: CanvasRenderingContext2D, st: RenderState): void {
    const { pal, save } = st;
    const { x, y, w } = PAVILION_DECK;

    // Raised wooden veranda & warm plank interior
    px(c, x, y, w, WATER_Y - y, rgb(pal.woodDark));
    for (let fy = y + 4; fy < WATER_Y - 14; fy += 10) {
      px(c, x + 6, fy, w - 12, 9, fy % 20 === 4 ? '#6e4733' : '#7d523c');
    }
    // Front veranda fascia + pilings
    px(c, x, WATER_Y - 14, w, 6, rgb(pal.woodTop));
    px(c, x, WATER_Y - 8, w, 8, rgb(pal.woodSide));

    // Glowing backlit shoji screen wall inside pavilion (visible beneath eaves even when roof closed!)
    px(c, x + 10, y - 4, w - 20, 32, rgb(pal.woodDark));
    px(c, x + 14, y, w - 28, 24, rgb(pal.windowWarm));
    px(c, x + 46, y + 3, w - 92, 18, rgb(pal.windowCore));
    for (let gx = x + 14; gx < x + w - 14; gx += 22) {
      px(c, gx, y - 2, 2, 28, rgb(pal.woodSide));
    }
    px(c, x + 14, y + 12, w - 28, 1, rgb(pal.woodSide));

    // Subtle interior ambient glow bloom
    drawDitherGlow(c, TABLE_POS.x, TABLE_POS.y - 16, 120, '#ffbe55', pal.lanternPower * 0.44, 0.24);

    // Wall-hung Blank Ink-Wash Scroll (壁上留白长卷!) — fills quietly as seals unlock!
    const scx = 444;
    const scy = 108;
    px(c, scx - 28, scy - 2, 56, 26, '#5c4632');
    px(c, scx - 26, scy, 52, 22, '#e2d6bc');
    px(c, scx - 29, scy - 3, 58, 2, '#3d2a1b');
    px(c, scx - 29, scy + 23, 58, 2, '#3d2a1b');
    // Miniature ink strokes & vermilion mini-stamps per unlocked seal
    SCROLL_SEALS.forEach((seal, idx) => {
      if (!save.seals[seal.id]) return;
      const dx = scx - 20 + idx * 8;
      const dy = scy + 5 + (idx % 2) * 5;
      px(c, dx, dy, 4, 5, '#3d4c4e'); // subtle ink mountain/cat stroke
      px(c, dx + 1, dy + 7, 2, 2, '#b83b32'); // tiny vermilion seal!
    });

    // Woven seating cushions at West/East seats
    for (const seat of SEATS) {
      px(c, seat.x - 16, seat.y - 6, 32, 14, seat.matColor);
      px(c, seat.x - 14, seat.y - 5, 28, 12, 'rgba(255,244,224,0.12)');
    }

    // Back wooden tea shelf on east interior wall
    px(c, 540, 114, 44, 24, rgb(pal.woodDark));
    px(c, 544, 118, 7, 10, '#64948c'); // celadon jar
    px(c, 556, 120, 8, 8, '#c45242'); // red tea tin
    px(c, 569, 117, 6, 11, '#dfd5c4'); // scroll vase
  }

  private renderPavilionRoof(c: CanvasRenderingContext2D, st: RenderState): void {
    const { pal, time, roofAlpha, save } = st;
    const { x, w } = PAVILION_DECK;

    // Corner cedar pillars stay crisp
    [x + 6, x + w - 12].forEach(cx => {
      px(c, cx, 106, 6, 98, rgb(pal.woodDark));
      px(c, cx + 1, 106, 2, 98, rgb(pal.woodTop));
    });
    // Middle front pillars fade softly with roof!
    c.save();
    c.globalAlpha = Math.max(0.2, roofAlpha);
    [x + 88, x + 186].forEach(cx => {
      px(c, cx, 106, 6, 98, rgb(pal.woodDark));
      px(c, cx + 1, 106, 2, 98, rgb(pal.woodTop));
    });
    c.restore();

    // Curved Jiangnan Slate Roof (黛瓦飞檐翘角)
    c.save();
    c.globalAlpha = roofAlpha;
    px(c, x - 18, 92, w + 36, 16, rgb(pal.roofDark));
    px(c, x - 12, 78, w + 24, 16, rgb(pal.roofMid));
    // Flying upturned eave corners
    px(c, x - 28, 86, 12, 7, rgb(pal.roofEdge));
    px(c, x - 34, 79, 8, 7, rgb(pal.roofEdge));
    px(c, x + w + 16, 86, 12, 7, rgb(pal.roofEdge));
    px(c, x + w + 24, 79, 8, 7, rgb(pal.roofEdge));
    for (let step = 0; step < 9; step++) {
      const rx = x - 6 + step * 7;
      const rw = w + 12 - step * 14;
      const ry = 74 - step * 6;
      px(c, rx, ry, rw, 7, step % 2 === 0 ? rgb(pal.roofDark) : rgb(pal.roofMid));
      for (let tx = rx + 8; tx < rx + rw - 6; tx += 12) {
        px(c, tx, ry, 1, 7, rgb(pal.roofEdge));
      }
    }
    px(c, x + 52, 22, w - 104, 5, rgb(pal.roofDark));
    px(c, x + 48, 19, w - 96, 3, rgb(pal.roofEdge));
    px(c, x + 44, 14, 5, 7, rgb(pal.roofEdge));
    px(c, x + w - 49, 14, 5, 7, rgb(pal.roofEdge));
    c.restore();

    // Swaying paper lanterns beneath eaves (center lantern fades with roof!)
    [
      { lx: x - 6, ly: 106, center: false },
      { lx: x + w / 2, ly: 108, center: true },
      { lx: x + w + 6, ly: 106, center: false }
    ].forEach((lt, i) => {
      const sw = Math.round(Math.sin(time * 1.45 + i * 2) * 1.5);
      const a = lt.center ? Math.max(0.22, roofAlpha) : 1;
      c.save();
      c.globalAlpha = a;
      px(c, lt.lx, 100, 1, 6, rgb(pal.woodDark));
      px(c, lt.lx + sw - 5, lt.ly, 11, 13, '#8c3127');
      px(c, lt.lx + sw - 4, lt.ly + 1, 9, 11, '#f2a441');
      px(c, lt.lx + sw - 3, lt.ly + 3, 7, 7, '#ffe7ad');
      px(c, lt.lx + sw, lt.ly + 13, 1, 4, '#c74b3d');
      drawDitherGlow(c, lt.lx + sw, lt.ly + 7, 36, '#ffbe55', pal.lanternPower * 0.50, 0.25 * a);
      c.restore();
    });

    // Optional eave decor anchors (wind chime & plum branch)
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

    // Real-time scanline distorted reflection of north world!
    const baseAlpha = pal.isNight ? 0.50 : 0.40;
    for (let wy = 0; wy < pondH; wy += 2) {
      const srcY = WATER_Y - 2 - Math.floor(wy * 1.15);
      if (srcY < 32) break;
      const fade = 1 - wy / (pondH * 1.15);
      ctx.globalAlpha = Math.max(0, baseAlpha * fade);
      const dx = Math.round(Math.sin(wy * 0.23 + time * 2.8) * (1.0 + (wy / pondH) * 2.5));
      ctx.drawImage(this.northBuf, 0, srcY, VIEW_W, 2, dx, WATER_Y + wy, VIEW_W, 2);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = rgb(pal.waterBot, pal.isNight ? 0.28 : 0.18);
    ctx.fillRect(0, WATER_Y, VIEW_W, pondH);

    // Horizon waterline sparkle + drifting misty water ribbons
    px(ctx, 0, WATER_Y, VIEW_W, 1, 'rgba(218, 232, 230, 0.30)');
    const mShift = Math.sin(time * 0.24) * 32;
    ctx.fillStyle = pal.isNight ? `rgba(116, 152, 166, ${(pal.mistAlpha * 0.55).toFixed(3)})` : `rgba(236, 236, 224, ${(pal.mistAlpha * 0.55).toFixed(3)})`;
    ctx.fillRect(Math.round(30 + mShift), WATER_Y - 7, 175, 5);
    ctx.fillRect(Math.round(280 - mShift), WATER_Y - 5, 200, 4);
    ctx.fillRect(Math.round(490 + mShift * 0.6), WATER_Y - 8, 130, 5);

    // Shimmering vertical lantern reflection streaks
    if (pal.lanternPower > 0.28) {
      [STONE_LANTERN_POS.x, 312, 458, 604].forEach(lx => {
        for (let dy = 6; dy < 88; dy += 3) {
          const sx = lx + Math.round(Math.sin(dy * 0.22 + time * 3.4 + lx) * 3.2);
          const sw = Math.max(2, Math.round(12 * (1 - dy / 106)));
          const pulse = 0.72 + Math.sin(time * 4 + dy * 0.3 + lx) * 0.28;
          ctx.fillStyle = `rgba(255, 198, 92, ${(pal.lanternPower * (0.28 - dy / 340) * pulse).toFixed(3)})`;
          ctx.fillRect(sx - Math.floor(sw / 2), WATER_Y + dy, sw, 1);
        }
      });
    }

    // Underwater live pond fish!
    for (const f of st.save.pondFish) {
      const meta = CATCH_TABLE.find(c => c.id === f.id) ?? CATCH_TABLE[0];
      const fx = Math.round(f.x);
      const fy = Math.round(f.y + Math.sin(time * 2.3 + f.phase) * 1.5);
      const dir = f.vx >= 0 ? 1 : -1;
      ctx.globalAlpha = 0.82;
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
    // Arched bridge connecting pier and pavilion
    px(ctx, BRIDGE_RECT.x, BRIDGE_RECT.y, BRIDGE_RECT.w, BRIDGE_RECT.h, rgb(pal.woodTop));
    px(ctx, BRIDGE_RECT.x, BRIDGE_RECT.y + BRIDGE_RECT.h, BRIDGE_RECT.w, 6, rgb(pal.woodDark));
    for (let bx = BRIDGE_RECT.x + 8; bx < BRIDGE_RECT.x + BRIDGE_RECT.w; bx += 10) {
      px(ctx, bx, BRIDGE_RECT.y, 1, BRIDGE_RECT.h, rgb(pal.woodDark));
    }

    // Fishing pier projecting south
    px(ctx, PIER_RECT.x, PIER_RECT.y, PIER_RECT.w, PIER_RECT.h, rgb(pal.woodTop));
    for (let py = PIER_RECT.y + 8; py < PIER_RECT.y + PIER_RECT.h; py += 8) {
      px(ctx, PIER_RECT.x, py, PIER_RECT.w, 1, rgb(pal.woodDark));
    }
    px(ctx, PIER_RECT.x, PIER_RECT.y + PIER_RECT.h, PIER_RECT.w, 10, rgb(pal.woodSide));
    [PIER_RECT.x + 8, PIER_RECT.x + 56, PIER_RECT.x + PIER_RECT.w - 14].forEach(pxX => {
      px(ctx, pxX, PIER_RECT.y + PIER_RECT.h + 4, 6, 12, rgb(pal.woodDark));
    });

    // Pier optional fish creel
    if (save.anchors.pier_jar) {
      px(ctx, 126, 206, 14, 12, '#694e31');
      px(ctx, 128, 208, 10, 8, '#9b7646');
      px(ctx, 128, 206, 10, 2, '#c2985d');
    }

    // Optional cat cushion + sleeping pier ginger cat
    if (save.anchors.pier_cushion) {
      px(ctx, PIER_CAT_POS.x - 14, PIER_CAT_POS.y - 4, 28, 10, '#854236');
      px(ctx, PIER_CAT_POS.x - 12, PIER_CAT_POS.y - 2, 24, 6, '#b85c48');
    }
    const purr = st.catPurrTimer > 0 ? Math.sin(time * 22) * 0.6 : 0;
    const cy = PIER_CAT_POS.y - 4 + purr;
    px(ctx, PIER_CAT_POS.x - 7, cy, 14, 9, '#332018');
    px(ctx, PIER_CAT_POS.x - 6, cy + 1, 12, 7, '#d98a4a');
    px(ctx, PIER_CAT_POS.x - 5, cy + 3, 5, 3, '#f2ddc0');
    px(ctx, PIER_CAT_POS.x - 7, cy - 2, 3, 2, '#d98a4a');
    px(ctx, PIER_CAT_POS.x - 1, cy - 2, 3, 2, '#d98a4a');
    if (st.catPurrTimer > 0) {
      const hy = cy - 10 - (2 - st.catPurrTimer) * 3;
      px(ctx, PIER_CAT_POS.x - 2, hy, 2, 2, '#e36b5b');
      px(ctx, PIER_CAT_POS.x + 1, hy, 2, 2, '#e36b5b');
      px(ctx, PIER_CAT_POS.x - 1, hy + 2, 3, 2, '#e36b5b');
    }
  }

  private renderPondSurfaceProps(ctx: CanvasRenderingContext2D, st: RenderState): void {
    const { pal, save, time } = st;

    // Classic lotus pads
    [
      { x: 64, y: 260, fl: true },
      { x: 96, y: 316, fl: false },
      { x: 344, y: 268, fl: true },
      { x: 486, y: 312, fl: true },
      { x: 582, y: 256, fl: false },
      { x: 598, y: 320, fl: true }
    ].forEach((lp, i) => {
      const by = Math.round(lp.y + Math.sin(time * 1.2 + i) * 0.9);
      px(ctx, lp.x - 12, by - 3, 24, 7, '#22443b');
      px(ctx, lp.x - 10, by - 5, 20, 9, '#3d6e5d');
      if (lp.fl) {
        px(ctx, lp.x - 4, by - 6, 8, 5, '#ebb0b8');
        px(ctx, lp.x - 2, by - 5, 4, 2, '#f7d66b');
      }
    });

    // Twin White Lotus unlocked permanently when Frog seal completes!
    if (save.seals.seal_frog) {
      const lx = 58;
      const ly = 238 + Math.sin(time * 1.3) * 0.8;
      px(ctx, lx - 14, ly - 3, 28, 7, '#2d5c4e');
      px(ctx, lx - 9, ly - 8, 7, 5, '#f2f7f4');
      px(ctx, lx + 2, ly - 9, 7, 5, '#f2f7f4');
      px(ctx, lx - 7, ly - 6, 3, 2, '#f2ca52');
      px(ctx, lx + 4, ly - 7, 3, 2, '#f2ca52');
      drawDitherGlow(ctx, lx, ly - 6, 20, '#d8f5ec', 0.45, 0.24);
    }

    // Pond anchor items (lotus lanterns & extra lotus cluster)
    for (const a of DECOR_ANCHORS) {
      if (!save.anchors[a.id] || a.zone !== 'pond') continue;
      if (a.itemId === 'lotus_lantern') {
        const fy = Math.round(a.y + Math.sin(time * 1.5 + a.x) * 1.1);
        px(ctx, a.x - 6, fy + 1, 12, 3, '#3d6658');
        px(ctx, a.x - 4, fy - 3, 8, 4, '#f5b8bd');
        px(ctx, a.x - 3, fy - 5, 6, 4, '#ffcf6b');
        px(ctx, a.x - 1, fy - 4, 2, 3, '#fff6d6');
        drawDitherGlow(ctx, a.x, fy - 2, 22, '#ffc25c', pal.lanternPower * 0.45 + 0.16, 0.28);
      } else if (a.itemId === 'twin_lotus') {
        px(ctx, a.x - 14, a.y - 3, 28, 7, '#285245');
        px(ctx, a.x - 8, a.y - 7, 7, 5, '#f4e8ec');
        px(ctx, a.x + 2, a.y - 6, 7, 5, '#e8b6be');
      }
    }

    // Giant Dawn Finale Twin-Lotus Lantern during ending cutscene!
    if (st.endingMode.active && st.endingMode.grandLanternProgress > 0) {
      const p = st.endingMode.grandLanternProgress;
      const gx = 320 + p * 60;
      const gy = 264 + p * 26 + Math.sin(time * 1.8) * 1.4;
      px(ctx, gx - 14, gy + 2, 28, 6, '#366153');
      px(ctx, gx - 10, gy - 5, 20, 8, '#f5c2c6');
      px(ctx, gx - 7, gy - 10, 14, 7, '#ffd26b');
      px(ctx, gx - 3, gy - 8, 6, 5, '#fff8e0');
      drawDitherGlow(ctx, gx, gy - 3, 46, '#ffd278', 0.85, 0.34);
    }

    // Expanding elliptical pixel ripples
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

  private drawStoneLantern(c: CanvasRenderingContext2D, x: number, y: number, st: RenderState): void {
    const { pal, time, lanternFlare } = st;
    px(c, x - 8, y - 4, 16, 6, rgb(pal.stoneEdge));
    px(c, x - 4, y - 16, 8, 12, rgb(pal.stoneA));
    px(c, x - 6, y - 24, 12, 8, rgb(pal.roofDark));
    const flick = 0.88 + Math.sin(time * 7.2) * 0.1 + lanternFlare * 0.5;
    px(c, x - 4, y - 22, 8, 5, '#f5a942');
    px(c, x - 2, y - 21, 4, 3, '#fff0ba');
    px(c, x - 10, y - 28, 20, 4, rgb(pal.stoneB));
    px(c, x - 6, y - 31, 12, 3, rgb(pal.stoneA));
    drawDitherGlow(c, x, y - 20, Math.round(34 + lanternFlare * 16), '#ffbe55', pal.lanternPower * 0.55 * flick, 0.28);
  }

  private drawTeaTable(c: CanvasRenderingContext2D, x: number, y: number, st: RenderState): void {
    px(c, x - 28, y - 10, 56, 22, '#593624');
    px(c, x - 27, y - 12, 54, 19, '#8c5a3e');
    // Teapot (upgrades visually to purple-clay zisha!)
    px(c, x - 5, y - 9, 10, 7, st.save.upgrades.zisha_pot ? '#8c3c30' : '#c6d6cf');
    px(c, x - 2, y - 11, 4, 2, '#eee2cc');
    px(c, x - 16, y - 4, 5, 4, '#ecefe9');
    px(c, x + 12, y - 4, 5, 4, '#ecefe9');
    // Optional sweet plate (桂花茶点盘)
    if (st.save.anchors.pav_sweets) {
      px(c, x - 10, y + 1, 20, 4, '#d9cfc0');
      px(c, x - 6, y - 1, 4, 3, '#e8b858');
      px(c, x + 2, y - 1, 4, 3, '#e0c784');
    }
  }

  private drawBrazier(c: CanvasRenderingContext2D, x: number, y: number, st: RenderState): void {
    const lit = Boolean(st.save.seals.seal_tanuki);
    px(c, x - 12, y - 8, 24, 16, '#363434');
    px(c, x - 8, y - 5, 16, 6, (lit || Math.sin(st.time * 7) > 0) ? '#ff9940' : '#d6522d');
    px(c, x - 7, y - 16, 14, 10, st.save.upgrades.zisha_pot ? '#8c3b30' : '#4a3a35');
    if (lit) drawDitherGlow(c, x, y - 4, 26, '#ff9940', 0.48, 0.24);
  }

  private drawAnchorItem(c: CanvasRenderingContext2D, id: string, x: number, y: number, st: RenderState): void {
    if (id === 'yard_pine') {
      px(c, x - 10, y - 6, 20, 8, '#6b5344');
      px(c, x - 3, y - 18, 6, 12, '#3b2820');
      px(c, x - 14, y - 26, 24, 9, '#2f5748');
      px(c, x - 8, y - 32, 16, 7, '#467a63');
    } else if (id === 'yard_lantern') {
      px(c, x - 6, y - 14, 12, 14, rgb(st.pal.stoneA));
      px(c, x - 3, y - 11, 6, 5, '#f5a942');
      drawDitherGlow(c, x, y - 9, 24, '#ffbe55', st.pal.lanternPower * 0.52, 0.26);
    } else if (id === 'yard_bamboo') {
      px(c, x - 16, y - 26, 32, 26, '#486b5c');
      for (let bx = x - 12; bx < x + 14; bx += 6) px(c, bx, y - 26, 2, 26, '#2b473c');
    } else if (id === 'pav_scroll_lamp') {
      px(c, x - 6, y - 22, 12, 22, '#63432e');
      px(c, x - 4, y - 19, 8, 13, '#ffe29c');
      drawDitherGlow(c, x, y - 12, 34, '#ffbe55', st.pal.lanternPower * 0.58, 0.28);
    } else if (id === 'pav_incense') {
      px(c, x - 7, y - 9, 14, 9, '#5e8c84');
      px(c, x - 4, y - 11, 8, 2, '#99c4bc');
    }
  }

  private drawPlayer(c: CanvasRenderingContext2D, st: RenderState): void {
    const p = st.player;
    const bob = p.moving ? Math.round(Math.sin(p.walkT) * 1.6) : Math.round(Math.sin(st.time * 2.2) * 0.6);
    // Soft ground shadow
    c.fillStyle = 'rgba(0,0,0,0.34)';
    c.fillRect(Math.round(p.x - 10), Math.round(p.y - 3), 20, 5);

    const drew = st.atlas.drawCharacter(
      c,
      'keeper',
      p.x,
      p.y,
      p.anim,
      p.anim === 'toast_tea' ? p.toastFrame : 0,
      p.facing < 0,
      bob
    );
    if (!drew) {
      // Fallback procedural pixel keeper if image unavailable
      px(c, p.x - 7, p.y - 26 + bob, 14, 24, '#99362F');
      px(c, p.x - 6, p.y - 30 + bob, 12, 8, '#efe6d5');
    }

    // Handheld warm lantern lighting wet bluestones!
    const lx = p.x + p.facing * 12;
    const ly = p.y - 14 + bob;
    if (p.anim !== 'toast_tea') {
      px(c, lx - 2, ly, 5, 6, '#f5a942');
      px(c, lx - 1, ly + 1, 3, 4, '#fff2c4');
      drawDitherGlow(c, lx, ly + 3, 28, '#ffbe55', st.pal.lanternPower * 0.46, 0.25);
    }
  }

  private drawGuest(c: CanvasRenderingContext2D, g: ActiveGuest, st: RenderState): void {
    const bob = Math.round(Math.sin(st.time * 2.4 + g.x) * 0.6);
    c.fillStyle = 'rgba(0,0,0,0.32)';
    c.fillRect(Math.round(g.x - 10), Math.round(g.y - 3), 20, 5);

    const anim: 'idle' | 'toast_tea' = g.state === 'toasting' || g.state === 'sipping' ? 'toast_tea' : 'idle';
    const flip = g.seatIdx === 1 && anim === 'toast_tea' ? true : g.facing < 0;
    st.atlas.drawCharacter(c, g.id as CharacterId, g.x, g.y, anim, g.animFrame, flip, bob);

    // Outdoor red oil-paper umbrella for Ginger Cat in rain!
    if (g.id === 'cat' && st.rainIntensity > 0.15 && (g.state === 'arriving' || g.state === 'leaving')) {
      px(c, g.x + 8, g.y - 44, 2, 24, '#473022');
      px(c, g.x - 6, g.y - 46, 28, 3, '#a03830');
      px(c, g.x - 2, g.y - 49, 20, 3, '#c84a3b');
    }

    // Teacup request bubble while waiting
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

  private drawBoat(c: CanvasRenderingContext2D, bx: number, by: number, st: RenderState): void {
    const yy = by + Math.round(Math.sin(st.time * 2.1) * 1.1);
    px(c, bx - 32, yy, 68, 8, '#4c2f25');
    px(c, bx - 38, yy - 3, 78, 4, '#6b4233');
    px(c, bx - 42, yy - 6, 6, 5, '#7c4d3b');
    px(c, bx - 16, yy - 18, 34, 16, '#262b30');
    px(c, bx - 12, yy - 21, 26, 4, '#3c464f');
    px(c, bx - 38, yy - 12, 2, 8, '#362118');
    px(c, bx - 40, yy - 16, 6, 7, '#f2a541');
    drawDitherGlow(c, bx - 37, yy - 12, 28, '#ffbe55', st.pal.lanternPower * 0.52, 0.28);
  }

  private renderAtmosphere(ctx: CanvasRenderingContext2D, st: RenderState): void {
    const { pal, rainIntensity, time } = st;
    for (const pt of st.particles) {
      const a = Math.max(0, pt.life / pt.maxLife);
      ctx.globalAlpha = pt.kind === 'steam' ? a * 0.52 : a;
      px(ctx, pt.x, pt.y, pt.size, pt.size, pt.color);
      ctx.globalAlpha = 1;
    }

    if (pal.fireflies > 0.05) {
      for (let i = 0; i < 16; i++) {
        const fx = 120 + ((i * 73) % 480) + Math.sin(time * 0.8 + i) * 18;
        const fy = 110 + ((i * 37) % 180) + Math.cos(time * 1.1 + i * 1.4) * 12;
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
