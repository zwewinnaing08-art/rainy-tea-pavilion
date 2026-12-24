import type { GameSave, MoodKey } from '../core/save.ts';
import { SCROLL_SEALS } from './data.ts';
import type { GuestId } from './data.ts';

export function countSeals(save: GameSave): number {
  return SCROLL_SEALS.filter(s => Boolean(save.seals[s.id])).length;
}

/**
 * Rain gently thins out as the hidden scroll fills up (1.0 -> 0.16),
 * letting the player feel "the rain is slowly clearing" without a quest bar.
 */
export function getRainAttenuation(save: GameSave): number {
  if (save.endingSeen) return 0.0;
  const n = countSeals(save);
  return Math.max(0.16, 1.0 - n * 0.13);
}

export interface ServeEvent {
  guestId: GuestId;
  teaId: string;
  mood: MoodKey;
  isPerfect: boolean;
}

/** Evaluate silent scroll seal unlocks after serving tea; returns newly unlocked seal IDs. */
export function evaluateServeSeals(save: GameSave, ev: ServeEvent): string[] {
  const unlocked: string[] = [];
  const grant = (id: string) => {
    if (!save.seals[id]) {
      save.seals[id] = true;
      unlocked.push(id);
    }
  };

  if (ev.guestId === 'cat' && (ev.teaId === 'lotus_dew' || (ev.mood === 'rainy_night' && ev.isPerfect))) {
    grant('seal_cat');
  }
  if (ev.guestId === 'frog' && ev.mood === 'dawn_mist') {
    grant('seal_frog');
  }
  if (ev.guestId === 'scholar' && ev.mood === 'rainy_night' && ev.teaId === 'charcoal_puerh') {
    grant('seal_scholar');
  }
  if (ev.guestId === 'fox' && ev.mood === 'dusk_glow' && ev.teaId === 'osmanthus_moon') {
    grant('seal_fox');
  }
  if (ev.guestId === 'tanuki') {
    if (ev.isPerfect) {
      save.tanukiPerfectStreak += 1;
      if (save.tanukiPerfectStreak >= 2) grant('seal_tanuki');
    } else {
      save.tanukiPerfectStreak = 0;
    }
  }
  if (ev.teaId === 'dawn_tea') {
    save.hasBrewedDawnTea = true;
  }

  return unlocked;
}

/** Check keepsake seal after fishing up old_cup & drift_letter. */
export function evaluateKeepsakeSeal(save: GameSave): string | null {
  if ((save.codex['old_cup'] ?? 0) > 0 && (save.codex['drift_letter'] ?? 0) > 0 && !save.seals['seal_letter']) {
    save.seals['seal_letter'] = true;
    return 'seal_letter';
  }
  return null;
}

export function shouldUnlockDawnTea(save: GameSave): boolean {
  return countSeals(save) >= 5;
}

export function shouldTriggerEnding(save: GameSave, justBrewedTeaId: string): boolean {
  return !save.endingSeen && justBrewedTeaId === 'dawn_tea' && countSeals(save) >= 5;
}
