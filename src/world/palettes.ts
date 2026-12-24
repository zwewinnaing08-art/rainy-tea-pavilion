import type { MoodKey, CharacterId } from '../core/save.ts';
import type { RGB } from '../core/pixelCanvas.ts';
import { lerpRGB } from '../core/pixelCanvas.ts';

export interface Palette {
  key: MoodKey;
  label: string;
  skyTop: RGB;
  skyBot: RGB;
  isNight: boolean;
  rain: number;
  fireflies: number;
  stoneA: RGB;
  stoneB: RGB;
  stoneMortar: RGB;
  stoneEdge: RGB;
  grassA: RGB;
  grassB: RGB;
  moss: RGB;
  woodTop: RGB;
  woodSide: RGB;
  woodDark: RGB;
  wallFace: RGB;
  wallShade: RGB;
  roofDark: RGB;
  roofMid: RGB;
  roofEdge: RGB;
  bambooDark: RGB;
  bambooLight: RGB;
  waterTop: RGB;
  waterBot: RGB;
  windowWarm: RGB;
  windowCore: RGB;
  lanternPower: number;
  ripple: RGB;
  mistAlpha: number;
}

export const PALETTES: Record<MoodKey, Palette> = {
  rainy_night: {
    key: 'rainy_night',
    label: '墨蓝雨夜',
    skyTop: [14, 22, 34],
    skyBot: [28, 44, 56],
    isNight: true,
    rain: 1.0,
    fireflies: 0.78,
    stoneA: [60, 76, 86],
    stoneB: [72, 90, 99],
    stoneMortar: [37, 49, 57],
    stoneEdge: [32, 43, 51],
    grassA: [36, 58, 52],
    grassB: [46, 72, 64],
    moss: [62, 99, 79],
    woodTop: [110, 72, 54],
    woodSide: [72, 46, 35],
    woodDark: [44, 28, 22],
    wallFace: [138, 150, 152],
    wallShade: [92, 106, 112],
    roofDark: [25, 34, 45],
    roofMid: [42, 55, 70],
    roofEdge: [76, 100, 112],
    bambooDark: [27, 50, 46],
    bambooLight: [46, 82, 74],
    waterTop: [20, 40, 50],
    waterBot: [11, 22, 32],
    windowWarm: [232, 168, 76],
    windowCore: [255, 228, 162],
    lanternPower: 1.0,
    ripple: [124, 164, 178],
    mistAlpha: 0.14
  },
  dawn_mist: {
    key: 'dawn_mist',
    label: '宣纸晨雾',
    skyTop: [164, 188, 184],
    skyBot: [228, 226, 208],
    isNight: false,
    rain: 0.08,
    fireflies: 0.12,
    stoneA: [164, 174, 166],
    stoneB: [182, 190, 180],
    stoneMortar: [122, 134, 128],
    stoneEdge: [98, 112, 106],
    grassA: [94, 128, 112],
    grassB: [110, 144, 124],
    moss: [130, 166, 138],
    woodTop: [152, 110, 82],
    woodSide: [108, 74, 54],
    woodDark: [68, 46, 35],
    wallFace: [222, 216, 200],
    wallShade: [178, 173, 158],
    roofDark: [56, 70, 77],
    roofMid: [82, 100, 108],
    roofEdge: [126, 146, 152],
    bambooDark: [64, 102, 88],
    bambooLight: [106, 148, 128],
    waterTop: [116, 148, 148],
    waterBot: [74, 104, 106],
    windowWarm: [216, 166, 102],
    windowCore: [248, 226, 182],
    lanternPower: 0.34,
    ripple: [226, 236, 228],
    mistAlpha: 0.26
  },
  celadon_day: {
    key: 'celadon_day',
    label: '青瓷晴昼',
    skyTop: [102, 154, 162],
    skyBot: [192, 216, 210],
    isNight: false,
    rain: 0.0,
    fireflies: 0.0,
    stoneA: [152, 168, 162],
    stoneB: [170, 184, 178],
    stoneMortar: [112, 128, 124],
    stoneEdge: [88, 104, 100],
    grassA: [72, 118, 96],
    grassB: [88, 136, 112],
    moss: [110, 162, 128],
    woodTop: [162, 114, 80],
    woodSide: [112, 76, 52],
    woodDark: [68, 44, 30],
    wallFace: [230, 224, 210],
    wallShade: [184, 178, 164],
    roofDark: [46, 66, 76],
    roofMid: [70, 96, 110],
    roofEdge: [118, 148, 160],
    bambooDark: [46, 92, 74],
    bambooLight: [90, 146, 116],
    waterTop: [72, 130, 136],
    waterBot: [40, 84, 92],
    windowWarm: [208, 164, 108],
    windowCore: [242, 224, 186],
    lanternPower: 0.16,
    ripple: [218, 240, 234],
    mistAlpha: 0.12
  },
  dusk_glow: {
    key: 'dusk_glow',
    label: '胭脂暮霞',
    skyTop: [54, 42, 68],
    skyBot: [206, 124, 88],
    isNight: true,
    rain: 0.22,
    fireflies: 0.62,
    stoneA: [94, 82, 92],
    stoneB: [108, 94, 100],
    stoneMortar: [62, 52, 60],
    stoneEdge: [50, 42, 50],
    grassA: [52, 72, 60],
    grassB: [66, 88, 72],
    moss: [92, 114, 86],
    woodTop: [136, 80, 56],
    woodSide: [92, 52, 38],
    woodDark: [54, 30, 24],
    wallFace: [198, 178, 166],
    wallShade: [138, 118, 114],
    roofDark: [36, 35, 45],
    roofMid: [58, 52, 68],
    roofEdge: [114, 94, 106],
    bambooDark: [38, 56, 48],
    bambooLight: [72, 94, 72],
    waterTop: [96, 62, 72],
    waterBot: [36, 28, 44],
    windowWarm: [240, 160, 72],
    windowCore: [255, 226, 160],
    lanternPower: 0.9,
    ripple: [236, 182, 134],
    mistAlpha: 0.18
  }
};

/** Guest-driven weather affinity ("天气的轮换随着来的客人来"). */
export const GUEST_MOOD: Record<Exclude<CharacterId, 'keeper'>, MoodKey> = {
  cat: 'rainy_night',
  frog: 'dawn_mist',
  tanuki: 'celadon_day',
  scholar: 'rainy_night',
  fox: 'dusk_glow'
};

export function interpolatePalette(a: Palette, b: Palette, t: number): Palette {
  const k = Math.max(0, Math.min(1, t));
  const num = (x: number, y: number) => x + (y - x) * k;
  return {
    key: k > 0.5 ? b.key : a.key,
    label: k > 0.5 ? b.label : a.label,
    skyTop: lerpRGB(a.skyTop, b.skyTop, k),
    skyBot: lerpRGB(a.skyBot, b.skyBot, k),
    isNight: k > 0.5 ? b.isNight : a.isNight,
    rain: num(a.rain, b.rain),
    fireflies: num(a.fireflies, b.fireflies),
    stoneA: lerpRGB(a.stoneA, b.stoneA, k),
    stoneB: lerpRGB(a.stoneB, b.stoneB, k),
    stoneMortar: lerpRGB(a.stoneMortar, b.stoneMortar, k),
    stoneEdge: lerpRGB(a.stoneEdge, b.stoneEdge, k),
    grassA: lerpRGB(a.grassA, b.grassA, k),
    grassB: lerpRGB(a.grassB, b.grassB, k),
    moss: lerpRGB(a.moss, b.moss, k),
    woodTop: lerpRGB(a.woodTop, b.woodTop, k),
    woodSide: lerpRGB(a.woodSide, b.woodSide, k),
    woodDark: lerpRGB(a.woodDark, b.woodDark, k),
    wallFace: lerpRGB(a.wallFace, b.wallFace, k),
    wallShade: lerpRGB(a.wallShade, b.wallShade, k),
    roofDark: lerpRGB(a.roofDark, b.roofDark, k),
    roofMid: lerpRGB(a.roofMid, b.roofMid, k),
    roofEdge: lerpRGB(a.roofEdge, b.roofEdge, k),
    bambooDark: lerpRGB(a.bambooDark, b.bambooDark, k),
    bambooLight: lerpRGB(a.bambooLight, b.bambooLight, k),
    waterTop: lerpRGB(a.waterTop, b.waterTop, k),
    waterBot: lerpRGB(a.waterBot, b.waterBot, k),
    windowWarm: lerpRGB(a.windowWarm, b.windowWarm, k),
    windowCore: lerpRGB(a.windowCore, b.windowCore, k),
    lanternPower: num(a.lanternPower, b.lanternPower),
    ripple: lerpRGB(a.ripple, b.ripple, k),
    mistAlpha: num(a.mistAlpha, b.mistAlpha)
  };
}
