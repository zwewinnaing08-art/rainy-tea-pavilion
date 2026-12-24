import type { CharacterId, MoodKey } from '../core/save.ts';

export type GuestId = Exclude<CharacterId, 'keeper'>;

export interface CatchItem {
  id: string;
  name: string;
  kind: 'fish' | 'tea_ing' | 'keepsake';
  rarity: 1 | 2 | 3;
  coins: number;
  color: string;
  accent: string;
  mood: 'all' | 'night' | 'dawn' | 'dusk' | 'day';
  desc: string;
}

export interface TeaItem {
  id: string;
  name: string;
  baseCoins: number;
  color: string;
  ingId: string | null;
  requiresSeals?: number;
  desc: string;
}

export interface GuestTemplate {
  id: GuestId;
  name: string;
  weather: MoodKey;
  boat: boolean;
  wants: string[];
  arriveLines: string[];
  askLine: string;
  thanksFav: string;
  thanksPlain: string;
  farewellPoem: string;
}

export interface DualToastLine {
  a: GuestId;
  b: GuestId;
  speakerA: string;
  line: string;
}

export interface DecorAnchor {
  id: string;
  x: number;
  y: number;
  zone: 'pond' | 'eave' | 'yard' | 'pavilion' | 'pier';
  itemId: string;
  itemName: string;
  cost: number;
  desc: string;
}

export interface ScrollSeal {
  id: string;
  title: string;
  guestId?: GuestId;
  hint: string;
  revealedLine: string;
  visualEffect: string;
}

export const CATCH_TABLE: CatchItem[] = [
  { id: 'cinnabar_koi', name: '朱砂锦鲤', kind: 'fish', rarity: 1, coins: 12, color: '#dc583e', accent: '#faecd4', mood: 'all', desc: '绯尾曳水，落入池塘后日夜悠游。' },
  { id: 'jade_carp', name: '青岚素鲫', kind: 'fish', rarity: 1, coins: 10, color: '#6ba89b', accent: '#d2e8e2', mood: 'all', desc: '鳞带青瓷光泽，常贴着荷叶游动。' },
  { id: 'ink_goldfish', name: '墨玉文鱼', kind: 'fish', rarity: 2, coins: 18, color: '#39424b', accent: '#e5b65c', mood: 'all', desc: '背如徽墨、鳍镶金线，书生最喜。' },
  { id: 'lantern_fish', name: '星灯萤鱼', kind: 'fish', rarity: 3, coins: 26, color: '#64e2cf', accent: '#e9fff9', mood: 'night', desc: '雨夜才会浮现，尾尖闪着微青萤光。' },
  { id: 'snow_koi', name: '琉璃雪鲤', kind: 'fish', rarity: 3, coins: 28, color: '#edf2ef', accent: '#de6a58', mood: 'dawn', desc: '晨雾弥漫时才肯咬钩的灵秀白鲤。' },
  { id: 'amber_dace', name: '暮霞金鲫', kind: 'fish', rarity: 2, coins: 22, color: '#e8a24f', accent: '#fff0c4', mood: 'dusk', desc: '晚霞映水时跃起的一抹碎金。' },
  { id: 'lotus_heart', name: '雨前莲心', kind: 'tea_ing', rarity: 1, coins: 9, color: '#9cd6c4', accent: '#f0f7f4', mood: 'all', desc: '雨水打落的嫩莲心，可沏「莲心雨露」。' },
  { id: 'moon_osmanthus', name: '月下桂露', kind: 'tea_ing', rarity: 2, coins: 11, color: '#f0c467', accent: '#fff4cf', mood: 'all', desc: '凝在荷尖的秋桂露，可沏「桂花月酿」。' },
  { id: 'aged_puerh', name: '老茶饼屑', kind: 'tea_ing', rarity: 2, coins: 12, color: '#a85a3a', accent: '#d99e75', mood: 'all', desc: '水底沉箱遗留的陈饼，可煮「炭火陈普」。' },
  { id: 'old_cup', name: '古瓷残盏', kind: 'keepsake', rarity: 3, coins: 24, color: '#8bb8ad', accent: '#f2f7f5', mood: 'all', desc: '半只宋釉小盏，釉底刻着一个旧字「归」。' },
  { id: 'drift_letter', name: '漂流竹信', kind: 'keepsake', rarity: 3, coins: 30, color: '#d4b882', accent: '#f8eed8', mood: 'all', desc: '竹筒里的旧笺：“若雨歇天明，请替迷路的人再亮一次灯。”' }
];

export const TEAS: TeaItem[] = [
  { id: 'biluo', name: '碧螺清茶', baseCoins: 16, color: '#70b391', ingId: null, desc: '常备清茶 · 温润解雨寒' },
  { id: 'lotus_dew', name: '莲心雨露', baseCoins: 28, color: '#9ad6c3', ingId: 'lotus_heart', desc: '需「雨前莲心」· 橘猫与青蛙偏爱' },
  { id: 'osmanthus_moon', name: '桂花月酿', baseCoins: 32, color: '#f0c467', ingId: 'moon_osmanthus', desc: '需「月下桂露」· 白狐心头之念' },
  { id: 'charcoal_puerh', name: '炭火陈普', baseCoins: 36, color: '#b0603f', ingId: 'aged_puerh', desc: '需「老茶饼屑」· 书生与狸猫念想' },
  { id: 'dawn_tea', name: '雨歇 · 浮光茶', baseCoins: 60, color: '#c4efe8', ingId: null, requiresSeals: 5, desc: '六印渐满时浮现的终局茶汤' }
];

export const GUESTS: GuestTemplate[] = [
  {
    id: 'cat',
    name: '撑伞橘猫',
    weather: 'rainy_night',
    boat: false,
    wants: ['lotus_dew', 'biluo'],
    arriveLines: [
      '外头雨又密起来了……借檐下躲一会儿雨。',
      '以前总有一座旧院檐，也像这里一样亮着暖灯。'
    ],
    askLine: '“爪子都湿凉了，能讨一盏带着荷叶香的温茶吗？”',
    thanksFav: '“就是这个味道……原来那座院子的雨，也停过。”',
    thanksPlain: '“咕噜，身子暖起来了，谢谢小掌柜。”',
    farewellPoem: '伞收于廊，雨声远去，终于不必再怕孤雷。'
  },
  {
    id: 'frog',
    name: '斗笠青蛙',
    weather: 'dawn_mist',
    boat: false,
    wants: ['lotus_dew', 'biluo'],
    arriveLines: [
      '呱，带着南塘的薄雾来了，雨点好像轻了点。',
      '我在找一株总也开不齐的并蒂白荷。'
    ],
    askLine: '“晨雾正清，来一盏凉意散尽的清茶或莲心露吧。”',
    thanksFav: '“回甘里竟有故塘的水汽……看，荷苞要开了！”',
    thanksPlain: '“呱，清冽爽口，赶路前的精神全回来啦。”',
    farewellPoem: '雾散荷开，清露滴水，南塘的路又看得清了。'
  },
  {
    id: 'scholar',
    name: '折扇书生',
    weather: 'rainy_night',
    boat: true,
    wants: ['charcoal_puerh', 'osmanthus_moon'],
    arriveLines: [
      '扁舟夜泊，远处灯火如豆，原是有人在听雨煮茶。',
      '一首寄远人的旧诗，卡在最后两句许多年了。'
    ],
    askLine: '“夜凉水沉，可有炭火烘得暖透的陈普？”',
    thanksFav: '“茶烟入砚……我终于知道那两句该怎么落笔了。”',
    thanksPlain: '“好茶，虽淡犹温，借此一盏敬故人。”',
    farewellPoem: '孤塔烛明，诗成寄远，扁舟不必再等旧帆。'
  },
  {
    id: 'fox',
    name: '提灯白狐',
    weather: 'dusk_glow',
    boat: true,
    wants: ['osmanthus_moon', 'lotus_dew'],
    arriveLines: [
      '晚霞染了水面，我循着桂花与灯影漂过来的。',
      '山后的百年桂树只开花不落，我便一直替它守着。'
    ],
    askLine: '“可有一盏桂花月酿？想沾一点人间的暮色香。”',
    thanksFav: '“甜里带一点微凉……像极了它最后一次飘落的那晚。”',
    thanksPlain: '“红围巾暖暖的，你的茶亭很温柔。”',
    farewellPoem: '桂影摇灯，狐尾掠霞，守了百年的花也安睡了。'
  },
  {
    id: 'tanuki',
    name: '茶商狸猫',
    weather: 'celadon_day',
    boat: false,
    wants: ['charcoal_puerh', 'biluo'],
    arriveLines: [
      '云开透了点天光，最宜晒茶看炭火！',
      '当年老茶釜的火候，总觉得还差那么一分。'
    ],
    askLine: '“来壶厚实的炭火陈普！火候拿准了才够味！”',
    thanksFav: '“哎呀，这火候稳稳当当！心里的旧釜终于可以歇下喽。”',
    thanksPlain: '“痛快痛快，再来两块桂花糕就齐活！”',
    farewellPoem: '炭温茶厚，笑声满亭，旧日的执念散进晴光。'
  }
];

/** Unique poetic dialogue for ALL 10 guest pairs when two guests toast tea together! */
export const DUAL_TOAST_LINES: DualToastLine[] = [
  { a: 'cat', b: 'frog', speakerA: '橘猫 × 青蛙', line: '“你的斗笠比我的伞还遮雨呢。”“呱，等雾散了，一起去南塘晒太阳！”' },
  { a: 'cat', b: 'scholar', speakerA: '橘猫 × 书生', line: '“书生先生，你的诗里可以加一只打盹的猫吗？”“求之不得，正缺这一笔暖意。”' },
  { a: 'cat', b: 'fox', speakerA: '橘猫 × 白狐', line: '“你的尾巴毛好蓬松，像刚晒过的棉被。”“喝了这盏桂酿，准你靠着暖一暖。”' },
  { a: 'cat', b: 'tanuki', speakerA: '橘猫 × 狸猫', line: '“腰间的葫芦里装的也是茶吗？”“哈哈，是给怕打雷的小家伙备的甜汤！”' },
  { a: 'frog', b: 'scholar', speakerA: '青蛙 × 书生', line: '“呱，先生写字怎么总皱眉？”“遇着好荷好茶，眉头早舒展开了，干杯！”' },
  { a: 'frog', b: 'fox', speakerA: '青蛙 × 白狐', line: '“白狐姐姐的红围巾，远看像浮在雾里的红莲。”“那便借这盏茶，祝你早遇并蒂荷。”' },
  { a: 'frog', b: 'tanuki', speakerA: '青蛙 × 狸猫', line: '“这晴光一照，塘里的水草都亮晶晶的。”“正该捧起杯子敬今天这一场好风！”' },
  { a: 'scholar', b: 'fox', speakerA: '书生 × 白狐', line: '“不知今夕是何年，只觉灯下桂香如旧。”“莫数岁月了，且饮杯中这一点暮色。”' },
  { a: 'scholar', b: 'tanuki', speakerA: '书生 × 狸猫', line: '“掌柜手艺不输城里老字号。”“嘿，好水好雨遇上懂茶人，才算不辜负！”' },
  { a: 'fox', b: 'tanuki', speakerA: '白狐 × 狸猫', line: '“你那炉炭火，连山巅的寒雾都能烘散。”“那就干了这盏，各自赶路去也安心。”' }
];

export const DECOR_ANCHORS: DecorAnchor[] = [
  { id: 'pond_lantern_w', x: 96, y: 274, zone: 'pond', itemId: 'lotus_lantern', itemName: '西岸荷花灯', cost: 20, desc: '在西岸池面点亮一盏浮水纸灯与倒影。' },
  { id: 'pond_lantern_c', x: 300, y: 312, zone: 'pond', itemId: 'lotus_lantern', itemName: '塘心荷花灯', cost: 24, desc: '在水池中央添一盏引路花灯，吸引萤鱼。' },
  { id: 'pond_lantern_e', x: 528, y: 278, zone: 'pond', itemId: 'lotus_lantern', itemName: '东廊荷花灯', cost: 24, desc: '映亮东侧荷丛与飞檐水影。' },
  { id: 'eave_chime', x: 310, y: 124, zone: 'eave', itemId: 'wind_chime', itemName: '檐下青铜风铃', cost: 28, desc: '悬于左飞檐角，点击或微风过处发出清响。' },
  { id: 'pier_cushion', x: 206, y: 220, zone: 'pier', itemId: 'cat_cushion', itemName: '竹编暖猫窝', cost: 22, desc: '让栈道打盹的小橘猫睡得更香，常冒爱心。' },
  { id: 'corner_plum', x: 594, y: 36, zone: 'eave', itemId: 'plum_branch', itemName: '翠梅斜枝', cost: 34, desc: '右上角探入红梅枝，随雨丝飘落淡粉花瓣。' },
  { id: 'yard_pine', x: 76, y: 152, zone: 'yard', itemId: 'bonsai_pine', itemName: '青石迎客松', cost: 28, desc: '庭院西角摆一盆错落苍松盆景。' },
  { id: 'yard_lantern', x: 146, y: 148, zone: 'yard', itemId: 'mini_lantern', itemName: '苔石小灯座', cost: 26, desc: '照亮月洞门前的青石小径。' },
  { id: 'yard_bamboo', x: 248, y: 144, zone: 'yard', itemId: 'bamboo_screen', itemName: '素竹挡雨帘', cost: 24, desc: '桥畔立一扇淡雅青竹屏风。' },
  { id: 'pav_scroll_lamp', x: 350, y: 136, zone: 'pavilion', itemId: 'floor_lamp', itemName: '落地纱灯', cost: 30, desc: '亭内添一盏柔和落地灯，增强室内暖意。' },
  { id: 'pav_sweets', x: 444, y: 162, zone: 'pavilion', itemId: 'sweet_plate', itemName: '桂花茶点盘', cost: 22, desc: '茶案摆上精致茶点，客人赏金额外 +4。' },
  { id: 'pav_incense', x: 572, y: 148, zone: 'pavilion', itemId: 'incense', itemName: '青瓷沉香炉', cost: 32, desc: '袅袅细烟与茶气相伴，萤火更易聚拢。' },
  { id: 'pier_jar', x: 132, y: 214, zone: 'pier', itemId: 'fish_creel', itemName: '编藤竹鱼篓', cost: 18, desc: '栈道旁放一只精致鱼篓，装点垂钓角。' },
  { id: 'pond_lily_e', x: 416, y: 294, zone: 'pond', itemId: 'twin_lotus', itemName: '白玉莲蓬丛', cost: 26, desc: '池塘添一簇绽开的粉白荷花与叶脉倒影。' }
];

export const SCROLL_SEALS: ScrollSeal[] = [
  {
    id: 'seal_cat',
    title: '栖雨 · 橘猫',
    guestId: 'cat',
    hint: '雨夜里的一盏莲香',
    revealedLine: '“旧院的雨终究停了，我也可以收起伞打个盹。”',
    visualEffect: '长卷岸边添上一只收伞打盹的橘猫'
  },
  {
    id: 'seal_frog',
    title: '晓荷 · 青蛙',
    guestId: 'frog',
    hint: '晨雾中与旅蛙对饮',
    revealedLine: '“并蒂白荷开了，南塘的雾散出回家的方向。”',
    visualEffect: '池塘西角永久绽开一株并蒂白荷'
  },
  {
    id: 'seal_scholar',
    title: '孤灯 · 书生',
    guestId: 'scholar',
    hint: '雨夜炭炉旁的旧诗',
    revealedLine: '“两句离别诗落了笔，原来灯一直为归人亮着。”',
    visualEffect: '远山剪影小塔亮起一盏长明暖烛'
  },
  {
    id: 'seal_fox',
    title: '桂影 · 白狐',
    guestId: 'fox',
    hint: '暮霞下的桂花月酿',
    revealedLine: '“百年桂香终于散进暮风里，不必再独自守望。”',
    visualEffect: '竹林小径常亮一盏狐火纸灯笼'
  },
  {
    id: 'seal_tanuki',
    title: '炭温 · 狸猫',
    guestId: 'tanuki',
    hint: '连续两次上等火候茶',
    revealedLine: '“火候恰到好处，老茶釜的心愿也算圆满了。”',
    visualEffect: '泥炭炉金红暖炭长明，雨势渐柔'
  },
  {
    id: 'seal_letter',
    title: '故笺 · 浮光',
    hint: '水底沉着残盏与竹信',
    revealedLine: '“若雨歇天明，请替迷路的人再亮一次灯。”',
    visualEffect: '解锁终局茶方「雨歇 · 浮光茶」'
  }
];

export function findDualToast(a: GuestId, b: GuestId): DualToastLine | undefined {
  return DUAL_TOAST_LINES.find(
    entry => (entry.a === a && entry.b === b) || (entry.a === b && entry.b === a)
  );
}
