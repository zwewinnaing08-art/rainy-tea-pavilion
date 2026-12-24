import type { MoodKey } from '../core/save.ts';

export interface MoodPreset3D {
  key: MoodKey;
  label: string;
  bg: number;
  fog: number;
  fogDensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiInt: number;
  sunCol: number;
  sunInt: number;
  sunPos: [number, number, number];
  waterShallow: number;
  waterDeep: number;
  skyReflect: number;
  foam: number;
  lanternLight: number;
  emissive: number;
  rainBase: number;
  fireflies: number;
  outlineHex: number;
}

export const MOOD_PRESETS_3D: Record<MoodKey, MoodPreset3D> = {
  celadon_day: {
    key: 'celadon_day',
    label: '青瓷晴昼',
    bg: 0x9cd3ee,
    fog: 0x9cd3ee,
    fogDensity: 0.015,
    hemiSky: 0xdff5ff,
    hemiGround: 0x5c8043,
    hemiInt: 0.94,
    sunCol: 0xfff5d8,
    sunInt: 2.08,
    sunPos: [9, 14, 7],
    waterShallow: 0x62bddb,
    waterDeep: 0x266396,
    skyReflect: 0xe6f6ff,
    foam: 0xf4fcff,
    lanternLight: 0.0,
    emissive: 0.14,
    rainBase: 0.0,
    fireflies: 0.0,
    outlineHex: 0x203528
  },
  dawn_mist: {
    key: 'dawn_mist',
    label: '宣纸晨雾',
    bg: 0xcfdcd6,
    fog: 0xd7e2dc,
    fogDensity: 0.022,
    hemiSky: 0xeef5ee,
    hemiGround: 0x6e8575,
    hemiInt: 0.88,
    sunCol: 0xfdf2d9,
    sunInt: 1.45,
    sunPos: [11, 8.5, -5],
    waterShallow: 0x89bdb8,
    waterDeep: 0x456e75,
    skyReflect: 0xeff5ef,
    foam: 0xf4faf7,
    lanternLight: 1.8,
    emissive: 0.45,
    rainBase: 0.0,
    fireflies: 0.25,
    outlineHex: 0x354742
  },
  dusk_glow: {
    key: 'dusk_glow',
    label: '胭脂暮霞',
    bg: 0xc98a78,
    fog: 0xc68b7a,
    fogDensity: 0.018,
    hemiSky: 0xf7bfa0,
    hemiGround: 0x453b4a,
    hemiInt: 0.68,
    sunCol: 0xffb36c,
    sunInt: 1.55,
    sunPos: [-11, 6.5, 9],
    waterShallow: 0x6a9cb8,
    waterDeep: 0x354d75,
    skyReflect: 0xffc79e,
    foam: 0xffe8d8,
    lanternLight: 5.8,
    emissive: 1.18,
    rainBase: 0.0,
    fireflies: 0.55,
    outlineHex: 0x382830
  },
  rainy_night: {
    key: 'rainy_night',
    label: '墨蓝雨夜',
    bg: 0x162436,
    fog: 0x182738,
    fogDensity: 0.025,
    hemiSky: 0x466382,
    hemiGround: 0x142026,
    hemiInt: 0.48,
    sunCol: 0x8bb0d6,
    sunInt: 0.62,
    sunPos: [-8, 13, 6],
    waterShallow: 0x244a5e,
    waterDeep: 0x102230,
    skyReflect: 0x3b5873,
    foam: 0xaad0de,
    lanternLight: 10.5,
    emissive: 1.75,
    rainBase: 1.0,
    fireflies: 0.92,
    outlineHex: 0x101c28
  }
};

/** World positions for the 2 unobstructed veranda seats in the rotated tea pavilion. */
export const VERANDA_SEATS_3D = [
  { x: -4.97, y: 1.09, z: -1.65, flipX: false }, // open left bay
  { x: -3.58, y: 1.09, z: -1.10, flipX: true }   // open center bay
] as const;

export const PAVILION_WORLD_POS = { x: -3.35, y: 0.72, z: -2.35, interactX: -2.9, interactZ: -0.1 };
export const STONE_LANTERN_3D = { x: -2.35, z: 1.05 };
export const PIER_CAT_3D = { x: 1.56, y: 0.42, z: 5.36 }; // cozy curled orange tabby on dock edge
export const CHIME_3D = { x: -1.45, y: 2.75, z: -0.78 };
export const PET_HOUSE_3D = { x: -6.25, z: -1.15 };

/** All 14 poetic decor anchor IDs mapped cleanly onto real 3D world coordinates. */
export const DECOR_ANCHORS_3D: Record<string, { x: number; y: number; z: number }> = {
  pond_lantern_w: { x: 0.15, y: -0.02, z: 2.15 },
  pond_lantern_c: { x: 1.55, y: -0.02, z: 2.55 },
  pond_lantern_e: { x: 3.15, y: -0.02, z: 1.95 },
  eave_chime: { x: -1.45, y: 2.68, z: -0.78 },
  pier_cushion: { x: 2.02, y: 0.40, z: 5.38 },
  corner_plum: { x: 5.45, y: 2.25, z: -2.45 },
  yard_pine: { x: -5.45, y: 0.14, z: 1.25 },
  yard_lantern: { x: -4.45, y: 0.12, z: 3.85 },
  yard_bamboo: { x: -1.55, y: 0.25, z: -3.65 },
  pav_scroll_lamp: { x: -2.45, y: 1.12, z: -1.85 },
  pav_sweets: { x: -4.18, y: 1.56, z: -0.92 },
  pav_incense: { x: -1.95, y: 1.12, z: -0.95 },
  pier_jar: { x: 0.05, y: 0.40, z: 5.32 },
  pond_lily_e: { x: 2.75, y: -0.02, z: 0.85 }
};

/** Unobstructed 6-character finale lineup for the dawn lantern-release ending. */
export const ENDING_LINEUP_3D: Record<string, { x: number; y: number; z: number; flipX: boolean }> = {
  fox: { x: -5.55, y: 0.56, z: 0.35, flipX: false },
  cat: { x: -4.97, y: 1.09, z: -1.65, flipX: false },
  frog: { x: -3.58, y: 1.09, z: -1.10, flipX: true },
  keeper: { x: -3.55, y: 0.14, z: 2.35, flipX: false },
  scholar: { x: 0.95, y: 0.14, z: -2.95, flipX: false },
  tanuki: { x: 3.15, y: 0.65, z: -3.55, flipX: true }
};
