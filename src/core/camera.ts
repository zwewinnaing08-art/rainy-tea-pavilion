import { VIEW_W, VIEW_H } from './pixelCanvas.ts';

export interface CameraTarget {
  x: number;
  y: number;
}

/** Integer-snapped smooth damping camera with optional cutscene override. */
export class PixelCamera {
  x = 0;
  y = 0;
  override: CameraTarget | null = null;
  readonly worldW: number;
  readonly worldH: number;

  constructor(worldW: number, worldH: number) {
    this.worldW = worldW;
    this.worldH = worldH;
  }

  private clamp(val: number, max: number): number {
    if (max <= 0) return 0;
    return Math.max(0, Math.min(max, val));
  }

  update(targetX: number, targetY: number, dt: number): void {
    const goal = this.override ?? { x: targetX, y: targetY };
    const desiredX = this.clamp(goal.x - VIEW_W / 2, this.worldW - VIEW_W);
    const desiredY = this.clamp(goal.y - VIEW_H / 2, this.worldH - VIEW_H);
    const ease = 1 - Math.exp(-dt * 4.5);
    this.x += (desiredX - this.x) * ease;
    this.y += (desiredY - this.y) * ease;
  }

  get ix(): number {
    return Math.round(this.x);
  }

  get iy(): number {
    return Math.round(this.y);
  }
}
