import type { GameSave, MoodKey } from '../core/save.ts';
import { CATCH_TABLE } from './data.ts';
import type { CatchItem } from './data.ts';

export type FishingPhase = 'idle' | 'casting' | 'waiting' | 'bite' | 'reeling';

export interface FishingState {
  phase: FishingPhase;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  bobX: number;
  bobY: number;
  castT: number;
  timer: number;
  reelPos: number;
  zonePos: number;
  zoneVel: number;
  progress: number;
  holding: boolean;
  rodBend: number;
}

export function createFishingState(): FishingState {
  return {
    phase: 'idle',
    startX: 172,
    startY: 238,
    targetX: 256,
    targetY: 288,
    bobX: 256,
    bobY: 288,
    castT: 0,
    timer: 0,
    reelPos: 0.45,
    zonePos: 0.45,
    zoneVel: 0.3,
    progress: 0.35,
    holding: false,
    rodBend: 0
  };
}

export function getCatchPoolForMood(mood: MoodKey): CatchItem[] {
  return CATCH_TABLE.filter(item => {
    if (item.mood === 'all') return true;
    if (item.mood === 'night') return mood === 'rainy_night';
    if (item.mood === 'dawn') return mood === 'dawn_mist';
    if (item.mood === 'dusk') return mood === 'dusk_glow';
    if (item.mood === 'day') return mood === 'celadon_day';
    return true;
  });
}

export function rollCatch(mood: MoodKey, save: GameSave, rng = Math.random): CatchItem {
  const pool = getCatchPoolForMood(mood);
  const rodBonus = save.upgrades.ebony_rod ? 1.55 : 1.0;

  // Gently boost undiscovered keepsakes so players naturally discover the story letter!
  const weights = pool.map(it => {
    if (it.kind === 'keepsake' && (save.codex[it.id] ?? 0) === 0) {
      return 2.2 * rodBonus;
    }
    if (it.rarity === 1) return 4.0;
    if (it.rarity === 2) return 2.5 * rodBonus;
    return 1.3 * rodBonus;
  });

  const total = weights.reduce((a, b) => a + b, 0);
  let r = rng() * total;
  for (let i = 0; i < pool.length; i++) {
    r -= weights[i];
    if (r <= 0) return pool[i];
  }
  return pool[0];
}
