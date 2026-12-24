export type CharacterId = 'keeper' | 'cat' | 'frog' | 'scholar' | 'fox' | 'tanuki';
export type MoodKey = 'rainy_night' | 'dawn_mist' | 'celadon_day' | 'dusk_glow';
export type MoodSetting = 'follow' | MoodKey;

export interface PondFish {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
}

export interface NoteEntry {
  speaker: string;
  text: string;
  mood: string;
}

export interface GameSave {
  version: number;
  coins: number;
  served: number;
  pondFish: PondFish[];
  ingredients: Record<string, number>;
  codex: Record<string, number>;
  anchors: Record<string, string>; // anchorId -> itemId
  upgrades: Record<string, boolean>;
  seals: Record<string, boolean>;
  notes: NoteEntry[];
  toastPairsSeen: Record<string, boolean>;
  moodSetting: MoodSetting;
  endingSeen: boolean;
  tanukiPerfectStreak: number;
  hasBrewedDawnTea: boolean;
}

const SAVE_KEY = 'rainy_tea_pavilion_v1';

export function createDefaultSave(): GameSave {
  return {
    version: 1,
    coins: 36,
    served: 0,
    pondFish: [
      { id: 'cinnabar_koi', x: 170, y: 278, vx: 14, vy: 2, phase: 0.4 },
      { id: 'jade_carp', x: 320, y: 312, vx: -11, vy: -1.5, phase: 2.1 },
      { id: 'ink_goldfish', x: 468, y: 292, vx: 10, vy: 1.2, phase: 4.0 },
      { id: 'lantern_fish', x: 256, y: 330, vx: -8, vy: 1, phase: 1.3 }
    ],
    ingredients: {
      lotus_heart: 1,
      moon_osmanthus: 0,
      aged_puerh: 0,
      old_cup: 0,
      drift_letter: 0
    },
    codex: {
      cinnabar_koi: 1,
      jade_carp: 1,
      ink_goldfish: 1
    },
    anchors: {
      pond_lantern_w: 'lotus_lantern'
    },
    upgrades: {
      ebony_rod: false,
      zisha_pot: false
    },
    seals: {},
    notes: [
      {
        speaker: '渡口初夜',
        text: '连绵的雨把远山与渡口隔开。灯还亮着，不妨先为避雨的人温一盏茶。',
        mood: '墨蓝雨夜'
      }
    ],
    toastPairsSeen: {},
    moodSetting: 'follow',
    endingSeen: false,
    tanukiPerfectStreak: 0,
    hasBrewedDawnTea: false
  };
}

export function loadSave(raw?: string | null): GameSave {
  const base = createDefaultSave();
  try {
    const str = raw !== undefined ? raw : localStorage.getItem(SAVE_KEY);
    if (!str) return base;
    const parsed = JSON.parse(str) as Partial<GameSave>;
    if (!parsed || typeof parsed !== 'object') return base;
    return {
      ...base,
      ...parsed,
      ingredients: { ...base.ingredients, ...(parsed.ingredients ?? {}) },
      codex: { ...base.codex, ...(parsed.codex ?? {}) },
      anchors: { ...base.anchors, ...(parsed.anchors ?? {}) },
      upgrades: { ...base.upgrades, ...(parsed.upgrades ?? {}) },
      seals: { ...base.seals, ...(parsed.seals ?? {}) },
      toastPairsSeen: { ...base.toastPairsSeen, ...(parsed.toastPairsSeen ?? {}) },
      notes: Array.isArray(parsed.notes) && parsed.notes.length > 0 ? parsed.notes.slice(0, 18) : base.notes,
      pondFish: Array.isArray(parsed.pondFish) && parsed.pondFish.length > 0 ? parsed.pondFish : base.pondFish
    };
  } catch {
    return base;
  }
}

export function persistSave(save: GameSave): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota or private sandbox errors gracefully.
  }
}
