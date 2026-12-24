import assert from 'node:assert/strict';
import test from 'node:test';
import { createDefaultSave, loadSave } from '../src/core/save.ts';
import { canReach, SEATS, CAST_STAND_POS, isWaterCastable } from '../src/world/courtyardMap.ts';
import { GUESTS, DUAL_TOAST_LINES, findDualToast } from '../src/gameplay/data.ts';
import { getCatchPoolForMood, rollCatch } from '../src/gameplay/fishing.ts';
import {
  countSeals,
  getRainAttenuation,
  evaluateServeSeals,
  evaluateKeepsakeSeal,
  shouldUnlockDawnTea,
  shouldTriggerEnding
} from '../src/gameplay/scrollSystem.ts';

test('walkability connects fishing pier to both pavilion seats', () => {
  assert.equal(canReach(CAST_STAND_POS.x, CAST_STAND_POS.y, SEATS[0].x, SEATS[0].y), true);
  assert.equal(canReach(CAST_STAND_POS.x, CAST_STAND_POS.y, SEATS[1].x, SEATS[1].y), true);
  assert.equal(isWaterCastable(170, 230), false); // on wooden pier
  assert.equal(isWaterCastable(320, 300), true);  // open foreground pond
});

test('all 10 guest pairs have unique dual toast dialogues', () => {
  assert.equal(DUAL_TOAST_LINES.length, 10);
  for (let i = 0; i < GUESTS.length; i++) {
    for (let j = i + 1; j < GUESTS.length; j++) {
      const a = GUESTS[i].id;
      const b = GUESTS[j].id;
      const line = findDualToast(a, b);
      assert.ok(line, `missing dual toast line for ${a} x ${b}`);
      assert.ok(line!.line.length > 8);
    }
  }
});

test('weather-specific fish pools respect mood', () => {
  const dawnIds = getCatchPoolForMood('dawn_mist').map(c => c.id);
  const nightIds = getCatchPoolForMood('rainy_night').map(c => c.id);
  const duskIds = getCatchPoolForMood('dusk_glow').map(c => c.id);
  assert.ok(dawnIds.includes('snow_koi'));
  assert.ok(!dawnIds.includes('lantern_fish'));
  assert.ok(nightIds.includes('lantern_fish'));
  assert.ok(duskIds.includes('amber_dace'));

  const save = createDefaultSave();
  const picked = rollCatch('rainy_night', save, () => 0.5);
  assert.ok(picked.id);
});

test('scroll seals attenuate rain monotonically and unlock dawn tea ending', () => {
  const save = createDefaultSave();
  assert.equal(countSeals(save), 0);
  const r0 = getRainAttenuation(save);

  evaluateServeSeals(save, { guestId: 'cat', teaId: 'lotus_dew', mood: 'rainy_night', isPerfect: false });
  evaluateServeSeals(save, { guestId: 'frog', teaId: 'biluo', mood: 'dawn_mist', isPerfect: false });
  evaluateServeSeals(save, { guestId: 'scholar', teaId: 'charcoal_puerh', mood: 'rainy_night', isPerfect: false });
  evaluateServeSeals(save, { guestId: 'fox', teaId: 'osmanthus_moon', mood: 'dusk_glow', isPerfect: false });
  evaluateServeSeals(save, { guestId: 'tanuki', teaId: 'biluo', mood: 'celadon_day', isPerfect: true });
  evaluateServeSeals(save, { guestId: 'tanuki', teaId: 'charcoal_puerh', mood: 'celadon_day', isPerfect: true });

  assert.equal(countSeals(save), 5);
  assert.ok(getRainAttenuation(save) < r0);
  assert.equal(shouldUnlockDawnTea(save), true);

  save.codex.old_cup = 1;
  save.codex.drift_letter = 1;
  assert.equal(evaluateKeepsakeSeal(save), 'seal_letter');
  assert.equal(countSeals(save), 6);
  assert.equal(shouldTriggerEnding(save, 'dawn_tea'), true);
});

test('loadSave falls back cleanly on corrupt JSON', () => {
  const fallback = loadSave('{bad json');
  assert.equal(fallback.version, 1);
  assert.ok(fallback.coins > 0);
});

test('all 14 decor anchors map cleanly onto 3D diorama coordinates', async () => {
  const { DECOR_ANCHORS } = await import('../src/gameplay/data.ts');
  const { DECOR_ANCHORS_3D } = await import('../src/diorama/dioramaData.ts');
  assert.equal(DECOR_ANCHORS.length, 14);
  for (const a of DECOR_ANCHORS) {
    const p = DECOR_ANCHORS_3D[a.id];
    assert.ok(p, `missing 3D anchor coordinates for ${a.id}`);
    assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z));
  }
});
