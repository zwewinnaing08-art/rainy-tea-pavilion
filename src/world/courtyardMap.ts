/** 640x360 crisp 3/4 oblique courtyard geometry, walkability mask, and 14 poetic anchors. */
export const WORLD_W = 640;
export const WORLD_H = 360;
export const WATER_Y = 216;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const PAVILION_DECK: Rect = { x: 318, y: 108, w: 280, h: 104 };
export const PAVILION_ROOF_TRIGGER: Rect = { x: 306, y: 102, w: 298, h: 104 };
export const PIER_RECT: Rect = { x: 118, y: 204, w: 116, h: 60 };
export const BRIDGE_RECT: Rect = { x: 224, y: 186, w: 114, h: 32 };
export const COURTYARD_RECT: Rect = { x: 40, y: 118, w: 298, h: 92 };

export const SEATS = [
  { x: 396, y: 170, matColor: '#7a3c32', label: '西席' },
  { x: 492, y: 170, matColor: '#3a5d58', label: '东席' }
] as const;

export const TABLE_POS = { x: 444, y: 168 };
export const STOVE_POS = { x: 540, y: 158 };
export const SCROLL_POS = { x: 444, y: 108 }; // Interior hanging blank ink-wash scroll
export const PIER_CAT_POS = { x: 206, y: 220 };
export const STONE_LANTERN_POS = { x: 274, y: 184 };
export const CAST_STAND_POS = { x: 172, y: 252 };

/** Walkable 3/4 oblique mask (checks bluestone terrace, pavilion floor, bridge, fishing pier). */
export function isWalkable(x: number, y: number): boolean {
  // West bluestone courtyard
  if (x >= COURTYARD_RECT.x && x <= COURTYARD_RECT.x + COURTYARD_RECT.w &&
      y >= COURTYARD_RECT.y && y <= COURTYARD_RECT.y + COURTYARD_RECT.h) {
    return true;
  }
  // Pavilion interior floor (leaving tiny margin around low table)
  if (x >= PAVILION_DECK.x + 8 && x <= PAVILION_DECK.x + PAVILION_DECK.w - 10 &&
      y >= PAVILION_DECK.y + 18 && y <= PAVILION_DECK.y + PAVILION_DECK.h - 4) {
    const nearTable = x > TABLE_POS.x - 28 && x < TABLE_POS.x + 28 && y > TABLE_POS.y - 16 && y < TABLE_POS.y + 12;
    return !nearTable;
  }
  // Arched wooden bridge
  if (x >= BRIDGE_RECT.x && x <= BRIDGE_RECT.x + BRIDGE_RECT.w &&
      y >= BRIDGE_RECT.y && y <= BRIDGE_RECT.y + BRIDGE_RECT.h) {
    return true;
  }
  // Fishing pier projecting over pond
  if (x >= PIER_RECT.x + 4 && x <= PIER_RECT.x + PIER_RECT.w - 4 &&
      y >= PIER_RECT.y && y <= PIER_RECT.y + PIER_RECT.h - 4) {
    return true;
  }
  return false;
}

export function isWaterCastable(x: number, y: number): boolean {
  if (y < WATER_Y + 12 || y > WORLD_H - 12 || x < 18 || x > WORLD_W - 18) return false;
  // Exclude wooden pier footprint
  if (x >= PIER_RECT.x - 4 && x <= PIER_RECT.x + PIER_RECT.w + 4 && y <= PIER_RECT.y + PIER_RECT.h + 6) {
    return false;
  }
  return true;
}

export function isInsidePavilion(x: number, y: number): boolean {
  return x >= PAVILION_ROOF_TRIGGER.x && x <= PAVILION_ROOF_TRIGGER.x + PAVILION_ROOF_TRIGGER.w &&
         y >= PAVILION_ROOF_TRIGGER.y && y <= PAVILION_ROOF_TRIGGER.y + PAVILION_ROOF_TRIGGER.h;
}

/** Simple grid reachability helper used by automated tests and navigation. */
export function canReach(ax: number, ay: number, bx: number, by: number, step = 12): boolean {
  const sx = Math.round(ax / step);
  const sy = Math.round(ay / step);
  const tx = Math.round(bx / step);
  const ty = Math.round(by / step);
  const maxX = Math.ceil(WORLD_W / step);
  const maxY = Math.ceil(WORLD_H / step);
  const seen = new Set<string>();
  const q: [number, number][] = [[sx, sy]];
  seen.add(`${sx},${sy}`);
  while (q.length > 0) {
    const [cx, cy] = q.shift()!;
    if (Math.abs(cx - tx) <= 1 && Math.abs(cy - ty) <= 1) return true;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx > maxX || ny > maxY) continue;
      const key = `${nx},${ny}`;
      if (seen.has(key)) continue;
      if (!isWalkable(nx * step, ny * step)) continue;
      seen.add(key);
      q.push([nx, ny]);
    }
  }
  return false;
}
