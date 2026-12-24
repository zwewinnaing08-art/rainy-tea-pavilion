import * as THREE from 'three';
import './styles.css';
import { AudioEngine } from './audio/audioEngine.ts';
import { loadSave, persistSave } from './core/save.ts';
import type { CharacterId, MoodKey, MoodSetting } from './core/save.ts';
import { CutsceneSequencer } from './core/sequencer.ts';
import { CATCH_TABLE, DECOR_ANCHORS, findDualToast, GUESTS, SCROLL_SEALS, TEAS } from './gameplay/data.ts';
import type { GuestId, GuestTemplate, TeaItem } from './gameplay/data.ts';
import { createFishingState, rollCatch } from './gameplay/fishing.ts';
import {
  countSeals,
  evaluateKeepsakeSeal,
  evaluateServeSeals,
  getRainAttenuation,
  shouldTriggerEnding,
  shouldUnlockDawnTea
} from './gameplay/scrollSystem.ts';
import { createPixelTextures } from './diorama/textures.ts';
import { PixelatedPipeline } from './diorama/pixelPass.ts';
import {
  CHIME_3D,
  ENDING_LINEUP_3D,
  MOOD_PRESETS_3D,
  PAVILION_WORLD_POS,
  PIER_CAT_3D,
  STONE_LANTERN_3D,
  VERANDA_SEATS_3D
} from './diorama/dioramaData.ts';
import { buildTerrainAndDock, getGroundHeight, isOnDock, isWalkable, WATER_LEVEL } from './diorama/terrain.ts';
import { buildArchitecture } from './diorama/architecture.ts';
import { buildFoliageAndWater } from './diorama/foliageAndWater.ts';
import { loadCastSprites } from './diorama/sprites.ts';
import type { CastBundle } from './diorama/sprites.ts';

const save = loadSave();
const audio = new AudioEngine();
const sequencer = new CutsceneSequencer();
const params = new URLSearchParams(window.location.search);
const previewEnding = params.get('preview_ending') === '1';

// Three.js Pixelated-3D setup
const container = document.getElementById('viewport')!;
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
container.appendChild(renderer.domElement);

let activeResW = 480;
const pixelPipe = new PixelatedPipeline(
  renderer,
  activeResW,
  Math.round(activeResW * (window.innerHeight / window.innerWidth))
);

const scene = new THREE.Scene();
scene.background = new THREE.Color(MOOD_PRESETS_3D.celadon_day.bg);
scene.fog = new THREE.FogExp2(MOOD_PRESETS_3D.celadon_day.fog, MOOD_PRESETS_3D.celadon_day.fogDensity);

const camera = new THREE.PerspectiveCamera(29, window.innerWidth / window.innerHeight, 0.5, 90);
camera.position.set(0.4, 14.8, 16.5);

const hemi = new THREE.HemisphereLight(
  MOOD_PRESETS_3D.celadon_day.hemiSky,
  MOOD_PRESETS_3D.celadon_day.hemiGround,
  MOOD_PRESETS_3D.celadon_day.hemiInt
);
scene.add(hemi);

const sun = new THREE.DirectionalLight(MOOD_PRESETS_3D.celadon_day.sunCol, MOOD_PRESETS_3D.celadon_day.sunInt);
sun.position.set(...MOOD_PRESETS_3D.celadon_day.sunPos);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 2;
sun.shadow.camera.far = 42;
sun.shadow.camera.left = -12;
sun.shadow.camera.right = 12;
sun.shadow.camera.top = 12;
sun.shadow.camera.bottom = -12;
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.025;
scene.add(sun);

const tex = createPixelTextures();
const terrain = buildTerrainAndDock(scene, tex);
const arch = buildArchitecture(scene, tex);
const env = buildFoliageAndWater(scene, tex);

// Rain streaks & fireflies
const RAIN_COUNT = 260;
const rainPositions = new Float32Array(RAIN_COUNT * 6);
const rainDrops = Array.from({ length: RAIN_COUNT }, () => ({
  x: (Math.random() - 0.5) * 20,
  y: Math.random() * 11,
  z: (Math.random() - 0.5) * 18,
  speed: 12 + Math.random() * 5
}));
const rainGeo = new THREE.BufferGeometry();
rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
const rainMat = new THREE.LineBasicMaterial({ color: 0xbfe2f5, transparent: true, opacity: 0.0 });
const rainLines = new THREE.LineSegments(rainGeo, rainMat);
scene.add(rainLines);

const FIREFLY_COUNT = 36;
const ffPos = new Float32Array(FIREFLY_COUNT * 3);
const ffSeeds = Array.from({ length: FIREFLY_COUNT }, () => ({
  x: (Math.random() - 0.5) * 14,
  y: 0.45 + Math.random() * 2.2,
  z: (Math.random() - 0.5) * 11,
  p: Math.random() * 10
}));
const ffGeo = new THREE.BufferGeometry();
ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
const ffMat = new THREE.PointsMaterial({
  color: 0xffe885,
  size: 0.24,
  transparent: true,
  opacity: 0.0,
  blending: THREE.AdditiveBlending,
  depthWrite: false
});
const fireflies = new THREE.Points(ffGeo, ffMat);
scene.add(fireflies);

// 3D fishing line & bobber + target ring
const bobberGroup = new THREE.Group();
const bobTop = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshBasicMaterial({ color: 0xf7f2e8 }));
bobTop.position.y = 0.05;
const bobBot = new THREE.Mesh(new THREE.SphereGeometry(0.105, 8, 6), new THREE.MeshBasicMaterial({ color: 0xd94436 }));
bobBot.position.y = -0.02;
bobberGroup.add(bobTop, bobBot);
bobberGroup.visible = false;
scene.add(bobberGroup);

const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]);
const fishingLine = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xf7f5ee }));
fishingLine.visible = false;
scene.add(fishingLine);

const targetRing = new THREE.Mesh(
  new THREE.RingGeometry(0.22, 0.34, 16),
  new THREE.MeshBasicMaterial({ color: 0xffe48c, transparent: true, opacity: 0, side: THREE.DoubleSide })
);
targetRing.rotation.x = -Math.PI / 2;
scene.add(targetRing);

// DOM Elements
const titleOverlay = document.getElementById('title-overlay')!;
const hudTl = document.getElementById('hud-tl')!;
const hudTr = document.getElementById('hud-tr')!;
const hudHint = document.getElementById('hud-hint')!;
const hudCoins = document.getElementById('hud-coins')!;
const ctxPrompt = document.getElementById('ctx-prompt')!;
const biteBadge = document.getElementById('bite-badge')!;
const reelBar = document.getElementById('reel-bar')!;
const reelFill = document.getElementById('reel-fill')!;
const dialogueBar = document.getElementById('dialogue-bar')!;
const dlgAvatar = document.getElementById('dlg-avatar') as HTMLCanvasElement;
const dlgSpeaker = document.getElementById('dlg-speaker')!;
const dlgText = document.getElementById('dlg-text')!;
const teaTray = document.getElementById('tea-tray')!;
const trayAvatar = document.getElementById('tray-avatar') as HTMLCanvasElement;
const trayGuest = document.getElementById('tray-guest')!;
const trayWant = document.getElementById('tray-want')!;
const teaChoices = document.getElementById('tea-choices')!;
const pourArea = document.getElementById('pour-area')!;
const pourFill = document.getElementById('pour-fill')!;
const btnPour = document.getElementById('btn-pour')!;
const catchCard = document.getElementById('catch-card')!;
const journalModal = document.getElementById('journal-modal')!;
const endingOverlay = document.getElementById('ending-overlay')!;
const btnDecor = document.getElementById('btn-decor')!;
const btnAudio = document.getElementById('btn-audio')!;

// Game runtime state
let entered = false;
let cast: CastBundle | null = null;
let decorMode = false;
let lanternFlare = 0;
let chimeSwing = 0;
let catPurrTimer = 0;
let endingActive = false;
let grandLanternT = 0;
let dlgTimer = 0;
let dualToastTimer = 0;
let dualToastCooldown = 7.0;
let guestRotateIdx = 0;
let camYaw = 0;
let camDist = 23.0;
let activeMood: MoodKey = save.moodSetting === 'follow' ? 'celadon_day' : save.moodSetting;
let fishBobX = 1.6;
let fishBobZ = 2.2;
let fishChaseIdx = -1;

const player = { x: -3.55, z: 2.35, y: 0.2, facingNeg: false, target: null as { x: number; z: number } | null, stride: 0, moving: false, running: false };
const fishing = createFishingState();

interface SeatGuest {
  seatIdx: 0 | 1;
  tpl: GuestTemplate;
  state: 'seated' | 'toasting' | 'served';
  serveTimer: number;
  wantTea: string;
}

const activeSeats: [SeatGuest | null, SeatGuest | null] = [null, null];
let brewingSeat: SeatGuest | null = null;
let selectedTea: TeaItem | null = null;
let pouring = false;
let pourVal = 0;

// Smooth mood transition buffer
const curMood = {
  bg: new THREE.Color(MOOD_PRESETS_3D[activeMood].bg),
  fog: new THREE.Color(MOOD_PRESETS_3D[activeMood].fog),
  fogDensity: MOOD_PRESETS_3D[activeMood].fogDensity,
  hemiSky: new THREE.Color(MOOD_PRESETS_3D[activeMood].hemiSky),
  hemiGround: new THREE.Color(MOOD_PRESETS_3D[activeMood].hemiGround),
  hemiInt: MOOD_PRESETS_3D[activeMood].hemiInt,
  sunCol: new THREE.Color(MOOD_PRESETS_3D[activeMood].sunCol),
  sunInt: MOOD_PRESETS_3D[activeMood].sunInt,
  sunPos: new THREE.Vector3(...MOOD_PRESETS_3D[activeMood].sunPos),
  waterShallow: new THREE.Color(MOOD_PRESETS_3D[activeMood].waterShallow),
  waterDeep: new THREE.Color(MOOD_PRESETS_3D[activeMood].waterDeep),
  skyReflect: new THREE.Color(MOOD_PRESETS_3D[activeMood].skyReflect),
  foam: new THREE.Color(MOOD_PRESETS_3D[activeMood].foam),
  lanternLight: MOOD_PRESETS_3D[activeMood].lanternLight,
  emissive: MOOD_PRESETS_3D[activeMood].emissive,
  rain: 0,
  fireflies: MOOD_PRESETS_3D[activeMood].fireflies
};

function syncDecorVisibility(): void {
  const a = save.anchors;
  env.pondLanterns.forEach(pl => { pl.group.visible = Boolean(a[pl.id]); });
  env.twinLotus.visible = Boolean(a.pond_lily_e);
  env.sealFrogLotus.visible = Boolean(save.seals.seal_frog);
  arch.chimeGroup.visible = Boolean(a.eave_chime);
  arch.sweetPlate.visible = Boolean(a.pav_sweets);
  arch.incenseGroup.visible = Boolean(a.pav_incense);
  arch.floorLamp.visible = Boolean(a.pav_scroll_lamp);
  arch.yardPine.visible = Boolean(a.yard_pine);
  arch.yardLantern.visible = Boolean(a.yard_lantern);
  arch.yardBamboo.visible = Boolean(a.yard_bamboo);
  arch.cornerPlum.visible = Boolean(a.corner_plum);
  terrain.pierCushion.visible = Boolean(a.pier_cushion);
  terrain.pierJar.visible = Boolean(a.pier_jar);
  arch.teapotMat.color.setHex(save.upgrades.zisha_pot ? 0x8c3c30 : 0xc2d4cc);
  if (cast) cast.rodMat.color.setHex(save.upgrades.ebony_rod ? 0x4f3b32 : 0xc29e5e);

  for (const dec of DECOR_ANCHORS) {
    const ring = env.anchorRings[dec.id];
    if (!ring) continue;
    ring.visible = decorMode && !a[dec.id];
    (ring.material as THREE.MeshBasicMaterial).color.setHex(save.coins >= dec.cost ? 0xf7c96b : 0x9aaeb5);
  }
}

function updateCoinsUI(): void {
  hudCoins.textContent = String(save.coins);
}

function showDialogue(speakerId: CharacterId, speaker: string, text: string, dur = 4.2, anim: 'idle' | 'toast_tea' = 'idle'): void {
  dlgSpeaker.textContent = speaker;
  dlgText.textContent = text;
  if (cast) {
    const ctx = dlgAvatar.getContext('2d');
    if (ctx) cast.drawPortrait(ctx, speakerId, anim, 1);
  }
  dialogueBar.classList.add('show');
  dlgTimer = dur;
}

function pushNote(speaker: string, text: string): void {
  save.notes.unshift({ speaker, text, mood: MOOD_PRESETS_3D[activeMood].label });
  save.notes = save.notes.slice(0, 18);
  persistSave(save);
}

function updateActiveMoodFromGuests(): void {
  if (save.moodSetting !== 'follow') {
    activeMood = save.moodSetting;
  } else if (endingActive) {
    activeMood = 'dawn_mist';
  } else {
    const g = activeSeats[0] ?? activeSeats[1];
    if (g) activeMood = g.tpl.weather;
  }
  const hasBoatGuest = activeSeats.some(s => s && s.tpl.boat);
  env.boatGroup.visible = hasBoatGuest || endingActive;
  audio.setRainLevel(MOOD_PRESETS_3D[activeMood].rainBase * getRainAttenuation(save));
}

function pickNextGuestTemplate(exclude?: GuestId): GuestTemplate {
  for (let i = 0; i < GUESTS.length; i++) {
    const tpl = GUESTS[(guestRotateIdx + i) % GUESTS.length];
    if (tpl.id !== exclude) {
      guestRotateIdx = (guestRotateIdx + i + 1) % GUESTS.length;
      return tpl;
    }
  }
  return GUESTS[0];
}

function spawnGuest(seatIdx: 0 | 1, forcedId?: GuestId): void {
  const other = activeSeats[seatIdx === 0 ? 1 : 0];
  const tpl = forcedId
    ? GUESTS.find(g => g.id === forcedId) ?? pickNextGuestTemplate(other?.tpl.id)
    : pickNextGuestTemplate(other?.tpl.id);
  activeSeats[seatIdx] = {
    seatIdx,
    tpl,
    state: 'seated',
    serveTimer: 0,
    wantTea: tpl.wants[Math.floor(Math.random() * tpl.wants.length)]
  };
  if (cast) {
    const sp = cast.sprites[tpl.id];
    const seat = VERANDA_SEATS_3D[seatIdx];
    sp.wrap.position.set(seat.x, seat.y, seat.z);
    sp.wrap.visible = true;
    sp.setFlip(seat.flipX);
  }
  updateActiveMoodFromGuests();
}

function syncGuestVisibility(): void {
  if (!cast || endingActive) return;
  const seatedIds = new Set(activeSeats.filter(Boolean).map(s => s!.tpl.id));
  // Show wandering background guests softly on dry meadow or hide inactive seats cleanly
  const ambientSpots: Record<GuestId, { x: number; z: number }> = {
    cat: { x: -4.97, z: -1.65 },
    frog: { x: -3.58, z: -1.10 },
    scholar: { x: 0.95, z: -2.95 },
    tanuki: { x: 3.15, z: -3.55 },
    fox: { x: -5.55, z: 0.35 }
  };
  (Object.keys(ambientSpots) as GuestId[]).forEach(id => {
    const sp = cast!.sprites[id];
    if (seatedIds.has(id)) {
      sp.wrap.visible = true;
      return;
    }
    const spot = ambientSpots[id];
    sp.wrap.position.set(spot.x, getGroundHeight(spot.x, spot.z), spot.z);
    sp.wrap.visible = true;
    sp.setTex(sp.idleTex);
  });
}

function triggerDualToast(): void {
  const a = activeSeats[0];
  const b = activeSeats[1];
  if (!a || !b || endingActive) return;
  const pair = findDualToast(a.tpl.id, b.tpl.id);
  if (!pair) return;
  a.state = 'toasting';
  b.state = 'toasting';
  dualToastTimer = 3.2;
  const key = [a.tpl.id, b.tpl.id].sort().join('_');
  save.toastPairsSeen[key] = true;
  persistSave(save);
  audio.playCupToast();
  showDialogue(a.tpl.id, pair.speakerA, pair.line, 4.6, 'toast_tea');
  pushNote(pair.speakerA, pair.line);
}

// Brewing tray logic
function openTeaTray(seat: SeatGuest): void {
  brewingSeat = seat;
  selectedTea = null;
  pouring = false;
  pourVal = 0;
  pourFill.style.width = '0%';
  pourArea.classList.add('hidden');
  teaChoices.classList.remove('hidden');

  if (cast) {
    const ctx = trayAvatar.getContext('2d');
    if (ctx) cast.drawPortrait(ctx, seat.tpl.id, 'idle', 0);
  }
  trayGuest.textContent = seat.tpl.name;
  const wantObj = TEAS.find(t => t.id === seat.wantTea);
  trayWant.textContent = wantObj ? `心念「${wantObj.name}」` : seat.tpl.askLine;

  const unlockDawn = shouldUnlockDawnTea(save);
  teaChoices.innerHTML = '';
  for (const t of TEAS) {
    if (t.requiresSeals && !unlockDawn) continue;
    const ingCount = t.ingId ? (save.ingredients[t.ingId] ?? 0) : Infinity;
    const btn = document.createElement('button');
    btn.className = 'tea-btn';
    btn.disabled = ingCount <= 0;
    const tag = t.ingId ? `余 ${ingCount}` : t.requiresSeals ? '终局茶' : '常备';
    btn.innerHTML = `<span>${t.name}${t.id === seat.wantTea ? ' ★' : ''}</span><span>${tag}</span>`;
    btn.addEventListener('click', () => {
      selectedTea = t;
      pourVal = 0;
      pourFill.style.width = '0%';
      teaChoices.classList.add('hidden');
      pourArea.classList.remove('hidden');
    });
    teaChoices.appendChild(btn);
  }
  teaTray.classList.remove('hidden');
}

function finishBrew(): void {
  if (!brewingSeat || !selectedTea) return;
  const seat = brewingSeat;
  const tea = selectedTea;
  const isPerfect = pourVal >= 0.62 && pourVal <= 0.84;
  const isFav = tea.id === seat.wantTea;
  if (tea.ingId && (save.ingredients[tea.ingId] ?? 0) > 0) {
    save.ingredients[tea.ingId] -= 1;
  }
  const sweetBonus = save.anchors.pav_sweets ? 4 : 0;
  const potBonus = save.upgrades.zisha_pot ? 6 : 0;
  const reward = tea.baseCoins + (isFav ? 10 : 0) + (isPerfect ? 8 : 0) + sweetBonus + potBonus;
  save.coins += reward;
  save.served += 1;
  updateCoinsUI();
  audio.playCupToast();

  const newSeals = evaluateServeSeals(save, {
    guestId: seat.tpl.id,
    teaId: tea.id,
    mood: activeMood,
    isPerfect
  });
  persistSave(save);
  syncDecorVisibility();

  const line = isFav ? seat.tpl.thanksFav : seat.tpl.thanksPlain;
  const bonusLabel = `${isPerfect ? '火候上等！' : ''}+${reward} 文${newSeals.length ? ' · 长卷落印！' : ''}`;
  showDialogue(seat.tpl.id, `${seat.tpl.name} · ${bonusLabel}`, line, 4.8, 'toast_tea');
  pushNote(seat.tpl.name, line);

  teaTray.classList.add('hidden');
  brewingSeat = null;
  selectedTea = null;
  pouring = false;

  if (shouldTriggerEnding(save, tea.id)) {
    startEndingSequence();
    return;
  }

  seat.state = 'served';
  seat.serveTimer = 3.2;
}

// Fishing flow
function startCast(): void {
  if (fishing.phase !== 'idle' || endingActive) return;
  fishBobX = 0.9 + Math.random() * 2.1;
  fishBobZ = 1.6 + Math.random() * 1.4;
  fishing.phase = 'waiting';
  fishing.timer = 2.0 + Math.random() * 1.8;
  fishing.progress = 0.25;
  bobberGroup.position.set(fishBobX, WATER_LEVEL + 0.02, fishBobZ);
  bobberGroup.visible = true;
  fishingLine.visible = true;
  if (cast) cast.rodGroup.visible = true;
  env.waterUniforms.uBobberPos.value.set(fishBobX, fishBobZ);
  env.waterUniforms.uBobberActive.value = 1.0;
  audio.playPlop();

  fishChaseIdx = Math.floor(Math.random() * env.fishList.length);
  env.fishList[fishChaseIdx].chasePos = { x: fishBobX, z: fishBobZ };
}

function resetFishing(): void {
  fishing.phase = 'idle';
  fishing.holding = false;
  bobberGroup.visible = false;
  fishingLine.visible = false;
  biteBadge.classList.remove('show');
  reelBar.classList.remove('show');
  env.waterUniforms.uBobberActive.value = 0.0;
  if (cast) cast.rodGroup.visible = false;
  if (fishChaseIdx >= 0 && env.fishList[fishChaseIdx]) {
    env.fishList[fishChaseIdx].chasePos = null;
  }
  fishChaseIdx = -1;
}

function finishCatch(): void {
  const item = rollCatch(activeMood, save);
  save.codex[item.id] = (save.codex[item.id] ?? 0) + 1;
  if (item.kind === 'tea_ing') {
    save.ingredients[item.id] = (save.ingredients[item.id] ?? 0) + 1;
  }
  save.coins += item.coins;
  updateCoinsUI();
  const keepsakeSeal = evaluateKeepsakeSeal(save);
  persistSave(save);
  audio.playChime(783.99, 0.08, 1.1);
  resetFishing();

  document.getElementById('card-name')!.textContent = item.name;
  document.getElementById('card-sub')!.textContent =
    `${MOOD_PRESETS_3D[activeMood].label} · ${item.kind === 'keepsake' ? '水底故物' : item.kind === 'tea_ing' ? '入茶清材' : '莲池游鱼'}`;
  document.getElementById('card-stats')!.textContent = `估价 ${item.coins} 文${keepsakeSeal ? ' · 长卷落印！' : ''}`;
  document.getElementById('card-desc')!.textContent = item.desc;
  document.getElementById('card-fish-art')!.style.background =
    `radial-gradient(ellipse at 38% 45%, ${item.accent} 0%, ${item.color} 68%, #2e3f45 100%)`;
  catchCard.classList.add('open');
  if (keepsakeSeal) pushNote('壁上长卷', '残盏与竹信相映，终局茶方「雨歇 · 浮光茶」已浮现。');
  renderNotebook();
}

// Spiral Notebook rendering
function renderNotebook(): void {
  const seals = countSeals(save);
  const rainPct = Math.round(getRainAttenuation(save) * 100);
  document.getElementById('nb-mood-label')!.textContent = `${MOOD_PRESETS_3D[activeMood].label} · 莲塘茶亭`;
  document.getElementById('journal-summary')!.innerHTML =
    `<div>铜钱：<b>${save.coins} 文</b></div><div>招待：<b>${save.served} 盏</b></div><div>印章：<b>${seals} / 6</b></div><div>雨势：<b>${activeMood === 'rainy_night' ? `${rainPct}%` : '晴微'}</b></div>`;

  // Scroll seals
  document.getElementById('nb-panel-scroll')!.innerHTML = SCROLL_SEALS.map(s => {
    const ok = Boolean(save.seals[s.id]);
    return `<div class="seal-card ${ok ? 'unlocked' : ''}">
      <div class="seal-title">${s.title}</div>
      <div class="seal-desc">${ok ? `${s.revealedLine}<br/><em>${s.visualEffect}</em>` : `线索：${s.hint}`}</div>
      ${ok ? '<span class="seal-badge">已落印</span>' : ''}
    </div>`;
  }).join('');

  // Codex grid
  document.getElementById('nb-panel-codex')!.innerHTML = `<div class="dex-grid">${CATCH_TABLE.map(c => {
    const cnt = save.codex[c.id] ?? 0;
    return `<div class="dex-item ${cnt > 0 ? 'caught' : ''}">
      <div class="dex-swatch" style="background:linear-gradient(135deg,${c.color},${c.accent})"></div>
      <div class="dex-name">${cnt > 0 ? c.name : '未曾垂获'}</div>
      <div class="dex-meta">${cnt > 0 ? `已获 ${cnt} 次 · ${c.coins} 文` : c.mood === 'night' ? '雨夜现身' : c.mood === 'dawn' ? '晨雾现身' : c.mood === 'dusk' ? '暮霞现身' : '四季可见'}</div>
      ${cnt > 0 ? '<span class="dex-stamp">已捕获</span>' : ''}
    </div>`;
  }).join('')}</div>`;

  // Notes & Upgrades
  const notesPanel = document.getElementById('nb-panel-notes')!;
  notesPanel.innerHTML = `
    <div class="upgrade-row">
      <div><b>乌木钓竿</b><div class="note-meta">提升稀有鱼与故物上钩率</div></div>
      <button class="upgrade-btn" id="buy-rod" ${save.upgrades.ebony_rod || save.coins < 45 ? 'disabled' : ''}>${save.upgrades.ebony_rod ? '已备' : '45 文'}</button>
    </div>
    <div class="upgrade-row">
      <div><b>紫砂茶壶</b><div class="note-meta">每盏茶额外 +6 文茶资</div></div>
      <button class="upgrade-btn" id="buy-pot" ${save.upgrades.zisha_pot || save.coins < 50 ? 'disabled' : ''}>${save.upgrades.zisha_pot ? '已备' : '50 文'}</button>
    </div>
    ${save.notes.map(n => `<div class="note-entry"><div class="note-meta">${n.speaker} · ${n.mood}</div><div>${n.text}</div></div>`).join('')}
  `;
  document.getElementById('buy-rod')?.addEventListener('click', () => {
    if (save.coins >= 45 && !save.upgrades.ebony_rod) {
      save.coins -= 45;
      save.upgrades.ebony_rod = true;
      persistSave(save);
      updateCoinsUI();
      syncDecorVisibility();
      renderNotebook();
    }
  });
  document.getElementById('buy-pot')?.addEventListener('click', () => {
    if (save.coins >= 50 && !save.upgrades.zisha_pot) {
      save.coins -= 50;
      save.upgrades.zisha_pot = true;
      persistSave(save);
      updateCoinsUI();
      syncDecorVisibility();
      renderNotebook();
    }
  });
}

// Dawn ending sequence
function startEndingSequence(): void {
  endingActive = true;
  grandLanternT = 0;
  save.moodSetting = 'dawn_mist';
  activeMood = 'dawn_mist';
  save.endingSeen = true;
  persistSave(save);
  updateActiveMoodFromGuests();

  hudTl.classList.add('hidden');
  hudTr.classList.add('hidden');
  hudHint.classList.add('hidden');
  teaTray.classList.add('hidden');
  dialogueBar.classList.remove('show');
  ctxPrompt.classList.remove('show');
  env.grandLantern.visible = true;
  env.boatGroup.visible = true;

  if (cast) {
    (Object.keys(ENDING_LINEUP_3D) as CharacterId[]).forEach(id => {
      const p = ENDING_LINEUP_3D[id];
      const sp = cast!.sprites[id];
      const y = id === 'cat' || id === 'frog' ? p.y : getGroundHeight(p.x, p.z);
      sp.wrap.position.set(p.x, y, p.z);
      sp.wrap.visible = true;
      sp.setFlip(p.flipX);
    });
  }

  sequencer.start(
    6.5,
    [
      { at: 0.4, id: 'chime' },
      { at: 2.2, id: 'colophon' }
    ],
    cue => {
      if (cue === 'chime') audio.playChime(587.33, 0.08, 2.2);
      if (cue === 'colophon') endingOverlay.classList.remove('hidden');
    },
    () => {
      endingOverlay.classList.remove('hidden');
    }
  );
}

// Context interaction ([F] / Space / button)
function triggerContextAction(): void {
  if (!entered || endingActive) return;
  if (fishing.phase === 'bite') {
    fishing.phase = 'reeling';
    fishing.holding = true;
    biteBadge.classList.remove('show');
    reelBar.classList.add('show');
    audio.playPlop(true);
    return;
  }
  if (fishing.phase === 'reeling') {
    fishing.holding = true;
    return;
  }
  if (fishing.phase === 'waiting') {
    resetFishing();
    return;
  }
  const nearDock = isOnDock(player.x, player.z) || Math.hypot(player.x - 1.05, player.z - 5.2) < 2.1;
  const nearPav = Math.hypot(player.x - PAVILION_WORLD_POS.interactX, player.z - PAVILION_WORLD_POS.interactZ) < 2.8;
  if (nearDock) {
    startCast();
  } else if (nearPav) {
    const s = activeSeats[0] ?? activeSeats[1];
    if (s) openTeaTray(s);
  }
}

// UI event bindings
document.getElementById('btn-enter')!.addEventListener('click', () => {
  entered = true;
  titleOverlay.classList.add('fade-out');
  setTimeout(() => titleOverlay.classList.add('hidden'), 680);
  hudTl.classList.remove('hidden');
  hudTr.classList.remove('hidden');
  hudHint.classList.remove('hidden');
  if (!audio.enabled) {
    audio.toggle(MOOD_PRESETS_3D[activeMood].rainBase * getRainAttenuation(save));
    btnAudio.classList.add('active');
  }
  const g0 = activeSeats[0];
  if (g0) showDialogue(g0.tpl.id, g0.tpl.name, g0.tpl.arriveLines[0], 4.6);
});

document.querySelectorAll<HTMLButtonElement>('.mood-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const m = btn.dataset.mood as MoodSetting;
    save.moodSetting = m;
    persistSave(save);
    document.querySelectorAll('.mood-btn').forEach(b => b.classList.toggle('active', b === btn));
    updateActiveMoodFromGuests();
  });
});

document.querySelectorAll<HTMLButtonElement>('.res-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const rw = Number(btn.dataset.res);
    document.querySelectorAll('.res-btn').forEach(b => b.classList.toggle('active', b === btn));
    if (rw <= 0) {
      activeResW = 0;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      pixelPipe.setResolution(0, 0);
    } else {
      activeResW = rw;
      renderer.setPixelRatio(1);
      pixelPipe.setResolution(rw, Math.round(rw * (window.innerHeight / window.innerWidth)));
    }
  });
});

document.getElementById('btn-reset-cam')!.addEventListener('click', () => { camYaw = 0; camDist = 23.0; });
btnDecor.addEventListener('click', () => {
  decorMode = !decorMode;
  btnDecor.classList.toggle('active', decorMode);
  syncDecorVisibility();
});
document.getElementById('btn-journal')!.addEventListener('click', () => {
  renderNotebook();
  journalModal.classList.toggle('open');
});
document.getElementById('journal-close')!.addEventListener('click', () => journalModal.classList.remove('open'));
btnAudio.addEventListener('click', () => {
  const on = audio.toggle(MOOD_PRESETS_3D[activeMood].rainBase * getRainAttenuation(save));
  btnAudio.classList.toggle('active', on);
});
document.getElementById('tray-close')!.addEventListener('click', () => { teaTray.classList.add('hidden'); brewingSeat = null; });
btnPour.addEventListener('pointerdown', e => { e.stopPropagation(); pouring = true; });
window.addEventListener('pointerup', () => {
  if (pouring && selectedTea && brewingSeat) finishBrew();
  pouring = false;
  fishing.holding = false;
});
document.getElementById('card-ok')!.addEventListener('click', () => catchCard.classList.remove('open'));
document.getElementById('btn-end-stay')!.addEventListener('click', () => {
  endingActive = false;
  endingOverlay.classList.add('hidden');
  hudTl.classList.remove('hidden');
  hudTr.classList.remove('hidden');
  hudHint.classList.remove('hidden');
  env.grandLantern.visible = false;
  syncGuestVisibility();
});

document.querySelectorAll<HTMLButtonElement>('.nb-tab').forEach(tab => {
  tab.addEventListener('click', () => {
    const t = tab.dataset.tab!;
    document.querySelectorAll('.nb-tab').forEach(x => x.classList.toggle('active', x === tab));
    document.getElementById('nb-panel-scroll')!.classList.toggle('hidden', t !== 'scroll');
    document.getElementById('nb-panel-codex')!.classList.toggle('hidden', t !== 'codex');
    document.getElementById('nb-panel-notes')!.classList.toggle('hidden', t !== 'notes');
    document.getElementById('nb-right-title')!.textContent =
      t === 'scroll' ? '壁上长卷（六印）' : t === 'codex' ? '塘鱼与故物图鉴' : '茶客手记与器具';
  });
});

// Keyboard & Pointer controls
const keys = new Set<string>();
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (k === 'tab' && entered) {
    e.preventDefault();
    renderNotebook();
    journalModal.classList.toggle('open');
    return;
  }
  if ((k === 'f' || k === ' ') && entered) {
    e.preventDefault();
    if (!e.repeat) triggerContextAction();
    return;
  }
  keys.add(k);
});
window.addEventListener('keyup', e => {
  const k = e.key.toLowerCase();
  keys.delete(k);
  if (k === 'f' || k === ' ') fishing.holding = false;
});
ctxPrompt.addEventListener('pointerdown', e => { e.stopPropagation(); triggerContextAction(); });

const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.15);
let isDragging = false;
let dragMoved = false;
let lastPointerX = 0;

renderer.domElement.addEventListener('pointerdown', e => {
  if (!entered || journalModal.classList.contains('open') || catchCard.classList.contains('open')) return;
  isDragging = true;
  dragMoved = false;
  lastPointerX = e.clientX;
});
renderer.domElement.addEventListener('pointermove', e => {
  if (!isDragging) return;
  const dx = e.clientX - lastPointerX;
  if (Math.abs(dx) > 3) dragMoved = true;
  lastPointerX = e.clientX;
  camYaw = THREE.MathUtils.clamp(camYaw - dx * 0.0048, -0.68, 0.68);
});
renderer.domElement.addEventListener('pointerup', e => {
  if (!isDragging) return;
  isDragging = false;
  if (dragMoved || !entered || endingActive || journalModal.classList.contains('open') || catchCard.classList.contains('open')) return;
  if (fishing.phase === 'bite' || fishing.phase === 'reeling') {
    triggerContextAction();
    return;
  }
  const rect = renderer.domElement.getBoundingClientRect();
  ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(ndc, camera);

  // 1. Decor placement rings in 置 mode
  if (decorMode) {
    const rings = Object.values(env.anchorRings).filter(r => r.visible);
    const hits = raycaster.intersectObjects(rings, false);
    if (hits.length > 0) {
      const id = hits[0].object.userData.anchorId as string;
      const dec = DECOR_ANCHORS.find(d => d.id === id);
      if (dec && !save.anchors[id] && save.coins >= dec.cost) {
        save.coins -= dec.cost;
        save.anchors[id] = dec.itemId;
        persistSave(save);
        updateCoinsUI();
        syncDecorVisibility();
        audio.playChime(988, 0.06, 0.9);
        showDialogue('keeper', '庭院添景', `已于此处安置「${dec.itemName}」。`, 3.0);
      } else if (dec && save.coins < dec.cost) {
        showDialogue('keeper', '铜钱不足', `置办「${dec.itemName}」需 ${dec.cost} 文。`, 2.6);
      }
      return;
    }
  }

  // 2. Ground plane interactions
  const hit = new THREE.Vector3();
  if (raycaster.ray.intersectPlane(dragPlane, hit)) {
    // Sleeping dock cat Easter egg
    if (Math.hypot(hit.x - PIER_CAT_3D.x, hit.z - PIER_CAT_3D.z) < 0.8) {
      catPurrTimer = 2.0;
      audio.playCatPurr();
      showDialogue('cat', '打盹橘猫', '呼噜呼噜……耳朵轻轻抖了一下。', 2.6);
      return;
    }
    // Stone lantern flare Easter egg
    if (Math.hypot(hit.x - STONE_LANTERN_3D.x, hit.z - STONE_LANTERN_3D.z) < 0.8) {
      lanternFlare = 1.0;
      audio.playChime(659, 0.04, 0.6);
      return;
    }
    // Wind chime Easter egg
    if (save.anchors.eave_chime && Math.hypot(hit.x - CHIME_3D.x, hit.z - CHIME_3D.z) < 0.9) {
      chimeSwing = 1.0;
      audio.playChime(1318, 0.06, 1.4);
      return;
    }
    // Seated guest click opens tea tray
    const clickedSeat = activeSeats.find((s, idx) => {
      if (!s) return false;
      const pos = VERANDA_SEATS_3D[idx];
      return Math.hypot(hit.x - pos.x, hit.z - pos.z) < 0.95;
    });
    if (clickedSeat) {
      openTeaTray(clickedSeat);
      return;
    }

    if (isWalkable(hit.x, hit.z)) {
      player.target = { x: hit.x, z: hit.z };
      targetRing.position.set(hit.x, getGroundHeight(hit.x, hit.z) + 0.05, hit.z);
      (targetRing.material as THREE.MeshBasicMaterial).opacity = 0.85;
      if (fishing.phase !== 'idle') resetFishing();
    } else if (Math.hypot(hit.x - 1.95, hit.z - 1.95) < 4.2 && (isOnDock(player.x, player.z) || Math.hypot(player.x - 1.05, player.z - 5.2) < 2.5)) {
      startCast();
    }
  }
});

renderer.domElement.addEventListener('wheel', e => {
  camDist = THREE.MathUtils.clamp(camDist + e.deltaY * 0.009, 11.5, 24.5);
}, { passive: true });

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  if (pixelPipe.enabled) {
    pixelPipe.setResolution(activeResW, Math.round(activeResW * (window.innerHeight / window.innerWidth)));
  } else {
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
});

// Initialize cast sprites & starting state
updateCoinsUI();
syncDecorVisibility();
loadCastSprites(scene, './sprites/cast_sheet.png').then(loaded => {
  cast = loaded;
  spawnGuest(0, 'cat');
  spawnGuest(1, 'frog');
  syncGuestVisibility();
  player.y = getGroundHeight(player.x, player.z);
  cast.sprites.keeper.wrap.position.set(player.x, player.y, player.z);
  syncDecorVisibility();
  if (previewEnding) {
    entered = true;
    titleOverlay.classList.add('hidden');
    startEndingSequence();
  }
}).catch(() => {});

// Main render & gameplay loop
const clock = new THREE.Clock();
let elapsed = 0;

function animate(): void {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, clock.getDelta());
  elapsed += dt;

  audio.tick(dt);
  sequencer.update(dt);

  // Smooth mood transition
  const tgt = MOOD_PRESETS_3D[activeMood];
  const lf = Math.min(1, dt * 3.0);
  curMood.bg.lerp(new THREE.Color(tgt.bg), lf);
  curMood.fog.lerp(new THREE.Color(tgt.fog), lf);
  curMood.fogDensity = THREE.MathUtils.lerp(curMood.fogDensity, tgt.fogDensity, lf);
  curMood.hemiSky.lerp(new THREE.Color(tgt.hemiSky), lf);
  curMood.hemiGround.lerp(new THREE.Color(tgt.hemiGround), lf);
  curMood.hemiInt = THREE.MathUtils.lerp(curMood.hemiInt, tgt.hemiInt, lf);
  curMood.sunCol.lerp(new THREE.Color(tgt.sunCol), lf);
  curMood.sunInt = THREE.MathUtils.lerp(curMood.sunInt, tgt.sunInt, lf);
  curMood.sunPos.lerp(new THREE.Vector3(...tgt.sunPos), lf);
  curMood.waterShallow.lerp(new THREE.Color(tgt.waterShallow), lf);
  curMood.waterDeep.lerp(new THREE.Color(tgt.waterDeep), lf);
  curMood.skyReflect.lerp(new THREE.Color(tgt.skyReflect), lf);
  curMood.foam.lerp(new THREE.Color(tgt.foam), lf);
  curMood.lanternLight = THREE.MathUtils.lerp(curMood.lanternLight, tgt.lanternLight, lf);
  curMood.emissive = THREE.MathUtils.lerp(curMood.emissive, tgt.emissive, lf);
  curMood.rain = THREE.MathUtils.lerp(curMood.rain, tgt.rainBase * getRainAttenuation(save), lf);
  curMood.fireflies = THREE.MathUtils.lerp(curMood.fireflies, tgt.fireflies + (save.anchors.pav_incense ? 0.2 : 0), lf);

  (scene.background as THREE.Color).copy(curMood.bg);
  (scene.fog as THREE.FogExp2).color.copy(curMood.fog);
  (scene.fog as THREE.FogExp2).density = curMood.fogDensity;
  hemi.color.copy(curMood.hemiSky);
  hemi.groundColor.copy(curMood.hemiGround);
  hemi.intensity = curMood.hemiInt;
  sun.color.copy(curMood.sunCol);
  sun.intensity = curMood.sunInt;
  sun.position.copy(curMood.sunPos);

  lanternFlare = Math.max(0, lanternFlare - dt * 1.4);
  chimeSwing = Math.max(0, chimeSwing - dt * 0.8);
  catPurrTimer = Math.max(0, catPurrTimer - dt);

  const flick = 0.92 + Math.sin(elapsed * 6.5) * 0.08;
  arch.shojiMat.emissiveIntensity = curMood.emissive * 0.85;
  arch.lanternMat.emissiveIntensity = 0.35 + curMood.emissive;
  arch.windowLight.intensity = curMood.lanternLight * 0.9 * flick;
  arch.phLight.intensity = curMood.lanternLight * 0.55 * flick;
  arch.slLight.intensity = (curMood.lanternLight * 0.65 + lanternFlare * 5.0) * flick;
  arch.slFireMat.emissiveIntensity = 0.35 + curMood.emissive + lanternFlare * 0.9;
  arch.brazierLight.intensity = save.seals.seal_tanuki ? 3.8 * flick : curMood.lanternLight * 0.25;
  arch.brazierMat.emissiveIntensity = save.seals.seal_tanuki ? 1.5 : 0.4;
  arch.floorLampLight.intensity = save.anchors.pav_scroll_lamp ? curMood.lanternLight * 0.65 * flick : 0;
  arch.yardLanternLight.intensity = save.anchors.yard_lantern ? curMood.lanternLight * 0.6 * flick : 0;
  terrain.dockLight.intensity = curMood.lanternLight * 0.9 * flick;
  terrain.dockLanternMat.emissiveIntensity = 0.35 + curMood.emissive;
  arch.lanterns.forEach((lt, idx) => {
    lt.holder.rotation.z = Math.sin(elapsed * 1.4 + idx * 2.1) * 0.09;
    lt.light.intensity = curMood.lanternLight * 0.65 * flick;
  });
  arch.chimeGroup.rotation.z = Math.sin(elapsed * 3.8) * (0.06 + chimeSwing * 0.45);
  terrain.pierCatGroup.scale.y = catPurrTimer > 0 ? 1 + Math.sin(elapsed * 20) * 0.08 : 1;

  env.pondLanterns.forEach(pl => {
    pl.group.position.y = WATER_LEVEL + 0.04 + Math.sin(elapsed * 1.5 + pl.group.position.x) * 0.025;
    pl.light.intensity = pl.group.visible ? curMood.lanternLight * 0.65 * flick : 0;
    pl.coreMat.emissiveIntensity = 0.4 + curMood.emissive;
  });

  if (env.boatGroup.visible) {
    env.boatGroup.position.y = WATER_LEVEL + 0.02 + Math.sin(elapsed * 1.4) * 0.02;
    env.boatGroup.rotation.z = Math.sin(elapsed * 1.1) * 0.025;
    env.boatLight.intensity = curMood.lanternLight * 0.6 * flick;
  }

  if (endingActive) {
    grandLanternT = Math.min(1, grandLanternT + dt * 0.14);
    env.grandLantern.position.set(0.9 + grandLanternT * 1.45, WATER_LEVEL + 0.06, 2.45 + grandLanternT * 0.25);
    env.grandLanternLight.intensity = 6.5 * flick;
  }

  // Water uniforms & waterfall scroll
  env.waterUniforms.uTime.value = elapsed;
  env.waterUniforms.uShallow.value.copy(curMood.waterShallow);
  env.waterUniforms.uDeep.value.copy(curMood.waterDeep);
  env.waterUniforms.uSkyColor.value.copy(curMood.skyReflect);
  env.waterUniforms.uFoamColor.value.copy(curMood.foam);
  env.waterUniforms.uLanternGlow.value = curMood.lanternLight / 10.5;
  env.waterUniforms.uRainFactor.value = curMood.rain;

  terrain.waterfallTex.offset.y -= dt * 1.35;
  terrain.wfMat.emissiveIntensity = curMood.rain > 0.2 ? 0.04 : 0.16;
  terrain.upperPoolMat.color.copy(curMood.waterShallow);
  terrain.upperPoolMat.emissiveIntensity = curMood.rain > 0.2 ? 0.02 : 0.08;
  terrain.foamMat.color.copy(curMood.foam);
  terrain.foamGroup.children.forEach((f, idx) => f.scale.setScalar(0.8 + Math.sin(elapsed * 4.5 + idx) * 0.25));

  env.treeCanopies.forEach(tc => { tc.canopy.rotation.z = Math.sin(elapsed * 1.15 + tc.phase) * 0.03; });
  env.lilyPads.forEach(lp => { lp.group.position.y = lp.baseY + Math.sin(elapsed * 1.4 + lp.phase) * 0.018; });

  arch.smokePuffs.forEach(sp => {
    sp.t = (sp.t + dt * 0.22) % 1;
    sp.mesh.position.set(
      -4.75 + Math.sin(elapsed * 0.9 + sp.t * 4) * 0.25 + sp.t * 0.7,
      5.1 + sp.t * 2.1,
      -2.65 - sp.t * 0.35
    );
    sp.mesh.scale.setScalar(0.6 + sp.t * 1.35);
    sp.mat.opacity = (1 - sp.t) * 0.45;
  });

  for (const f of env.fishList) {
    if (f.chasePos) {
      const dx = f.chasePos.x - f.mesh.position.x;
      const dz = f.chasePos.z - f.mesh.position.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.22) {
        f.mesh.position.x += (dx / d) * dt * 1.4;
        f.mesh.position.z += (dz / d) * dt * 1.4;
        f.mesh.rotation.y = Math.atan2(dx, dz);
      }
    } else {
      f.angle += f.speed * dt;
      const nx = 1.95 + Math.cos(f.angle) * f.r * 1.12;
      const nz = 1.95 + Math.sin(f.angle) * f.r * 0.85;
      const dx = nx - f.mesh.position.x;
      const dz = nz - f.mesh.position.z;
      f.mesh.position.set(nx, f.y + Math.sin(elapsed * 2 + f.phase) * 0.04, nz);
      f.mesh.rotation.y = Math.atan2(dx, dz);
    }
    f.tail.rotation.y = Math.sin(elapsed * 8.5 + f.phase) * 0.42;
  }

  // Player movement
  if (entered && !endingActive && !journalModal.classList.contains('open') && !catchCard.classList.contains('open')) {
    let ix = 0, iz = 0;
    if (keys.has('a') || keys.has('arrowleft')) ix -= 1;
    if (keys.has('d') || keys.has('arrowright')) ix += 1;
    if (keys.has('w') || keys.has('arrowup')) iz -= 1;
    if (keys.has('s') || keys.has('arrowdown')) iz += 1;

    if (ix !== 0 || iz !== 0) {
      player.target = null;
      if (fishing.phase !== 'idle') resetFishing();
      const len = Math.hypot(ix, iz);
      ix /= len; iz /= len;
      const isRun = keys.has('shift');
      const spd = isRun ? 4.8 : 2.95;
      const nx = player.x + ix * spd * dt;
      const nz = player.z + iz * spd * dt;
      if (isWalkable(nx, player.z)) player.x = nx;
      if (isWalkable(player.x, nz)) player.z = nz;
      player.moving = true;
      player.running = isRun;
      if (Math.abs(ix) > 0.1) player.facingNeg = ix < 0;
    } else if (player.target) {
      const dx = player.target.x - player.x;
      const dz = player.target.z - player.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.12) {
        player.target = null;
        player.moving = false;
      } else {
        const isRun = d > 2.8;
        const spd = isRun ? 4.5 : 3.0;
        const nx = player.x + (dx / d) * spd * dt;
        const nz = player.z + (dz / d) * spd * dt;
        if (isWalkable(nx, nz)) { player.x = nx; player.z = nz; }
        else player.target = null;
        player.moving = true;
        player.running = isRun;
        if (Math.abs(dx) > 0.05) player.facingNeg = dx < 0;
      }
    } else {
      player.moving = false;
      player.running = false;
    }
  }
  player.y = THREE.MathUtils.lerp(player.y, getGroundHeight(player.x, player.z), Math.min(1, dt * 14));
  (targetRing.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (targetRing.material as THREE.MeshBasicMaterial).opacity - dt * 1.4);

  // Brewing pour tick
  if (pouring && selectedTea) {
    pourVal = Math.min(1, pourVal + dt * 0.42);
    pourFill.style.width = `${(pourVal * 100).toFixed(1)}%`;
    if (Math.random() < dt * 8) audio.playPourTick();
    if (pourVal >= 1) finishBrew();
  }

  // Fishing phase updates
  if (fishing.phase === 'waiting') {
    fishing.timer -= dt;
    bobberGroup.position.y = WATER_LEVEL + 0.03 + Math.sin(elapsed * 4.5) * 0.035;
    if (fishing.timer <= 0) {
      fishing.phase = 'bite';
      fishing.timer = 2.6;
      biteBadge.classList.add('show');
      audio.playPlop();
    }
  } else if (fishing.phase === 'bite') {
    fishing.timer -= dt;
    bobberGroup.position.y = WATER_LEVEL - 0.06 + Math.sin(elapsed * 18) * 0.04;
    if (fishing.timer <= 0) resetFishing();
  } else if (fishing.phase === 'reeling') {
    const rodMult = save.upgrades.ebony_rod ? 0.68 : 0.56;
    fishing.progress += (fishing.holding ? rodMult : -0.22) * dt;
    reelFill.style.width = `${Math.max(0, Math.min(100, fishing.progress * 100))}%`;
    bobberGroup.position.y = WATER_LEVEL - 0.03 + Math.sin(elapsed * 16) * 0.05;
    if (fishing.progress >= 1) finishCatch();
    else if (fishing.progress <= 0) resetFishing();
  }

  if (fishingLine.visible) {
    const start = new THREE.Vector3(player.x + (player.facingNeg ? -0.8 : 0.8), player.y + 1.45, player.z);
    const end = bobberGroup.position.clone();
    const mid = start.clone().lerp(end, 0.5);
    mid.y += fishing.phase === 'reeling' ? 0.15 : 0.65;
    lineGeo.setFromPoints([start, mid, end]);
  }

  // Dual toast rotation & guest serve departure
  if (entered && !endingActive) {
    if (dualToastTimer > 0) {
      dualToastTimer -= dt;
      if (dualToastTimer <= 0) {
        activeSeats.forEach(s => { if (s && s.state === 'toasting') s.state = 'seated'; });
      }
    } else {
      dualToastCooldown -= dt;
      if (dualToastCooldown <= 0 && activeSeats[0] && activeSeats[1] && activeSeats[0].state === 'seated' && activeSeats[1].state === 'seated') {
        triggerDualToast();
        dualToastCooldown = 14.0;
      }
    }
    activeSeats.forEach((s, idx) => {
      if (s && s.state === 'served') {
        s.serveTimer -= dt;
        if (s.serveTimer <= 0) {
          spawnGuest(idx as 0 | 1);
          syncGuestVisibility();
        }
      }
    });
  }

  if (dlgTimer > 0) {
    dlgTimer -= dt;
    if (dlgTimer <= 0) dialogueBar.classList.remove('show');
  }

  // Contextual action prompt
  if (entered && !endingActive) {
    const nearDock = isOnDock(player.x, player.z) || Math.hypot(player.x - 1.05, player.z - 5.2) < 2.1;
    const nearPav = Math.hypot(player.x - PAVILION_WORLD_POS.interactX, player.z - PAVILION_WORLD_POS.interactZ) < 2.8;
    if (fishing.phase === 'bite') { ctxPrompt.textContent = '[F] 提竿！'; ctxPrompt.classList.add('show'); }
    else if (fishing.phase === 'reeling') { ctxPrompt.textContent = '按住 [F] / 点击 收线'; ctxPrompt.classList.add('show'); }
    else if (nearDock && fishing.phase === 'idle') { ctxPrompt.textContent = '[F] 抛竿垂钓'; ctxPrompt.classList.add('show'); }
    else if (nearPav && fishing.phase === 'idle') { ctxPrompt.textContent = '[F] 沏茶招待'; ctxPrompt.classList.add('show'); }
    else ctxPrompt.classList.remove('show');
  }

  // Update HD-2D billboard sprites
  if (cast) {
    const kp = cast.sprites.keeper;
    kp.wrap.position.set(player.x, player.y, player.z);
    kp.setFlip(player.facingNeg);
    if (endingActive) {
      kp.setTex(kp.toastTexs[Math.floor(elapsed * 4) % 4]);
    } else if (player.moving) {
      player.stride += dt * (player.running ? 14 : 9);
      const frames = player.running ? kp.runTexs : kp.walkTexs;
      kp.setTex(frames[Math.floor(player.stride) % 4]);
    } else {
      kp.setTex(kp.idleTex);
    }
    cast.rodGroup.position.x = player.facingNeg ? -0.32 : 0.32;

    if (endingActive) {
      (['cat', 'frog', 'scholar', 'tanuki', 'fox'] as GuestId[]).forEach(id => {
        const sp = cast!.sprites[id];
        sp.setTex(sp.toastTexs[Math.floor(elapsed * 4) % 4]);
      });
    } else {
      activeSeats.forEach(s => {
        if (!s) return;
        const sp = cast!.sprites[s.tpl.id];
        sp.setTex(s.state === 'toasting' ? sp.toastTexs[Math.floor(elapsed * 4) % 4] : sp.idleTex);
      });
    }

    (Object.values(cast.sprites)).forEach(sp => {
      sp.wrap.rotation.y = Math.atan2(camera.position.x - sp.wrap.position.x, camera.position.z - sp.wrap.position.z);
    });
  }

  // Falling 3D rain streaks
  rainMat.opacity = curMood.rain * 0.42;
  if (curMood.rain > 0.02) {
    const arr = rainGeo.attributes.position.array as Float32Array;
    for (let i = 0; i < RAIN_COUNT; i++) {
      const d = rainDrops[i];
      d.y -= d.speed * dt;
      d.x -= dt * 2.2;
      if (d.y < -0.5) { d.y = 9.5 + Math.random() * 2; d.x = (Math.random() - 0.5) * 20; }
      arr[i * 6] = d.x; arr[i * 6 + 1] = d.y; arr[i * 6 + 2] = d.z;
      arr[i * 6 + 3] = d.x - 0.14; arr[i * 6 + 4] = d.y + 0.72; arr[i * 6 + 5] = d.z;
    }
    rainGeo.attributes.position.needsUpdate = true;
  }

  // Fireflies
  ffMat.opacity = curMood.fireflies * (0.68 + Math.sin(elapsed * 2.8) * 0.25);
  if (curMood.fireflies > 0.02) {
    const arr = ffGeo.attributes.position.array as Float32Array;
    for (let i = 0; i < FIREFLY_COUNT; i++) {
      const s = ffSeeds[i];
      arr[i * 3] = s.x + Math.sin(elapsed * 0.7 + s.p) * 0.48;
      arr[i * 3 + 1] = s.y + Math.cos(elapsed * 1.1 + s.p * 1.3) * 0.28;
      arr[i * 3 + 2] = s.z + Math.sin(elapsed * 0.8 + s.p * 0.7) * 0.42;
    }
    ffGeo.attributes.position.needsUpdate = true;
  }

  // Smooth elevated diorama camera
  const lookAt = new THREE.Vector3(
    THREE.MathUtils.lerp(-0.25, player.x * 0.3, 0.38),
    0.72,
    THREE.MathUtils.lerp(0.08, player.z * 0.28, 0.38)
  );
  camera.position.lerp(
    new THREE.Vector3(
      lookAt.x + Math.sin(camYaw) * camDist * 0.72,
      camDist * 0.70,
      lookAt.z + Math.cos(camYaw) * camDist * 0.78
    ),
    Math.min(1, dt * 4.5)
  );
  camera.lookAt(lookAt);

  // Render True Pixelated-3D frame (skip water/particles/sprites/underwater props in outline pass)
  const hiddenInOutline: THREE.Object3D[] = [
    env.waterMesh,
    terrain.foamGroup,
    ...terrain.subRockMeshes,
    ...env.fishList.map(f => f.mesh),
    ...Object.values(env.anchorRings),
    rainLines,
    fireflies,
    fishingLine,
    targetRing,
    bobberGroup
  ];
  if (cast) Object.values(cast.sprites).forEach(sp => hiddenInOutline.push(sp.wrap));
  pixelPipe.render(scene, camera, hiddenInOutline, MOOD_PRESETS_3D[activeMood].outlineHex);
}

animate();
