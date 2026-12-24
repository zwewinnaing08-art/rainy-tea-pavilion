import type { CharacterId } from '../core/save.ts';

export interface AnimDef {
  col: number;
  frames: number;
}

export interface CastMetaEntry {
  row: number;
  idle: AnimDef;
  toast_tea: AnimDef;
}

export interface CastMeta {
  cell: number;
  footY: number;
  fps: number;
  characters: Record<CharacterId, CastMetaEntry>;
}

/**
 * Dual-track SpriteAtlas compatible with our extracted cast_sheet.png AND
 * future nb3-pixel-character-craft per-character walk packs.
 */
export class SpriteAtlas {
  private sheet: HTMLImageElement | null = null;
  private meta: CastMeta | null = null;
  ready = false;

  async load(): Promise<void> {
    try {
      const [metaRes, img] = await Promise.all([
        fetch('./sprites/cast_meta.json'),
        new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('Failed to load cast_sheet.png'));
          el.src = './sprites/cast_sheet.png';
        })
      ]);
      if (!metaRes.ok) throw new Error('Failed to load cast_meta.json');
      this.meta = (await metaRes.json()) as CastMeta;
      this.sheet = img;
      this.ready = true;
    } catch {
      this.ready = false;
    }
  }

  /** Draw a character anchored cleanly at foot center (x, footY). */
  drawCharacter(
    ctx: CanvasRenderingContext2D,
    id: CharacterId,
    x: number,
    footY: number,
    anim: 'idle' | 'toast_tea',
    frameIdx: number,
    flipX = false,
    bobY = 0
  ): boolean {
    if (!this.ready || !this.sheet || !this.meta) return false;
    const entry = this.meta.characters[id];
    if (!entry) return false;
    const cell = this.meta.cell;
    const anchorY = this.meta.footY;
    const def = entry[anim];
    const col = def.col + (Math.floor(frameIdx) % def.frames);
    const sx = col * cell;
    const sy = entry.row * cell;
    const dx = Math.round(x);
    const dy = Math.round(footY - anchorY + bobY);

    ctx.save();
    if (flipX) {
      ctx.translate(dx, dy);
      ctx.scale(-1, 1);
      ctx.drawImage(this.sheet, sx, sy, cell, cell, -cell / 2, 0, cell, cell);
    } else {
      ctx.drawImage(this.sheet, sx, sy, cell, cell, Math.round(dx - cell / 2), dy, cell, cell);
    }
    ctx.restore();
    return true;
  }

  /** Draw a cropped crisp pixel portrait onto a small HUD canvas (dialogue bar / tea tray). */
  drawPortrait(
    ctx: CanvasRenderingContext2D,
    id: CharacterId,
    anim: 'idle' | 'toast_tea' = 'idle',
    frameIdx = 0
  ): boolean {
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    if (!this.ready || !this.sheet || !this.meta) return false;
    const entry = this.meta.characters[id];
    if (!entry) return false;
    const cell = this.meta.cell;
    const def = entry[anim];
    const col = def.col + (Math.floor(frameIdx) % def.frames);
    ctx.imageSmoothingEnabled = false;
    // Focus gently on head & shoulders from the 48x48 sprite cell
    ctx.drawImage(this.sheet, col * cell + 6, entry.row * cell + 2, 36, 36, 0, 0, ctx.canvas.width, ctx.canvas.height);
    return true;
  }

  /** Helper returning the cell size for shadow/bubble offset calculations. */
  get cellSize(): number {
    return this.meta?.cell ?? 48;
  }
}
