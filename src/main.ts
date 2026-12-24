import './styles.css';
import { VIEW_W, VIEW_H } from './core/pixelCanvas.ts';
import { CutsceneSequencer } from './core/sequencer.ts';
import { loadSave, persistSave } from './core/save.ts';
import type { GameSave, MoodKey, MoodSetting } from './core/save.ts';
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
let guestSpawnTimer = 5.0;
let activeDrawer: string | null = null;
let endingActive = false;
let grandLanternProgress = 0;

// Dialogue & Toast timers
let dlgTimer: number | null = null;
let toastTimer: number | null = null;

function showDialogue(speaker: string, text: string, duration = 4800): void {
  const bar = document.getElementById('dialogue-bar')!;
  document.getElementById('dlg-speaker')!.textContent = speaker;
  document.getElementById('dlg-text')!.textContent = text;
  bar.classList.remove('hidden');
  if (dlgTimer !== null) window.clearTimeout(dlgTimer);
  dlgTimer = window.setTimeout(() => {
    bar.classList.add('hidden');
    dlgTimer = null;
  }, duration);
}

function showToast(msg: string, duration = 3000): void {
  const el = document.getElementById('toast-box')!;
  el.textContent = msg;
  el.style.opacity = '1';
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    el.style.opacity = '0';
    toastTimer = null;
  }, duration);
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
  walkT: 0,
  anim: 'idle' as 'idle' | 'toast_tea',
  toastFrame: 0
};
const keys: Record<string, boolean> = {};

const boat = { active: false, x: -70, targetX: 64, leaving: false };
const ripples: Ripple[] = [];
const particles: Particle[] = [];
const rainDrops: RainDrop[] = Array.from({ length: 92 }, () => ({
  x: Math.random() * (VIEW_W + 60),
  y: Math.random() * VIEW_H,
  len: 7 + Math.random() * 9,
  spd: 175 + Math.random() * 80
}));

// Seed opening duo so player sees the magic of Rainy Ferry right away!
let guests: ActiveGuest[] = [
  spawnGuest('cat', 0, 'waiting'),
  spawnGuest('frog', 1, 'arriving')
];

function spawnGuest(id: GuestId, seatIdx: 0 | 1, state: ActiveGuest['state']): ActiveGuest {
  const tpl = GUESTS.find(g => g.id === id)!;
  const want = tpl.wants[Math.floor(Math.random() * tpl.wants.length)];
  const startX = state === 'waiting' ? SEATS[seatIdx].x : (tpl.boat ? 84 : 292);
  const startY = state === 'waiting' ? SEATS[seatIdx].y : 186;
  return {
    uid: Math.random().toString(36).slice(2, 8),
    id,
    seatIdx,
    wantTea: want,
    state,
    x: startX,
    y: startY,
    facing: seatIdx === 0 ? 1 : -1,
    animFrame: 0,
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
  if (reason) showToast(`${reason} · 天色渐转为「${PALETTES[next].label}」`, 3200);
}

function setMoodSetting(setting: MoodSetting): void {
  save.moodSetting = setting;
  document.querySelectorAll<HTMLButtonElement>('.mood-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.mood === setting);
  });
  if (setting !== 'follow') {
    transitionMood(setting);
  } else {
    const first = guests[0];
    if (first) transitionMood(GUEST_MOOD[first.id]);
    showToast('已切换为「随客流转晴雨」。', 2200);
  }
  persistSave(save);
}

// Brewing overlay state
let activeBrewGuest: ActiveGuest | null = null;
let selectedTeaId = 'biluo';
let brewHolding = false;
let brewProgress = 0;
let brewDone = false;
let sweetStart = 0.56;
let sweetWidth = 0.22;

function openBrewModal(target?: ActiveGuest): void {
  if (endingActive) return;
  const g = target ?? guests.find(it => it.state === 'waiting' || it.state === 'toasting');
  if (!g) {
    showToast('亭中暂无人候茶，不妨先垂钓听雨。', 2200);
    return;
  }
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

  document.getElementById('brew-guest-name')!.textContent = tpl.name;
  document.getElementById('brew-guest-line')!.textContent = tpl.askLine;
  document.getElementById('brew-want-hint')!.textContent = shouldUnlockDawnTea(save) && !save.endingSeen
    ? '壁卷微光 · 可试「浮光茶」'
    : `心头偏好：${want.name}`;
  (document.getElementById('brew-sweet-zone') as HTMLElement).style.left = `${sweetStart * 100}%`;
  (document.getElementById('brew-sweet-zone') as HTMLElement).style.width = `${sweetWidth * 100}%`;
  (document.getElementById('brew-progress') as HTMLElement).style.width = '0%';
  document.getElementById('brew-quality-tag')!.textContent = '待注水';

  renderBrewOptions();
  document.getElementById('brew-modal')!.classList.remove('hidden');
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
    btn.innerHTML = `<span><span style="color:${tea.color};">●</span> ${tea.name}</span><span>${stock === Infinity ? '∞' : stock}</span>`;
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
    tag.textContent = '恰到好处！松开奉茶';
    tag.style.color = '#86e2b4';
  } else if (brewProgress > sweetStart + sweetWidth) {
    tag.textContent = '将满溢…';
    tag.style.color = '#f08a6c';
  } else {
    tag.textContent = '注水中…';
    tag.style.color = '#f4c166';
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

  // Player celebrates briefly with a raised cup too!
  player.anim = 'toast_tea';
  player.toastFrame = 2;
  window.setTimeout(() => {
    if (!endingActive) player.anim = 'idle';
  }, 1400);

  const line = isFav ? tpl.thanksFav : tpl.thanksPlain;
  showDialogue(tpl.name, line, 4800);
  save.notes.unshift({ speaker: tpl.name, text: `${line}（${tea.name}${isPerfect ? '·上等火候' : ''}）`, mood: currentPal.label });
  if (save.notes.length > 18) save.notes.length = 18;

  // Check silent scroll seals
  const unlocked = evaluateServeSeals(save, { guestId: g.id, teaId: tea.id, mood: currentPal.key, isPerfect });
  if (unlocked.length > 0) {
    const s = SCROLL_SEALS.find(it => it.id === unlocked[0]);
    if (s) {
      audio.playChime(587.33, 0.08, 1.8);
      window.setTimeout(() => showToast(`壁上长卷悄然添了一笔淡墨 · 「${s.title}」`, 4200), 900);
    }
  } else {
    audio.playChime(659.25, 0.06, 0.8);
    showToast(`奉上「${tea.name}」：+${payout} 茶币${isPerfect ? ' · 火候极佳' : ''}`, 2800);
  }

  document.getElementById('brew-modal')!.classList.add('hidden');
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
  gA.toastTimer = 4.2;
  gB.toastTimer = 4.2;
  gA.animFrame = 0;
  gB.animFrame = 0;
  toastSparkle = 1.0;
  audio.playCupToast();

  const pair = findDualToast(gA.id, gB.id);
  if (pair) {
    showDialogue(pair.speakerA, pair.line, 5600);
    const key = [gA.id, gB.id].sort().join('_');
    if (!save.toastPairsSeen[key]) {
      save.toastPairsSeen[key] = true;
      save.notes.unshift({ speaker: `碰茶 · ${pair.speakerA}`, text: pair.line, mood: currentPal.label });
      if (save.notes.length > 18) save.notes.length = 18;
      persistSave(save);
    }
  }
}

function startEndingCutscene(): void {
  endingActive = true;
  grandLanternProgress = 0;
  document.getElementById('brew-modal')!.classList.add('hidden');
  if (activeDrawer) toggleDrawer(activeDrawer);

  // Bring all 6 cast members cleanly along the pavilion veranda for the grand farewell toast!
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

  transitionMood('dawn_mist', '雨歇天明');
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
      { at: 2.2, id: 'line1' },
      { at: 4.4, id: 'line2' },
      { at: 6.6, id: 'line3' },
      { at: 8.6, id: 'seal' },
      { at: 9.8, id: 'btn' }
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

// Fishing controls
function startOrAdvanceCast(x?: number, y?: number): void {
  if (endingActive) return;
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
    showToast('收回了鱼线。', 1400);
    syncHUD();
  } else if (fishing.phase === 'bite') {
    fishing.phase = 'reeling';
    fishing.progress = 0.36;
    fishing.reelPos = 0.44;
    fishing.zonePos = 0.44;
    fishing.zoneVel = 0.32;
    fishing.holding = true;
    showToast('按住画面 / 按钮保持在金区里收线！', 2200);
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
    showToast(`钓起「${item.name}」！已放游池塘，茶币 +${item.coins}`, 3200);
  } else if (item.kind === 'tea_ing') {
    save.ingredients[item.id] = (save.ingredients[item.id] ?? 0) + 1;
    showToast(`捞获茶引「${item.name}」×1！茶币 +${item.coins}`, 3400);
  } else {
    showDialogue('水底拾遗', `${item.name}：${item.desc}`, 5600);
    save.notes.unshift({ speaker: item.name, text: item.desc, mood: currentPal.label });
    if (save.notes.length > 18) save.notes.length = 18;
    const sealId = evaluateKeepsakeSeal(save);
    if (sealId) {
      window.setTimeout(() => showToast('壁上长卷最后一块缺角，亮起了微光。', 4400), 1000);
    }
  }
  persistSave(save);
  syncHUD();
}

// Drawer rendering
function toggleDrawer(tab: string): void {
  const panel = document.getElementById('drawer-panel')!;
  const title = document.getElementById('drawer-title')!;
  const body = document.getElementById('drawer-body')!;

  if (activeDrawer === tab) {
    activeDrawer = null;
    panel.classList.add('hidden');
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    return;
  }
  activeDrawer = tab;
  panel.classList.remove('hidden');
  document.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  body.innerHTML = '';

  if (tab === 'decor') {
    title.textContent = '诗意置景（14 处光点锚点 · 也可直接点画面圆环置办）';
    for (const a of DECOR_ANCHORS) {
      const owned = Boolean(save.anchors[a.id]);
      const card = document.createElement('div');
      card.className = 'card-item';
      card.innerHTML = `<div><div class="row"><strong>${a.itemName}</strong><span class="amber-txt">${owned ? '已置办' : `${a.cost} 茶币`}</span></div><p>${a.desc}</p></div>`;
      const btn = document.createElement('button');
      btn.className = 'buy-btn';
      btn.disabled = owned || save.coins < a.cost;
      btn.textContent = owned ? '已陈设于庭院' : `置办 · ${a.cost} 茶币`;
      btn.onclick = () => purchaseAnchor(a.id);
      card.appendChild(btn);
      body.appendChild(card);
    }
    // Tool upgrades
    [
      { key: 'ebony_rod', name: '乌木金丝竿', cost: 42, desc: '鱼汛更快、收线金区更宽，易遇稀有灵鱼。' },
      { key: 'zisha_pot', name: '名工紫砂壶', cost: 48, desc: '茶汤赏金 +35%，注水金区更宽容。' }
    ].forEach(up => {
      const owned = Boolean(save.upgrades[up.key]);
      const card = document.createElement('div');
      card.className = 'card-item';
      card.innerHTML = `<div><div class="row"><strong>${up.name}</strong><span class="amber-txt">${owned ? '已拥有' : `${up.cost} 茶币`}</span></div><p>${up.desc}</p></div>`;
      const btn = document.createElement('button');
      btn.className = 'buy-btn';
      btn.disabled = owned || save.coins < up.cost;
      btn.textContent = owned ? '已配备' : `购置 · ${up.cost} 茶币`;
      btn.onclick = () => {
        if (owned || save.coins < up.cost) return;
        save.coins -= up.cost;
        save.upgrades[up.key] = true;
        audio.playChime(783.99, 0.07, 1.0);
        persistSave(save);
        syncHUD();
        activeDrawer = null;
        toggleDrawer('decor');
      };
      card.appendChild(btn);
      body.appendChild(card);
    });
  } else if (tab === 'codex') {
    title.textContent = '渔获与茶引图鉴';
    for (const it of CATCH_TABLE) {
      const cnt = save.codex[it.id] ?? 0;
      const card = document.createElement('div');
      card.className = 'card-item';
      card.innerHTML = `<div class="row"><strong style="color:${cnt > 0 ? 'var(--text)' : 'var(--muted)'}">${cnt > 0 ? it.name : '未曾邂逅'}</strong><span>${cnt > 0 ? `×${cnt}` : '—'}</span></div><p>${cnt > 0 ? it.desc : '换个客人与时辰抛竿试试吧。'}</p>`;
      body.appendChild(card);
    }
  } else if (tab === 'notes') {
    title.textContent = '渡口小记（对话与拾遗）';
    for (const n of save.notes) {
      const card = document.createElement('div');
      card.className = 'card-item';
      card.innerHTML = `<div class="row"><strong>${n.speaker}</strong><span style="color:var(--muted)">${n.mood}</span></div><p>${n.text}</p>`;
      body.appendChild(card);
    }
  } else if (tab === 'scroll') {
    title.textContent = '壁上留白长卷';
    const wrap = document.createElement('div');
    wrap.className = 'scroll-canvas-wrap';
    wrap.innerHTML = `<p style="margin:0;font-family:serif;font-size:13px;">连绵的梅雨隔开了远山与渡口。每当有人喝到心里的那一盏茶，画卷便会多出一笔淡墨。</p>`;
    const grid = document.createElement('div');
    grid.className = 'scroll-grid';
    for (const s of SCROLL_SEALS) {
      const inked = Boolean(save.seals[s.id]);
      const slot = document.createElement('div');
      slot.className = `scroll-slot${inked ? ' inked' : ''}`;
      slot.innerHTML = inked
        ? `<span class="scroll-seal-tag">${s.title}</span><p style="margin:6px 0 0;font-size:12px;color:#3d3026;">${s.revealedLine}</p>`
        : `<span style="font-size:12px;color:#735e47;">留白处</span><p style="margin:6px 0 0;font-size:12px;color:#7c6a56;">${s.hint}</p>`;
      grid.appendChild(slot);
    }
    wrap.appendChild(grid);
    body.appendChild(wrap);
  }
}

function purchaseAnchor(anchorId: string): void {
  const a = DECOR_ANCHORS.find(it => it.id === anchorId);
  if (!a || save.anchors[a.id] || save.coins < a.cost) return;
  save.coins -= a.cost;
  save.anchors[a.id] = a.itemId;
  audio.playChime(783.99, 0.08, 0.9);
  showToast(`已在庭院点亮「${a.itemName}」！`, 2600);
  persistSave(save);
  syncHUD();
  if (activeDrawer === 'decor') {
    activeDrawer = null;
    toggleDrawer('decor');
  }
}

function syncHUD(): void {
  document.getElementById('hud-coins')!.textContent = String(save.coins);
  const found = CATCH_TABLE.filter(c => (save.codex[c.id] ?? 0) > 0).length;
  document.getElementById('codex-count')!.textContent = `${found}/${CATCH_TABLE.length}`;
  const waiting = guests.filter(g => g.state === 'waiting' || g.state === 'toasting').length;
  const badge = document.getElementById('tea-badge')!;
  badge.textContent = String(waiting);
  badge.classList.toggle('hidden', waiting <= 0);

  const fishBtn = document.getElementById('btn-fish')!;
  if (fishing.phase === 'idle') fishBtn.textContent = '抛竿垂钓';
  else if (fishing.phase === 'casting' || fishing.phase === 'waiting') fishBtn.textContent = '等待鱼汛…';
  else if (fishing.phase === 'bite') fishBtn.textContent = '快收竿！(!)';
  else fishBtn.textContent = '按住收线';
}

// Input handlers
function getCanvasPos(e: PointerEvent): { x: number; y: number } {
  const r = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - r.left) / r.width) * VIEW_W,
    y: ((e.clientY - r.top) / r.height) * VIEW_H
  };
}

canvas.addEventListener('pointerdown', e => {
  if (endingActive) return;
  const p = getCanvasPos(e);

  if (fishing.phase === 'reeling') {
    fishing.holding = true;
    return;
  }

  // Click empty glowing decor anchor while decor drawer is open
  if (activeDrawer === 'decor') {
    const hit = DECOR_ANCHORS.find(a => !save.anchors[a.id] && Math.hypot(a.x - p.x, a.y - p.y) < 16);
    if (hit) {
      purchaseAnchor(hit.id);
      return;
    }
  }

  // Interactive pier cat
  if (Math.hypot(p.x - PIER_CAT_POS.x, p.y - PIER_CAT_POS.y) < 18) {
    catPurrTimer = 2.0;
    audio.playCatPurr();
    showToast('栈道的小橘猫蜷了蜷身子，轻声呼噜起来。', 2000);
    return;
  }

  // Interactive wind chime
  if (save.anchors.eave_chime && Math.hypot(p.x - 310, p.y - 116) < 18) {
    chimeSwing = 1.9;
    audio.playChime(1046.5, 0.06, 1.4);
    showToast('檐下青铜风铃晃出一串清音。', 1800);
    return;
  }

  // Interactive stone lantern
  if (Math.hypot(p.x - STONE_LANTERN_POS.x, p.y - STONE_LANTERN_POS.y) < 20) {
    lanternFlare = 1.2;
    audio.playChime(440, 0.04, 0.8);
    return;
  }

  // Wall-hung blank ink-wash scroll
  if (Math.abs(p.x - SCROLL_POS.x) < 32 && Math.abs(p.y - (SCROLL_POS.y + 10)) < 20) {
    toggleDrawer('scroll');
    return;
  }

  // Click waiting/toasting guest inside tea pavilion to brew tea
  const clickedGuest = guests.find(
    g => (g.state === 'waiting' || g.state === 'toasting') && Math.abs(g.x - p.x) < 28 && p.y > g.y - 52 && p.y < g.y + 12
  );
  if (clickedGuest) {
    openBrewModal(clickedGuest);
    return;
  }

  // Click pond to cast fishing line
  if (isWaterCastable(p.x, p.y)) {
    startOrAdvanceCast(p.x, p.y);
    return;
  }

  // Walk on bluestone courtyard / bridge / pier / pavilion interior via smart bridge waypoints
  let goal: { x: number; y: number } | null = null;
  if (isWalkable(p.x, p.y)) {
    goal = { x: p.x, y: p.y };
  } else if (isInsidePavilion(p.x, p.y)) {
    goal = { x: Math.max(336, Math.min(580, p.x)), y: 192 };
  }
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
    } else if (startOnPier === false && goalOnPier) {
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
  if (e.code === 'Space' && !endingActive && !activeBrewGuest) {
    e.preventDefault();
    if (fishing.phase === 'reeling') fishing.holding = true;
    else startOrAdvanceCast();
  }
});
window.addEventListener('keyup', e => {
  keys[e.code] = false;
  if (e.code === 'Space') fishing.holding = false;
});

// Wire UI buttons
document.querySelectorAll<HTMLButtonElement>('.mood-btn').forEach(btn => {
  btn.onclick = () => setMoodSetting(btn.dataset.mood as MoodSetting);
});
document.getElementById('audio-btn')!.onclick = () => {
  const on = audio.toggle(currentPal.rain * getRainAttenuation(save));
  document.getElementById('audio-label')!.textContent = on ? '雅音: 开' : '雅音: 关';
  document.getElementById('audio-dot')!.classList.toggle('on', on);
};

const fishBtn = document.getElementById('btn-fish')!;
fishBtn.addEventListener('pointerdown', e => {
  if (fishing.phase === 'reeling') {
    e.preventDefault();
    fishing.holding = true;
  }
});
fishBtn.onclick = () => {
  if (fishing.phase === 'reeling') return;
  startOrAdvanceCast();
};
document.getElementById('btn-tea')!.onclick = () => openBrewModal();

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
  document.getElementById('brew-modal')!.classList.add('hidden');
};

document.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach(b => {
  b.onclick = () => toggleDrawer(b.dataset.tab!);
});
document.getElementById('drawer-close')!.onclick = () => {
  if (activeDrawer) toggleDrawer(activeDrawer);
};

document.getElementById('end-continue')!.onclick = () => {
  document.getElementById('ending-overlay')!.classList.add('hidden');
  endingActive = false;
  player.anim = 'idle';
  boat.leaving = true;
  guests = [spawnGuest('cat', 0, 'waiting'), spawnGuest('fox', 1, 'arriving')];
  showToast('雨已经停了。你可以继续留在这里钓鱼、添景，或切回雨夜听风。', 4200);
  syncHUD();
};

// Main Simulation Loop
function update(dt: number): void {
  time += dt;
  sequencer.update(dt);
  if (endingActive) {
    grandLanternProgress = Math.min(1, grandLanternProgress + dt * 0.14);
  }

  // Smooth palette blending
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

  // Player movement
  if (!endingActive) {
    let mx = 0, my = 0;
    if (keys.ArrowLeft || keys.KeyA) mx -= 1;
    if (keys.ArrowRight || keys.KeyD) mx += 1;
    if (keys.ArrowUp || keys.KeyW) my -= 1;
    if (keys.ArrowDown || keys.KeyS) my += 1;
    if (mx !== 0 || my !== 0) {
      const len = Math.hypot(mx, my);
      const nx = player.x + (mx / len) * 90 * dt;
      const ny = player.y + (my / len) * 70 * dt;
      if (isWalkable(nx, player.y)) player.x = nx;
      if (isWalkable(player.x, ny)) player.y = ny;
      player.tx = player.x;
      player.ty = player.y;
      player.waypoints = [];
      if (mx !== 0) player.facing = Math.sign(mx);
      player.moving = true;
      player.walkT += dt * 10;
    } else {
      const dx = player.tx - player.x;
      const dy = player.ty - player.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 3.5) {
        const sp = 94 * dt;
        const nx = player.x + (dx / dist) * Math.min(sp, dist);
        const ny = player.y + (dy / dist) * Math.min(sp, dist);
        if (isWalkable(nx, ny)) {
          player.x = nx;
          player.y = ny;
          if (Math.abs(dx) > 1) player.facing = Math.sign(dx);
          player.moving = true;
          player.walkT += dt * 10;
        } else if (isWalkable(nx, player.y)) {
          player.x = nx;
          player.moving = true;
          player.walkT += dt * 10;
        } else if (isWalkable(player.x, ny)) {
          player.y = ny;
          player.moving = true;
          player.walkT += dt * 10;
        } else {
          player.tx = player.x;
          player.ty = player.y;
          player.waypoints = [];
          player.moving = false;
        }
      } else if (player.waypoints.length > 0) {
        const next = player.waypoints.shift()!;
        player.tx = next.x;
        player.ty = next.y;
      } else {
        player.moving = false;
      }
    }
  } else {
    player.moving = false;
    player.toastFrame = Math.floor(time * 3.5) % 4;
  }

  // Smooth pavilion roof auto-fade when player walks inside (or during ending toast!)
  const targetRoof = endingActive ? 0.14 : (isInsidePavilion(player.x, player.y) ? 0.15 : 1.0);
  roofAlpha += (targetRoof - roofAlpha) * Math.min(1, dt * 6);

  // Boat movement
  if (boat.active) {
    if (!boat.leaving) {
      boat.x += (boat.targetX - boat.x) * dt * 1.1;
    } else {
      boat.x -= 28 * dt;
      if (boat.x < -90) boat.active = false;
    }
  }

  // Pond fish gliding
  for (const f of save.pondFish) {
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    if (f.x < 36 || f.x > VIEW_W - 44) f.vx *= -1;
    if (f.y < WATER_Y + 22 || f.y > VIEW_H - 18) f.vy *= -1;
    if (fishing.phase === 'waiting' && Math.hypot(f.x - fishing.bobX, f.y - fishing.bobY) < 76) {
      f.vx += Math.sign(fishing.bobX - f.x) * dt * 12;
      f.vx = Math.max(-22, Math.min(22, f.vx));
    }
  }

  // Raindrops & ripples
  if (rainIntensity > 0.04) {
    for (const d of rainDrops) {
      d.x -= d.spd * 0.25 * dt;
      d.y += d.spd * dt;
      if (d.y > VIEW_H) {
        d.y = -12;
        d.x = Math.random() * (VIEW_W + 90);
      }
    }
    if (Math.random() < rainIntensity * dt * 14) {
      ripples.push({ x: 20 + Math.random() * (VIEW_W - 40), y: WATER_Y + 8 + Math.random() * (VIEW_H - WATER_Y - 16), r: 1, maxR: 6 + Math.random() * 5 });
    }
    if (Math.random() < rainIntensity * dt * 3) {
      particles.push({
        x: Math.random() > 0.5 ? 290 : 624, y: 94, vx: 0, vy: 112,
        life: 1.2, maxLife: 1.2, color: '#b4d0dc', size: 1, kind: 'drop'
      });
    }
  }

  // Tea kettle steam & incense smoke & plum petals
  if (Math.random() < dt * 9) {
    particles.push({
      x: STOVE_POS.x + (Math.random() - 0.5) * 4, y: STOVE_POS.y - 18,
      vx: (Math.random() - 0.5) * 6 + 3, vy: -12 - Math.random() * 6,
      life: 1.8, maxLife: 1.8, color: '#eef3ec', size: 2, kind: 'steam'
    });
  }
  if (save.anchors.pav_incense && Math.random() < dt * 4.5) {
    particles.push({
      x: 572, y: 138, vx: Math.sin(time * 2) * 4, vy: -10,
      life: 2.0, maxLife: 2.0, color: '#dce6e1', size: 1, kind: 'steam'
    });
  }
  if (save.anchors.corner_plum && Math.random() < dt * 2.0) {
    particles.push({
      x: 528 + Math.random() * 110, y: 16 + Math.random() * 20,
      vx: -14 - Math.random() * 10, vy: 16 + Math.random() * 10,
      life: 7.0, maxLife: 7.0, color: '#f2a8b2', size: 2, kind: 'petal'
    });
  }

  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.life -= dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    if (pt.kind === 'drop' && pt.y >= WATER_Y + 8) {
      ripples.push({ x: pt.x, y: pt.y, r: 1, maxR: 5 });
      pt.life = 0;
    }
    if (pt.life <= 0) particles.splice(i, 1);
  }
  for (let i = ripples.length - 1; i >= 0; i--) {
    const r = ripples[i];
    r.r += dt * (r.maxR * 0.9);
    if (r.r >= r.maxR) ripples.splice(i, 1);
  }

  // Fishing FSM tick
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
      audio.playPlop(false);
      syncHUD();
    }
  } else if (fishing.phase === 'waiting') {
    fishing.timer -= dt;
    if (Math.random() < dt * 0.8) ripples.push({ x: fishing.bobX, y: fishing.bobY, r: 1, maxR: 8 });
    if (fishing.timer <= 0) {
      fishing.phase = 'bite';
      fishing.timer = 2.6;
      fishing.rodBend = 0.7;
      ripples.push({ x: fishing.bobX, y: fishing.bobY, r: 2, maxR: 20, color: '#f7c56b' });
      audio.playPlop(true);
      audio.playChime(740, 0.06, 0.45);
      showToast('鱼儿咬钩了！快点「收竿」或点击水面！', 2200);
      syncHUD();
    }
  } else if (fishing.phase === 'bite') {
    fishing.timer -= dt;
    if (fishing.timer <= 0) {
      fishing.phase = 'idle';
      fishing.rodBend = 0;
      showToast('鱼儿轻啄后游走了。', 1800);
      syncHUD();
    }
  } else if (fishing.phase === 'reeling') {
    fishing.rodBend = 0.9 + Math.sin(time * 18) * 0.1;
    fishing.reelPos = Math.max(0.02, Math.min(0.98, fishing.reelPos + (fishing.holding ? 0.68 : -0.58) * dt));
    fishing.zonePos += fishing.zoneVel * dt;
    if (fishing.zonePos < 0.02 || fishing.zonePos > 0.98) {
      fishing.zoneVel = -fishing.zoneVel;
      fishing.zonePos = Math.max(0.02, Math.min(0.98, fishing.zonePos));
    }
    if (Math.random() < dt * 1.2) fishing.zoneVel = (Math.random() - 0.5) * 0.65;
    const zw = save.upgrades.ebony_rod ? 0.35 : 0.26;
    const inside = fishing.reelPos >= fishing.zonePos * (1 - zw) - 0.04 && fishing.reelPos <= fishing.zonePos * (1 - zw) + zw + 0.04;
    fishing.progress += (inside ? 0.48 : -0.20) * dt;
    if (fishing.progress >= 1) completeCatch();
    else if (fishing.progress <= 0) {
      fishing.phase = 'idle';
      fishing.rodBend = 0;
      showToast('线松了，鱼儿脱钩啦。', 2000);
      syncHUD();
    }
  } else {
    fishing.rodBend *= 0.9;
  }

  // Guests arrival, seating, guest-driven weather, and dual-guest toast!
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
          if (tpl.boat) {
            boat.active = true;
            boat.leaving = false;
            boat.x = -68;
            boat.targetX = 72;
          }
          guests.push(ng);
          guestSpawnTimer = 6.5;
          if (save.moodSetting === 'follow') {
            transitionMood(GUEST_MOOD[tpl.id], `${tpl.name}踏雾而来`);
          }
          syncHUD();
        }
      }
    }

    for (let i = guests.length - 1; i >= 0; i--) {
      const g = guests[i];
      const seat = SEATS[g.seatIdx];
      const tpl = GUESTS.find(t => t.id === g.id)!;
      if (g.state === 'arriving') {
        const dx = seat.x - g.x;
        const dy = seat.y - g.y;
        const d = Math.hypot(dx, dy);
        if (d <= 3) {
          g.x = seat.x;
          g.y = seat.y;
          g.state = 'waiting';
          g.facing = g.seatIdx === 0 ? 1 : -1;
          audio.playChime(659.25, 0.04, 0.55);
          showDialogue(tpl.name, tpl.arriveLines[Math.floor(Math.random() * tpl.arriveLines.length)], 3800);
          syncHUD();
        } else {
          g.x += (dx / d) * 44 * dt;
          g.y += (dy / d) * 32 * dt;
          g.facing = dx >= 0 ? 1 : -1;
        }
      } else if (g.state === 'toasting') {
        g.animFrame = (g.animFrame + dt * 3.8) % 4;
        g.toastTimer -= dt;
        if (g.toastTimer <= 0) {
          g.state = 'waiting';
          g.animFrame = 0;
        }
      } else if (g.state === 'sipping') {
        g.animFrame = (g.animFrame + dt * 3.2) % 4;
        g.stateTimer -= dt;
        if (g.stateTimer <= 0) g.state = 'leaving';
      } else if (g.state === 'leaving') {
        g.x -= 36 * dt;
        g.facing = -1;
        if (g.x < (tpl.boat ? 96 : 272)) {
          if (tpl.boat && boat.active) boat.leaving = true;
          guests.splice(i, 1);
          syncHUD();
        }
      }
    }

    // Trigger dual-guest toast_tea interaction when two guests sit together!
    const seatedReady = guests.filter(g => g.state === 'waiting');
    if (seatedReady.length >= 2) {
      dualToastCooldown -= dt;
      if (dualToastCooldown <= 0) {
        dualToastCooldown = 14 + Math.random() * 6;
        triggerDualGuestToast();
      }
    }
  } else {
    for (const g of guests) g.animFrame = (g.animFrame + dt * 3.4) % 4;
  }

  // Brew gauge hold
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
    highlightAnchors: activeDrawer === 'decor',
    endingMode: { active: endingActive, grandLanternProgress, lineUp: endingActive }
  });
  requestAnimationFrame(frame);
}

// Boot
async function boot(): Promise<void> {
  await atlas.load();
  setMoodSetting(save.moodSetting);
  syncHUD();
  showDialogue('雨雾渡口', '撑伞的橘猫躲在了茶亭西席。点击茶亭沏一盏暖茶，或去栈道抛竿垂钓。', 5200);

  // Support optional clean preview of ending cutscene (?preview_ending=1) without saving
  if (new URLSearchParams(window.location.search).get('preview_ending') === '1') {
    startEndingCutscene();
  }
  requestAnimationFrame(frame);
}

void boot();
