import './styles.css';
import { VIEW_W, VIEW_H } from './core/pixelCanvas.ts';
import { CutsceneSequencer } from './core/sequencer.ts';
import { loadSave, persistSave } from './core/save.ts';
import type { CharacterId, GameSave, MoodKey, MoodSetting } from './core/save.ts';
import { SpriteAtlas } from './assets/spriteAtlas.ts';
import { AudioEngine } from './audio/audioEngine.ts';
import { PALETTES, GUEST_MOOD, interpolatePalette } from './world/palettes.ts';
import type { Palette } from './world/palettes.ts';
import {
  WATER_Y,
  SEATS,
  STOVE_POS,
  SCROLL_POS,
  PIER_CAT_POS,
  STONE_LANTERN_POS,
  CAST_STAND_POS,
  isWalkable,
  isWaterCastable,
  isInsidePavilion
} from './world/courtyardMap.ts';
import { CourtyardRenderer } from './world/renderer.ts';
import type { ActiveGuest, Particle, RainDrop, Ripple } from './world/renderer.ts';
import {
  CATCH_TABLE,
  TEAS,
  GUESTS,
  DECOR_ANCHORS,
  SCROLL_SEALS,
  findDualToast
} from './gameplay/data.ts';
import type { GuestId } from './gameplay/data.ts';
import { createFishingState, rollCatch } from './gameplay/fishing.ts';
import {
  countSeals,
  getRainAttenuation,
  evaluateServeSeals,
  evaluateKeepsakeSeal,
  shouldUnlockDawnTea,
  shouldTriggerEnding
} from './gameplay/scrollSystem.ts';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const ctx = canvas.getContext('2d', { alpha: false })!;
ctx.imageSmoothingEnabled = false;

const dlgAvatarCanvas = document.getElementById('dlg-avatar') as HTMLCanvasElement;
const dlgAvatarCtx = dlgAvatarCanvas.getContext('2d')!;
dlgAvatarCtx.imageSmoothingEnabled = false;

const brewAvatarCanvas = document.getElementById('brew-avatar') as HTMLCanvasElement;
const brewAvatarCtx = brewAvatarCanvas.getContext('2d')!;
brewAvatarCtx.imageSmoothingEnabled = false;

const atlas = new SpriteAtlas();
const audio = new AudioEngine();
const renderer = new CourtyardRenderer();
const sequencer = new CutsceneSequencer();

let save: GameSave = loadSave();
const fishing = createFishingState();

let currentPal: Palette = { ...PALETTES.rainy_night };
let fromPal: Palette = { ...PALETTES.rainy_night };
let targetPalKey: MoodKey = 'rainy_night';
let palBlend = 1;

let time = 0;
let lastTs = 0;
let roofAlpha = 1;
let catPurrTimer = 0;
let lanternFlare = 0;
let chimeSwing = 0;
let toastSparkle = 0;
let dualToastCooldown = 5.5;
let guestSpawnTimer = 5.5;
let entered = false;
let endingActive = false;
let grandLanternProgress = 0;

// Slide-in book panel state: null | 'decor' | 'scroll' | 'codex' | 'notes'
let activeBookTab: string | null = null;
let weatherMenuOpen = false;

let dlgTimer: number | null = null;
let toastTimer: number | null = null;

function formatCoinsChinese(num: number): string {
  const digits = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  if (num < 10) return `${digits[num]}文`;
  if (num < 100) {
    const t = Math.floor(num / 10);
    const o = num % 10;
    return `${t === 1 ? '' : digits[t]}十${o === 0 ? '' : digits[o]}文`;
  }
  return `${num}文`;
}

function showDialogue(
  speaker: string,
  text: string,
  portraitId: CharacterId = 'keeper',
  happy = false,
  duration = 5000
): void {
  const bar = document.getElementById('dialogue-bar')!;
  document.getElementById('dlg-speaker')!.textContent = speaker;
  document.getElementById('dlg-text')!.textContent = text;
  atlas.drawPortrait(dlgAvatarCtx, portraitId, happy ? 'toast_tea' : 'idle', happy ? 2 : 0);
  bar.classList.remove('hidden');
  if (dlgTimer !== null) window.clearTimeout(dlgTimer);
  dlgTimer = window.setTimeout(() => {
    bar.classList.add('hidden');
    dlgTimer = null;
  }, duration);
}

function showToast(msg: string, duration = 2800): void {
  const el = document.getElementById('toast-box')!;
  el.textContent = msg;
  el.style.opacity = '1';
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    el.style.opacity = '0';
    toastTimer = null;
  }, duration);
}

/** Exact pointer-to-world conversion supporting both object-fit: cover and contain. */
function clientToWorld(clientX: number, clientY: number): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  const fit = getComputedStyle(canvas).objectFit;
  const imgRatio = VIEW_W / VIEW_H;
  const boxRatio = rect.width / Math.max(1, rect.height);

  let renderW = rect.width;
  let renderH = rect.height;
  let offsetX = 0;
  let offsetY = 0;

  if (fit === 'cover') {
    if (boxRatio > imgRatio) {
      renderH = rect.width / imgRatio;
      offsetY = (rect.height - renderH) * 0.48;
    } else {
      renderW = rect.height * imgRatio;
      offsetX = (rect.width - renderW) * 0.5;
    }
  } else {
    if (boxRatio > imgRatio) {
      renderW = rect.height * imgRatio;
      offsetX = (rect.width - renderW) * 0.5;
    } else {
      renderH = rect.width / imgRatio;
      offsetY = (rect.height - renderH) * 0.48;
    }
  }

  return {
    x: ((clientX - rect.left - offsetX) / renderW) * VIEW_W,
    y: ((clientY - rect.top - offsetY) / renderH) * VIEW_H
  };
}

// World entities
const player = {
  x: 156,
  y: 240,
  tx: 156,
  ty: 240,
  waypoints: [] as Array<{ x: number; y: number }>,
  facing: 1,
  moving: false,
  running: false,
  walkT: 0,
  anim: 'idle' as 'idle' | 'toast_tea',
  toastFrame: 0
};
const keys: Record<string, boolean> = {};
const boat = { active: false, x: -70, targetX: 64, leaving: false };
const ripples: Ripple[] = [];
const particles: Particle[] = [];
const rainDrops: RainDrop[] = Array.from({ length: 96 }, () => ({
  x: Math.random() * (VIEW_W + 60),
  y: Math.random() * VIEW_H,
  len: 7 + Math.random() * 9,
  spd: 175 + Math.random() * 80
}));

let guests: ActiveGuest[] = [
  spawnGuest('cat', 0, 'waiting'),
  spawnGuest('frog', 1, 'arriving')
];

function spawnGuest(id: GuestId, seatIdx: 0 | 1, state: ActiveGuest['state']): ActiveGuest {
  const tpl = GUESTS.find(g => g.id === id)!;
  const want = tpl.wants[Math.floor(Math.random() * tpl.wants.length)];
  return {
    uid: Math.random().toString(36).slice(2, 8),
    id,
    seatIdx,
    wantTea: want,
    state,
    x: state === 'waiting' ? SEATS[seatIdx].x : (tpl.boat ? 84 : 292),
    y: state === 'waiting' ? SEATS[seatIdx].y : 186,
    facing: seatIdx === 0 ? 1 : -1,
    animFrame: 0,
    walkT: 0,
    stateTimer: 0,
    toastTimer: 0
  };
}

function transitionMood(next: MoodKey, reason?: string): void {
  if (next === targetPalKey) return;
  fromPal = { ...currentPal };
  targetPalKey = next;
  palBlend = 0;
  document.getElementById('hud-mood')!.textContent = PALETTES[next].label;
  if (reason && entered) showToast(`${reason} · 天色转作「${PALETTES[next].label}」`, 3000);
}

function setMoodSetting(setting: MoodSetting): void {
  save.moodSetting = setting;
  document.querySelectorAll<HTMLButtonElement>('.w-opt').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.mood === setting);
  });
  if (setting !== 'follow') {
    transitionMood(setting);
  } else {
    const first = guests[0];
    if (first) transitionMood(GUEST_MOOD[first.id]);
    if (entered) showToast('晴雨随客流转', 1800);
  }
  persistSave(save);
}

function syncAudioBtn(): void {
  const btn = document.getElementById('btn-nav-audio')!;
  btn.textContent = audio.enabled ? '音' : '静';
  btn.classList.toggle('muted', !audio.enabled);
}

function syncHUD(): void {
  document.getElementById('hud-coins')!.textContent = formatCoinsChinese(save.coins);
  document.getElementById('btn-nav-decor')!.classList.toggle('active', activeBookTab === 'decor');
  document.getElementById('btn-nav-book')!.classList.toggle(
    'active',
    activeBookTab === 'scroll' || activeBookTab === 'codex' || activeBookTab === 'notes'
  );
  const tf = document.getElementById('touch-fish');
  if (tf) tf.textContent = fishing.phase === 'bite' ? '收' : '钓';
}

// ---------- Lightweight Bottom-Right Lacquer Tea-Brewing Tray ----------
let activeBrewGuest: ActiveGuest | null = null;
let selectedTeaId = 'biluo';
let brewHolding = false;
let brewProgress = 0;
let brewDone = false;
let sweetStart = 0.56;
let sweetWidth = 0.22;

function openBrewTray(target?: ActiveGuest): void {
  if (endingActive || !entered) return;
  const g = target ?? guests.find(it => it.state === 'waiting' || it.state === 'toasting');
  if (!g) {
    showToast('亭中暂无人候茶', 2000);
    return;
  }
  closeBook();
  const tpl = GUESTS.find(t => t.id === g.id)!;
  activeBrewGuest = g;
  brewProgress = 0;
  brewHolding = false;
  brewDone = false;
  sweetWidth = save.upgrades.zisha_pot ? 0.30 : 0.22;
  sweetStart = 0.50 + Math.random() * (0.28 - sweetWidth * 0.35);

  const want = TEAS.find(t => t.id === g.wantTea) ?? TEAS[0];
  selectedTeaId = shouldUnlockDawnTea(save) && !save.endingSeen
    ? 'dawn_tea'
    : (!want.ingId || (save.ingredients[want.ingId] ?? 0) > 0 ? want.id : 'biluo');

  atlas.drawPortrait(brewAvatarCtx, g.id, 'idle', 0);
  document.getElementById('brew-guest-name')!.textContent = tpl.name;
  document.getElementById('brew-guest-line')!.textContent = tpl.askLine;
  document.getElementById('brew-want-hint')!.textContent = shouldUnlockDawnTea(save) && !save.endingSeen
    ? '长卷生光 · 宜沏浮光茶'
    : `偏爱 · ${want.name}`;
  (document.getElementById('brew-sweet-zone') as HTMLElement).style.left = `${sweetStart * 100}%`;
  (document.getElementById('brew-sweet-zone') as HTMLElement).style.width = `${sweetWidth * 100}%`;
  (document.getElementById('brew-progress') as HTMLElement).style.width = '0%';
  document.getElementById('brew-quality-tag')!.textContent = '按住注水';

  renderBrewOptions();
  document.getElementById('brew-tray')!.classList.remove('hidden');
}

function renderBrewOptions(): void {
  const list = document.getElementById('brew-tea-list')!;
  list.innerHTML = '';
  for (const tea of TEAS) {
    if (tea.requiresSeals && countSeals(save) < tea.requiresSeals) continue;
    const stock = tea.ingId ? (save.ingredients[tea.ingId] ?? 0) : Infinity;
    const locked = stock <= 0;
    const btn = document.createElement('button');
    btn.className = `tea-opt${selectedTeaId === tea.id ? ' selected' : ''}`;
    btn.disabled = locked;
    btn.innerHTML = `<span><span style="color:${tea.color};">●</span> ${tea.name}</span><span>${stock === Infinity ? '常备' : stock}</span>`;
    btn.onclick = () => {
      selectedTeaId = tea.id;
      renderBrewOptions();
    };
    list.appendChild(btn);
  }
}

function updateBrewUI(): void {
  (document.getElementById('brew-progress') as HTMLElement).style.width = `${(brewProgress * 100).toFixed(1)}%`;
  const tag = document.getElementById('brew-quality-tag')!;
  if (brewProgress >= sweetStart && brewProgress <= sweetStart + sweetWidth) {
    tag.textContent = '火候正好 · 松开';
    tag.style.color = '#86e2b4';
  } else if (brewProgress > sweetStart + sweetWidth) {
    tag.textContent = '茶汤将溢';
    tag.style.color = '#e88b72';
  } else {
    tag.textContent = '注水中…';
    tag.style.color = '#e5b85e';
  }
}

function finishBrew(): void {
  if (!activeBrewGuest || brewDone) return;
  brewHolding = false;
  brewDone = true;
  const g = activeBrewGuest;
  const tpl = GUESTS.find(t => t.id === g.id)!;
  const tea = TEAS.find(t => t.id === selectedTeaId) ?? TEAS[0];
  if (tea.ingId) save.ingredients[tea.ingId] = Math.max(0, (save.ingredients[tea.ingId] ?? 0) - 1);

  const isPerfect = brewProgress >= sweetStart && brewProgress <= sweetStart + sweetWidth;
  const isFav = tea.id === g.wantTea || tea.id === 'dawn_tea';
  let payout = tea.baseCoins;
  if (isFav) payout += 8;
  if (isPerfect) payout += 6;
  if (save.anchors.pav_sweets) payout += 4;
  if (save.upgrades.zisha_pot) payout = Math.round(payout * 1.35);

  save.coins += payout;
  save.served += 1;
  g.state = 'sipping';
  g.stateTimer = 5.4;
  g.animFrame = 0;

  player.anim = 'toast_tea';
  player.toastFrame = 2;
  window.setTimeout(() => {
    if (!endingActive) player.anim = 'idle';
  }, 1500);

  const line = isFav ? tpl.thanksFav : tpl.thanksPlain;
  showDialogue(tpl.name, line, g.id, true, 5200);
  save.notes.unshift({ speaker: tpl.name, text: `${line}（${tea.name}${isPerfect ? '·上等火候' : ''}）`, mood: currentPal.label });
  if (save.notes.length > 18) save.notes.length = 18;

  const unlocked = evaluateServeSeals(save, { guestId: g.id, teaId: tea.id, mood: currentPal.key, isPerfect });
  if (unlocked.length > 0) {
    const s = SCROLL_SEALS.find(it => it.id === unlocked[0]);
    if (s) {
      audio.playChime(587.33, 0.08, 1.8);
      window.setTimeout(() => showToast(`长卷生墨 · 「${s.title}」`, 3800), 800);
    }
  } else {
    audio.playChime(659.25, 0.06, 0.8);
    showToast(`${tea.name} · 赏 ${formatCoinsChinese(payout)}`, 2400);
  }

  document.getElementById('brew-tray')!.classList.add('hidden');
  activeBrewGuest = null;

  if (shouldTriggerEnding(save, tea.id)) {
    save.endingSeen = true;
    startEndingCutscene();
  }
  persistSave(save);
  syncHUD();
}

function triggerDualGuestToast(): void {
  const seated = guests.filter(g => g.state === 'waiting' || g.state === 'sipping');
  if (seated.length < 2) return;
  const [gA, gB] = seated;
  gA.state = 'toasting';
  gB.state = 'toasting';
  gA.toastTimer = 4.5;
  gB.toastTimer = 4.5;
  gA.animFrame = 0;
  gB.animFrame = 0;
  toastSparkle = 1.0;
  audio.playCupToast();

  const pair = findDualToast(gA.id, gB.id);
  if (pair && entered) {
    showDialogue(pair.speakerA, pair.line, gA.id, true, 5600);
    const key = [gA.id, gB.id].sort().join('_');
    if (!save.toastPairsSeen[key]) {
      save.toastPairsSeen[key] = true;
      save.notes.unshift({ speaker: pair.speakerA, text: pair.line, mood: currentPal.label });
      if (save.notes.length > 18) save.notes.length = 18;
      persistSave(save);
    }
  }
}

// ---------- Book Panel (Decor / Scroll / Codex / Notes) ----------
function closeBook(): void {
  activeBookTab = null;
  document.getElementById('book-panel')!.classList.add('hidden');
  syncHUD();
}

function openBook(tab: 'decor' | 'scroll' | 'codex' | 'notes'): void {
  if (activeBookTab === tab) {
    closeBook();
    return;
  }
  document.getElementById('brew-tray')!.classList.add('hidden');
  activeBrewGuest = null;
  weatherMenuOpen = false;
  document.getElementById('weather-pop')!.classList.add('hidden');

  activeBookTab = tab;
  document.getElementById('book-panel')!.classList.remove('hidden');

  const tabsEl = document.getElementById('book-tabs')!;
  tabsEl.innerHTML = '';
  const defs = tab === 'decor'
    ? [{ id: 'decor', label: '诗意置景' }]
    : [
        { id: 'scroll', label: '壁上长卷' },
        { id: 'codex', label: '鱼志' },
        { id: 'notes', label: '小记' }
      ];
  for (const d of defs) {
    const b = document.createElement('button');
    b.className = `book-tab${tab === d.id ? ' active' : ''}`;
    b.textContent = d.label;
    b.onclick = () => {
      activeBookTab = null;
      openBook(d.id as 'decor' | 'scroll' | 'codex' | 'notes');
    };
    tabsEl.appendChild(b);
  }

  const body = document.getElementById('book-body')!;
  body.innerHTML = '';

  if (tab === 'decor') {
    for (const a of DECOR_ANCHORS) {
      const owned = Boolean(save.anchors[a.id]);
      const card = document.createElement('div');
      card.className = 'book-card';
      card.innerHTML = `<div class="row"><strong>${a.itemName}</strong><span style="color:#e5b85e">${owned ? '已陈设' : formatCoinsChinese(a.cost)}</span></div><p>${a.desc}</p>`;
      const btn = document.createElement('button');
      btn.className = 'book-buy';
      btn.disabled = owned || save.coins < a.cost;
      btn.textContent = owned ? '已置于庭院' : '置办';
      btn.onclick = () => purchaseAnchor(a.id);
      card.appendChild(btn);
      body.appendChild(card);
    }
    [
      { key: 'ebony_rod', name: '乌木金丝竿', cost: 42, desc: '鱼汛更快、收线更稳，易遇灵鱼。' },
      { key: 'zisha_pot', name: '名工紫砂壶', cost: 48, desc: '茶赏提升，注水火候更从容。' }
    ].forEach(up => {
      const owned = Boolean(save.upgrades[up.key]);
      const card = document.createElement('div');
      card.className = 'book-card';
      card.innerHTML = `<div class="row"><strong>${up.name}</strong><span style="color:#e5b85e">${owned ? '已置备' : formatCoinsChinese(up.cost)}</span></div><p>${up.desc}</p>`;
      const btn = document.createElement('button');
      btn.className = 'book-buy';
      btn.disabled = owned || save.coins < up.cost;
      btn.textContent = owned ? '已备于案' : '添置';
      btn.onclick = () => {
        if (owned || save.coins < up.cost) return;
        save.coins -= up.cost;
        save.upgrades[up.key] = true;
        audio.playChime(783.99, 0.07, 1.0);
        persistSave(save);
        syncHUD();
        activeBookTab = null;
        openBook('decor');
      };
      card.appendChild(btn);
      body.appendChild(card);
    });
  } else if (tab === 'scroll') {
    const wrap = document.createElement('div');
    wrap.className = 'paper-scroll';
    wrap.innerHTML = `<p class="lead">连绵的梅雨隔开了远山与渡口。每当有人饮下心里的那一盏茶，画卷便会多出一笔淡墨。</p>`;
    for (const s of SCROLL_SEALS) {
      const inked = Boolean(save.seals[s.id]);
      const slot = document.createElement('div');
      slot.className = 'scroll-slot';
      slot.innerHTML = inked
        ? `<span class="scroll-stamp">${s.title}</span><div>${s.revealedLine}</div>`
        : `<div style="color:#7c674f;">留白 · ${s.hint}</div>`;
      wrap.appendChild(slot);
    }
    body.appendChild(wrap);
  } else if (tab === 'codex') {
    for (const it of CATCH_TABLE) {
      const cnt = save.codex[it.id] ?? 0;
      const card = document.createElement('div');
      card.className = 'book-card';
      card.innerHTML = `<div class="row"><strong style="color:${cnt > 0 ? 'var(--text-light)' : 'var(--text-dim)'}">${cnt > 0 ? it.name : '未曾邂逅'}</strong><span>${cnt > 0 ? `×${cnt}` : '—'}</span></div><p>${cnt > 0 ? it.desc : '换位茶客、换段晴雨再抛竿试试。'}</p>`;
      body.appendChild(card);
    }
  } else if (tab === 'notes') {
    for (const n of save.notes) {
      const card = document.createElement('div');
      card.className = 'book-card';
      card.innerHTML = `<div class="row"><strong style="color:#e5b85e">${n.speaker}</strong><span style="color:var(--text-dim)">${n.mood}</span></div><p>${n.text}</p>`;
      body.appendChild(card);
    }
  }
  syncHUD();
}

function purchaseAnchor(anchorId: string): void {
  const a = DECOR_ANCHORS.find(it => it.id === anchorId);
  if (!a || save.anchors[a.id] || save.coins < a.cost) return;
  save.coins -= a.cost;
  save.anchors[a.id] = a.itemId;
  audio.playChime(783.99, 0.08, 0.9);
  showToast(`已置办「${a.itemName}」`, 2400);
  persistSave(save);
  syncHUD();
  if (activeBookTab === 'decor') {
    activeBookTab = null;
    openBook('decor');
  }
}

// ---------- Ending Cutscene (Vertical Frameless Colophon) ----------
function startEndingCutscene(): void {
  endingActive = true;
  entered = true;
  grandLanternProgress = 0;
  document.getElementById('title-screen')!.classList.add('fade-out');
  document.getElementById('hud-corner')!.classList.add('hidden');
  document.getElementById('corner-nav')!.classList.add('hidden');
  document.getElementById('touch-seals')!.classList.add('hidden');
  document.getElementById('dialogue-bar')!.classList.add('hidden');
  document.getElementById('brew-tray')!.classList.add('hidden');
  closeBook();

  guests = [
    { ...spawnGuest('cat', 0, 'toasting'), x: 344, y: 192, facing: 1 },
    { ...spawnGuest('frog', 0, 'toasting'), x: 386, y: 192, facing: 1 },
    { ...spawnGuest('tanuki', 1, 'toasting'), x: 492, y: 192, facing: -1 },
    { ...spawnGuest('scholar', 1, 'toasting'), x: 534, y: 192, facing: -1 },
    { ...spawnGuest('fox', 1, 'toasting'), x: 574, y: 192, facing: -1 }
  ];
  player.x = 440;
  player.y = 196;
  player.tx = 440;
  player.ty = 196;
  player.waypoints = [];
  player.anim = 'toast_tea';
  player.toastFrame = 2;
  boat.active = true;
  boat.leaving = false;
  boat.x = -68;
  boat.targetX = 78;

  transitionMood('dawn_mist');
  audio.setRainLevel(0);

  const overlay = document.getElementById('ending-overlay')!;
  overlay.classList.remove('hidden');
  ['end-line-1', 'end-line-2', 'end-line-3', 'end-seal', 'end-continue'].forEach(id => {
    document.getElementById(id)!.classList.remove('show');
  });

  sequencer.start(
    11.0,
    [
      { at: 0.4, id: 'toast_all' },
      { at: 2.0, id: 'line1' },
      { at: 4.0, id: 'line2' },
      { at: 6.0, id: 'line3' },
      { at: 8.0, id: 'seal' },
      { at: 9.2, id: 'btn' }
    ],
    cueId => {
      if (cueId === 'toast_all') {
        audio.playCupToast();
        toastSparkle = 1.0;
      } else if (cueId === 'line1') {
        document.getElementById('end-line-1')!.classList.add('show');
        audio.playPluck();
      } else if (cueId === 'line2') {
        document.getElementById('end-line-2')!.classList.add('show');
        audio.playPluck();
      } else if (cueId === 'line3') {
        document.getElementById('end-line-3')!.classList.add('show');
        audio.playChime(587.33, 0.08, 2.2);
      } else if (cueId === 'seal') {
        document.getElementById('end-seal')!.classList.add('show');
      } else if (cueId === 'btn') {
        document.getElementById('end-continue')!.classList.add('show');
      }
    },
    () => {}
  );
}

// ---------- Fishing Actions ----------
function startOrAdvanceCast(x?: number, y?: number): void {
  if (endingActive || !entered) return;
  if (fishing.phase === 'idle') {
    player.tx = CAST_STAND_POS.x;
    player.ty = CAST_STAND_POS.y;
    fishing.startX = player.x;
    fishing.startY = player.y - 22;
    fishing.targetX = x !== undefined ? Math.max(38, Math.min(590, x)) : 260 + Math.random() * 110;
    fishing.targetY = y !== undefined ? Math.max(WATER_Y + 22, Math.min(VIEW_H - 22, y)) : 272 + Math.random() * 58;
    fishing.castT = 0;
    fishing.phase = 'casting';
    audio.playPlop(true);
    syncHUD();
  } else if (fishing.phase === 'waiting') {
    fishing.phase = 'idle';
    syncHUD();
  } else if (fishing.phase === 'bite') {
    fishing.phase = 'reeling';
    fishing.progress = 0.36;
    fishing.reelPos = 0.44;
    fishing.zonePos = 0.44;
    fishing.zoneVel = 0.32;
    fishing.holding = true;
    showToast('按住保持在金区内', 1800);
    syncHUD();
  }
}

function completeCatch(): void {
  const item = rollCatch(currentPal.key, save);
  fishing.phase = 'idle';
  fishing.rodBend = 0;
  save.coins += item.coins;
  save.codex[item.id] = (save.codex[item.id] ?? 0) + 1;

  ripples.push({ x: fishing.bobX, y: fishing.bobY, r: 2, maxR: 26, color: '#ffe19e' });
  for (let i = 0; i < 8; i++) {
    particles.push({
      x: fishing.bobX, y: fishing.bobY - 2,
      vx: (Math.random() - 0.5) * 44, vy: -20 - Math.random() * 24,
      life: 0.65, maxLife: 0.65, color: '#d9f0ef', size: 2, kind: 'splash'
    });
  }
  audio.playChime(587.33, 0.08, 0.8);
  window.setTimeout(() => audio.playChime(880, 0.07, 1.0), 110);

  if (item.kind === 'fish') {
    if (save.pondFish.length < 16) {
      save.pondFish.push({
        id: item.id,
        x: Math.max(40, Math.min(580, fishing.bobX)),
        y: Math.max(WATER_Y + 26, Math.min(VIEW_H - 22, fishing.bobY)),
        vx: (Math.random() > 0.5 ? 1 : -1) * (8 + Math.random() * 7),
        vy: (Math.random() - 0.5) * 2.4,
        phase: Math.random() * Math.PI * 2
      });
    }
    showToast(`得「${item.name}」 · ${formatCoinsChinese(item.coins)}`, 2800);
  } else if (item.kind === 'tea_ing') {
    save.ingredients[item.id] = (save.ingredients[item.id] ?? 0) + 1;
    showToast(`捞获茶引「${item.name}」`, 3000);
  } else {
    showDialogue('水底拾遗', `${item.name}：${item.desc}`, 'keeper', false, 5600);
    save.notes.unshift({ speaker: item.name, text: item.desc, mood: currentPal.label });
    if (save.notes.length > 18) save.notes.length = 18;
    if (evaluateKeepsakeSeal(save)) {
      window.setTimeout(() => showToast('壁上长卷最后一块缺角亮起了微光', 4200), 1000);
    }
  }
  persistSave(save);
  syncHUD();
}

// ---------- Diegetic Hover Tag & Pointer Interactions ----------
const hoverTag = document.getElementById('hover-tag')!;

function detectHoverLabel(wx: number, wy: number): string | null {
  if (!entered || endingActive || activeBrewGuest) return null;
  if (activeBookTab === 'decor') {
    const a = DECOR_ANCHORS.find(it => !save.anchors[it.id] && Math.hypot(it.x - wx, it.y - wy) < 18);
    if (a) return a.itemName;
  }
  if (Math.hypot(wx - PIER_CAT_POS.x, wy - PIER_CAT_POS.y) < 18) return '抚摸';
  if (save.anchors.eave_chime && Math.hypot(wx - 310, wy - 116) < 18) return '风铃';
  if (Math.hypot(wx - STONE_LANTERN_POS.x, wy - STONE_LANTERN_POS.y) < 20) return '拨灯';
  if (Math.abs(wx - SCROLL_POS.x) < 32 && Math.abs(wy - (SCROLL_POS.y + 10)) < 20) return '展卷';
  const g = guests.find(it => (it.state === 'waiting' || it.state === 'toasting') && Math.abs(it.x - wx) < 28 && wy > it.y - 52 && wy < it.y + 12);
  if (g) return '沏茶';
  if (fishing.phase === 'bite' && isWaterCastable(wx, wy)) return '收竿';
  if (isWaterCastable(wx, wy)) return fishing.phase === 'waiting' ? '收线' : '抛竿';
  return null;
}

canvas.addEventListener('pointermove', e => {
  const p = clientToWorld(e.clientX, e.clientY);
  const label = detectHoverLabel(p.x, p.y);
  if (label) {
    hoverTag.textContent = label;
    hoverTag.style.left = `${e.clientX}px`;
    hoverTag.style.top = `${e.clientY}px`;
    hoverTag.classList.remove('hidden');
    canvas.style.cursor = 'pointer';
  } else {
    hoverTag.classList.add('hidden');
    canvas.style.cursor = isWalkable(p.x, p.y) ? 'default' : 'crosshair';
  }
});
canvas.addEventListener('pointerleave', () => hoverTag.classList.add('hidden'));

canvas.addEventListener('pointerdown', e => {
  if (!entered || endingActive) return;
  if (weatherMenuOpen) {
    weatherMenuOpen = false;
    document.getElementById('weather-pop')!.classList.add('hidden');
  }
  const p = clientToWorld(e.clientX, e.clientY);

  if (fishing.phase === 'reeling') {
    fishing.holding = true;
    return;
  }

  if (activeBookTab === 'decor') {
    const hit = DECOR_ANCHORS.find(a => !save.anchors[a.id] && Math.hypot(a.x - p.x, a.y - p.y) < 18);
    if (hit) {
      purchaseAnchor(hit.id);
      return;
    }
  }

  if (Math.hypot(p.x - PIER_CAT_POS.x, p.y - PIER_CAT_POS.y) < 18) {
    catPurrTimer = 2.0;
    audio.playCatPurr();
    showToast('小橘猫蜷起身子轻声呼噜', 1800);
    return;
  }
  if (save.anchors.eave_chime && Math.hypot(p.x - 310, p.y - 116) < 18) {
    chimeSwing = 1.9;
    audio.playChime(1046.5, 0.06, 1.4);
    return;
  }
  if (Math.hypot(p.x - STONE_LANTERN_POS.x, p.y - STONE_LANTERN_POS.y) < 20) {
    lanternFlare = 1.2;
    audio.playChime(440, 0.04, 0.8);
    return;
  }
  if (Math.abs(p.x - SCROLL_POS.x) < 32 && Math.abs(p.y - (SCROLL_POS.y + 10)) < 20) {
    openBook('scroll');
    return;
  }

  const clickedGuest = guests.find(
    g => (g.state === 'waiting' || g.state === 'toasting') && Math.abs(g.x - p.x) < 28 && p.y > g.y - 52 && p.y < g.y + 12
  );
  if (clickedGuest) {
    openBrewTray(clickedGuest);
    return;
  }

  if (isWaterCastable(p.x, p.y)) {
    startOrAdvanceCast(p.x, p.y);
    return;
  }

  // Smart bridge waypoints for effortless 1-click crossing
  let goal: { x: number; y: number } | null = null;
  if (isWalkable(p.x, p.y)) goal = { x: p.x, y: p.y };
  else if (isInsidePavilion(p.x, p.y)) goal = { x: Math.max(336, Math.min(580, p.x)), y: 192 };
  if (goal) {
    const startOnPier = player.y > 208 && player.x < 236;
    const goalInPav = goal.x >= 324;
    const goalOnPier = goal.y > 208 && goal.x < 236;
    const startInPav = player.x >= 324;
    const wps: Array<{ x: number; y: number }> = [];
    if (startOnPier && !goalOnPier) {
      wps.push({ x: 210, y: 206 });
      if (goalInPav) wps.push({ x: 274, y: 198 }, { x: 340, y: 194 });
    } else if (startInPav && goalOnPier) {
      wps.push({ x: 340, y: 194 }, { x: 274, y: 198 }, { x: 210, y: 206 });
    } else if (!startOnPier && goalOnPier) {
      wps.push({ x: 210, y: 206 });
    }
    wps.push(goal);
    player.waypoints = wps;
    const first = wps.shift()!;
    player.tx = first.x;
    player.ty = first.y;
  }
});

window.addEventListener('pointerup', () => {
  fishing.holding = false;
  if (brewHolding && !brewDone) finishBrew();
});
window.addEventListener('pointercancel', () => {
  fishing.holding = false;
  if (brewHolding && !brewDone) finishBrew();
});

window.addEventListener('keydown', e => {
  keys[e.code] = true;
  if (e.code === 'Space' && entered && !endingActive && !activeBrewGuest) {
    e.preventDefault();
    if (fishing.phase === 'reeling') fishing.holding = true;
    else startOrAdvanceCast();
  }
});
window.addEventListener('keyup', e => {
  keys[e.code] = false;
  if (e.code === 'Space') fishing.holding = false;
});

// UI Wiring
document.getElementById('enter-btn')!.onclick = () => {
  entered = true;
  document.getElementById('title-screen')!.classList.add('fade-out');
  document.getElementById('hud-corner')!.classList.remove('hidden');
  document.getElementById('corner-nav')!.classList.remove('hidden');
  document.getElementById('touch-seals')!.classList.remove('hidden');

  // Unlock procedural Web Audio rain & play welcoming guqin pluck immediately!
  if (!audio.enabled) {
    audio.toggle(currentPal.rain * getRainAttenuation(save));
    syncAudioBtn();
  }
  showDialogue('撑伞橘猫', '雨又落密了……借檐下躲一会儿，能讨盏热茶吗？', 'cat', false, 5200);
  syncHUD();
};

document.getElementById('btn-nav-weather')!.onclick = e => {
  e.stopPropagation();
  weatherMenuOpen = !weatherMenuOpen;
  document.getElementById('weather-pop')!.classList.toggle('hidden', !weatherMenuOpen);
};
document.querySelectorAll<HTMLButtonElement>('.w-opt').forEach(btn => {
  btn.onclick = () => {
    setMoodSetting(btn.dataset.mood as MoodSetting);
    weatherMenuOpen = false;
    document.getElementById('weather-pop')!.classList.add('hidden');
  };
});
document.getElementById('btn-nav-decor')!.onclick = () => openBook('decor');
document.getElementById('btn-nav-book')!.onclick = () => openBook('scroll');
document.getElementById('btn-nav-audio')!.onclick = () => {
  audio.toggle(currentPal.rain * getRainAttenuation(save));
  syncAudioBtn();
};
document.getElementById('book-close')!.onclick = closeBook;

// Touch buttons
document.getElementById('touch-fish')!.addEventListener('pointerdown', e => {
  if (fishing.phase === 'reeling') { e.preventDefault(); fishing.holding = true; }
});
document.getElementById('touch-fish')!.onclick = () => {
  if (fishing.phase !== 'reeling') startOrAdvanceCast();
};
document.getElementById('touch-tea')!.onclick = () => openBrewTray();

// Tea tray controls
const pourBtn = document.getElementById('brew-pour-btn')!;
pourBtn.addEventListener('pointerdown', e => {
  e.preventDefault();
  if (activeBrewGuest && !brewDone) brewHolding = true;
});
pourBtn.addEventListener('pointerup', e => {
  e.preventDefault();
  if (brewHolding && !brewDone) finishBrew();
});
document.getElementById('brew-close')!.onclick = () => {
  brewHolding = false;
  activeBrewGuest = null;
  document.getElementById('brew-tray')!.classList.add('hidden');
};

document.getElementById('end-continue')!.onclick = () => {
  document.getElementById('ending-overlay')!.classList.add('hidden');
  document.getElementById('hud-corner')!.classList.remove('hidden');
  document.getElementById('corner-nav')!.classList.remove('hidden');
  document.getElementById('touch-seals')!.classList.remove('hidden');
  endingActive = false;
  player.anim = 'idle';
  boat.leaving = true;
  guests = [spawnGuest('cat', 0, 'waiting'), spawnGuest('fox', 1, 'arriving')];
  showToast('雨已经停了，庭院常留清晨', 3600);
  syncHUD();
};

// ---------- Main Update Loop ----------
function update(dt: number): void {
  time += dt;
  sequencer.update(dt);
  if (endingActive) grandLanternProgress = Math.min(1, grandLanternProgress + dt * 0.14);

  if (palBlend < 1) {
    palBlend = Math.min(1, palBlend + dt * 0.42);
    currentPal = interpolatePalette(fromPal, PALETTES[targetPalKey], palBlend);
  }
  const rainIntensity = endingActive ? 0 : currentPal.rain * getRainAttenuation(save);
  audio.setRainLevel(rainIntensity);
  audio.tick(dt);

  if (catPurrTimer > 0) catPurrTimer = Math.max(0, catPurrTimer - dt);
  if (lanternFlare > 0) lanternFlare = Math.max(0, lanternFlare - dt * 1.4);
  if (chimeSwing > 0) chimeSwing = Math.max(0, chimeSwing - dt * 0.8);
  if (toastSparkle > 0) toastSparkle = Math.max(0, toastSparkle - dt * 0.85);

  if (!endingActive && entered) {
    const shiftHeld = Boolean(keys.ShiftLeft || keys.ShiftRight);
    let mx = 0, my = 0;
    if (keys.ArrowLeft || keys.KeyA) mx -= 1;
    if (keys.ArrowRight || keys.KeyD) mx += 1;
    if (keys.ArrowUp || keys.KeyW) my -= 1;
    if (keys.ArrowDown || keys.KeyS) my += 1;
    if (mx !== 0 || my !== 0) {
      player.running = shiftHeld;
      const spdX = player.running ? 148 : 90;
      const spdY = player.running ? 112 : 70;
      const len = Math.hypot(mx, my);
      const nx = player.x + (mx / len) * spdX * dt;
      const ny = player.y + (my / len) * spdY * dt;
      if (isWalkable(nx, player.y)) player.x = nx;
      if (isWalkable(player.x, ny)) player.y = ny;
      player.tx = player.x;
      player.ty = player.y;
      player.waypoints = [];
      if (mx !== 0) player.facing = Math.sign(mx);
      player.moving = true;
      player.walkT += dt * (player.running ? 18 : 11);
    } else {
      const dx = player.tx - player.x;
      const dy = player.ty - player.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 3.5) {
        player.running = shiftHeld || player.waypoints.length > 0 || dist > 96;
        const sp = (player.running ? 144 : 94) * dt;
        const nx = player.x + (dx / dist) * Math.min(sp, dist);
        const ny = player.y + (dy / dist) * Math.min(sp, dist);
        if (isWalkable(nx, ny)) {
          player.x = nx; player.y = ny;
          if (Math.abs(dx) > 1) player.facing = Math.sign(dx);
          player.moving = true; player.walkT += dt * (player.running ? 18 : 11);
        } else if (isWalkable(nx, player.y)) {
          player.x = nx; player.moving = true; player.walkT += dt * (player.running ? 18 : 11);
        } else if (isWalkable(player.x, ny)) {
          player.y = ny; player.moving = true; player.walkT += dt * (player.running ? 18 : 11);
        } else {
          player.tx = player.x; player.ty = player.y;
          player.waypoints = []; player.moving = false; player.running = false;
        }
      } else if (player.waypoints.length > 0) {
        const next = player.waypoints.shift()!;
        player.tx = next.x; player.ty = next.y;
      } else {
        player.moving = false;
        player.running = false;
      }
    }
    // Crisp footstep puddle splashes / dust puffs while walking or running
    if (player.moving && Math.random() < dt * (player.running ? 16 : 6)) {
      const wet = rainIntensity > 0.1 && player.x < 320;
      particles.push({
        x: player.x - player.facing * 5 + (Math.random() - 0.5) * 6,
        y: player.y - 1,
        vx: -player.facing * (8 + Math.random() * 14),
        vy: wet ? -14 - Math.random() * 10 : -4 - Math.random() * 6,
        life: wet ? 0.35 : 0.45,
        maxLife: wet ? 0.35 : 0.45,
        color: wet ? '#cde3ea' : '#cfc2aa',
        size: player.running ? 2 : 1,
        kind: wet ? 'splash' : 'dust'
      });
    }
  } else if (endingActive) {
    player.moving = false;
    player.running = false;
    player.toastFrame = Math.floor(time * 3.5) % 4;
  }

  const targetRoof = endingActive ? 0.14 : (isInsidePavilion(player.x, player.y) ? 0.15 : 1.0);
  roofAlpha += (targetRoof - roofAlpha) * Math.min(1, dt * 6);

  if (boat.active) {
    if (!boat.leaving) boat.x += (boat.targetX - boat.x) * dt * 1.1;
    else { boat.x -= 28 * dt; if (boat.x < -90) boat.active = false; }
  }

  for (const f of save.pondFish) {
    f.x += f.vx * dt; f.y += f.vy * dt;
    if (f.x < 36 || f.x > VIEW_W - 44) f.vx *= -1;
    if (f.y < WATER_Y + 22 || f.y > VIEW_H - 18) f.vy *= -1;
    if (fishing.phase === 'waiting' && Math.hypot(f.x - fishing.bobX, f.y - fishing.bobY) < 76) {
      f.vx += Math.sign(fishing.bobX - f.x) * dt * 12;
      f.vx = Math.max(-22, Math.min(22, f.vx));
    }
  }

  if (rainIntensity > 0.04) {
    for (const d of rainDrops) {
      d.x -= d.spd * 0.25 * dt; d.y += d.spd * dt;
      if (d.y > VIEW_H) { d.y = -12; d.x = Math.random() * (VIEW_W + 90); }
    }
    if (Math.random() < rainIntensity * dt * 14) {
      ripples.push({ x: 20 + Math.random() * (VIEW_W - 40), y: WATER_Y + 8 + Math.random() * (VIEW_H - WATER_Y - 16), r: 1, maxR: 6 + Math.random() * 5 });
    }
    if (Math.random() < rainIntensity * dt * 3) {
      particles.push({ x: Math.random() > 0.5 ? 290 : 624, y: 94, vx: 0, vy: 112, life: 1.2, maxLife: 1.2, color: '#b4d0dc', size: 1, kind: 'drop' });
    }
  }

  if (Math.random() < dt * 9) {
    particles.push({ x: STOVE_POS.x + (Math.random() - 0.5) * 4, y: STOVE_POS.y - 18, vx: (Math.random() - 0.5) * 6 + 3, vy: -12 - Math.random() * 6, life: 1.8, maxLife: 1.8, color: '#eef3ec', size: 2, kind: 'steam' });
  }
  if (save.anchors.pav_incense && Math.random() < dt * 4.5) {
    particles.push({ x: 572, y: 138, vx: Math.sin(time * 2) * 4, vy: -10, life: 2.0, maxLife: 2.0, color: '#dce6e1', size: 1, kind: 'steam' });
  }
  if (save.anchors.corner_plum && Math.random() < dt * 2.0) {
    particles.push({ x: 528 + Math.random() * 110, y: 16 + Math.random() * 20, vx: -14 - Math.random() * 10, vy: 16 + Math.random() * 10, life: 7.0, maxLife: 7.0, color: '#f2a8b2', size: 2, kind: 'petal' });
  }

  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.life -= dt; pt.x += pt.vx * dt; pt.y += pt.vy * dt;
    if (pt.kind === 'drop' && pt.y >= WATER_Y + 8) { ripples.push({ x: pt.x, y: pt.y, r: 1, maxR: 5 }); pt.life = 0; }
    if (pt.life <= 0) particles.splice(i, 1);
  }
  for (let i = ripples.length - 1; i >= 0; i--) {
    const r = ripples[i]; r.r += dt * (r.maxR * 0.9);
    if (r.r >= r.maxR) ripples.splice(i, 1);
  }

  // Fishing FSM
  if (fishing.phase === 'casting') {
    fishing.castT += dt * 2.6;
    const t = Math.min(1, fishing.castT);
    fishing.bobX = fishing.startX + (fishing.targetX - fishing.startX) * t;
    fishing.bobY = fishing.startY + (fishing.targetY - fishing.startY) * t - Math.sin(t * Math.PI) * 42;
    fishing.rodBend = Math.sin(t * Math.PI) * 0.45;
    if (t >= 1) {
      fishing.phase = 'waiting';
      fishing.timer = (save.upgrades.ebony_rod ? 1.8 : 2.8) + Math.random() * 2.4;
      ripples.push({ x: fishing.bobX, y: fishing.bobY, r: 2, maxR: 16 });
      audio.playPlop(false); syncHUD();
    }
  } else if (fishing.phase === 'waiting') {
    fishing.timer -= dt;
    if (Math.random() < dt * 0.8) ripples.push({ x: fishing.bobX, y: fishing.bobY, r: 1, maxR: 8 });
    if (fishing.timer <= 0) {
      fishing.phase = 'bite'; fishing.timer = 2.6; fishing.rodBend = 0.7;
      ripples.push({ x: fishing.bobX, y: fishing.bobY, r: 2, maxR: 20, color: '#f7c56b' });
      audio.playPlop(true); audio.playChime(740, 0.06, 0.45);
      showToast('鱼汛来了，点水面收竿', 2000);
      syncHUD();
    }
  } else if (fishing.phase === 'bite') {
    fishing.timer -= dt;
    if (fishing.timer <= 0) { fishing.phase = 'idle'; fishing.rodBend = 0; syncHUD(); }
  } else if (fishing.phase === 'reeling') {
    fishing.rodBend = 0.9 + Math.sin(time * 18) * 0.1;
    fishing.reelPos = Math.max(0.02, Math.min(0.98, fishing.reelPos + (fishing.holding ? 0.68 : -0.58) * dt));
    fishing.zonePos += fishing.zoneVel * dt;
    if (fishing.zonePos < 0.02 || fishing.zonePos > 0.98) {
      fishing.zoneVel = -fishing.zoneVel; fishing.zonePos = Math.max(0.02, Math.min(0.98, fishing.zonePos));
    }
    if (Math.random() < dt * 1.2) fishing.zoneVel = (Math.random() - 0.5) * 0.65;
    const zw = save.upgrades.ebony_rod ? 0.35 : 0.26;
    const inside = fishing.reelPos >= fishing.zonePos * (1 - zw) - 0.04 && fishing.reelPos <= fishing.zonePos * (1 - zw) + zw + 0.04;
    fishing.progress += (inside ? 0.48 : -0.20) * dt;
    if (fishing.progress >= 1) completeCatch();
    else if (fishing.progress <= 0) { fishing.phase = 'idle'; fishing.rodBend = 0; showToast('鱼儿脱钩了', 1600); syncHUD(); }
  } else {
    fishing.rodBend *= 0.9;
  }

  // Guests & guest-driven weather & dual-guest toast
  if (!endingActive) {
    if (guests.length < 2) {
      guestSpawnTimer -= dt;
      if (guestSpawnTimer <= 0) {
        const occupied = new Set(guests.map(g => g.seatIdx));
        const seatIdx: 0 | 1 | -1 = !occupied.has(0) ? 0 : (!occupied.has(1) ? 1 : -1);
        if (seatIdx === 0 || seatIdx === 1) {
          const present = new Set(guests.map(g => g.id));
          const candidates = GUESTS.filter(t => !present.has(t.id));
          const tpl = candidates[Math.floor(Math.random() * candidates.length)];
          const ng = spawnGuest(tpl.id, seatIdx, 'arriving');
          if (tpl.boat) { boat.active = true; boat.leaving = false; boat.x = -68; boat.targetX = 72; }
          guests.push(ng);
          guestSpawnTimer = 6.5;
          if (save.moodSetting === 'follow') transitionMood(GUEST_MOOD[tpl.id], `${tpl.name}踏雾而来`);
        }
      }
    }

    for (let i = guests.length - 1; i >= 0; i--) {
      const g = guests[i];
      const seat = SEATS[g.seatIdx];
      const tpl = GUESTS.find(t => t.id === g.id)!;
      if (g.state === 'arriving') {
        const dx = seat.x - g.x; const dy = seat.y - g.y;
        const d = Math.hypot(dx, dy);
        if (d <= 3) {
          g.x = seat.x; g.y = seat.y; g.state = 'waiting'; g.facing = g.seatIdx === 0 ? 1 : -1;
          if (entered) {
            audio.playChime(659.25, 0.04, 0.55);
            showDialogue(tpl.name, tpl.arriveLines[Math.floor(Math.random() * tpl.arriveLines.length)], g.id, false, 4000);
          }
        } else {
          g.x += (dx / d) * 44 * dt; g.y += (dy / d) * 32 * dt; g.facing = dx >= 0 ? 1 : -1;
          g.walkT += dt * 10;
        }
      } else if (g.state === 'toasting') {
        g.animFrame = (g.animFrame + dt * 3.8) % 4;
        g.toastTimer -= dt;
        if (g.toastTimer <= 0) { g.state = 'waiting'; g.animFrame = 0; }
      } else if (g.state === 'sipping') {
        g.animFrame = (g.animFrame + dt * 3.2) % 4;
        g.stateTimer -= dt;
        if (g.stateTimer <= 0) g.state = 'leaving';
      } else if (g.state === 'leaving') {
        g.x -= 36 * dt; g.facing = -1;
        g.walkT += dt * 10;
        if (g.x < (tpl.boat ? 96 : 272)) {
          if (tpl.boat && boat.active) boat.leaving = true;
          guests.splice(i, 1);
        }
      }
    }

    const seatedReady = guests.filter(g => g.state === 'waiting');
    if (seatedReady.length >= 2 && entered) {
      dualToastCooldown -= dt;
      if (dualToastCooldown <= 0) {
        dualToastCooldown = 14 + Math.random() * 6;
        triggerDualGuestToast();
      }
    }
  } else {
    for (const g of guests) g.animFrame = (g.animFrame + dt * 3.4) % 4;
  }

  if (activeBrewGuest && brewHolding && !brewDone) {
    brewProgress = Math.min(1, brewProgress + dt * 0.62);
    if (Math.random() < dt * 12) audio.playPourTick();
    updateBrewUI();
  }
}

function frame(ts: number): void {
  const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
  lastTs = ts;
  update(dt);
  renderer.render(ctx, {
    time,
    pal: currentPal,
    rainIntensity: endingActive ? 0 : currentPal.rain * getRainAttenuation(save),
    save,
    atlas,
    player,
    guests,
    roofAlpha,
    fishing,
    ripples,
    particles,
    rainDrops,
    boat,
    catPurrTimer,
    lanternFlare,
    chimeSwing,
    toastSparkle,
    highlightAnchors: activeBookTab === 'decor',
    endingMode: { active: endingActive, grandLanternProgress, lineUp: endingActive }
  });
  requestAnimationFrame(frame);
}

async function boot(): Promise<void> {
  await atlas.load();
  setMoodSetting(save.moodSetting);
  syncAudioBtn();
  syncHUD();

  if (new URLSearchParams(window.location.search).get('preview_ending') === '1') {
    startEndingCutscene();
  }
  requestAnimationFrame(frame);
}

void boot();
