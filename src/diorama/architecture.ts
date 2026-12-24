import * as THREE from 'three';
import type { PixelTextures } from './textures.ts';
import { getTerrainY } from './terrain.ts';
import { CHIME_3D, DECOR_ANCHORS_3D, PAVILION_WORLD_POS, PET_HOUSE_3D, STONE_LANTERN_3D } from './dioramaData.ts';

export interface ArchitectureBundle {
  shojiMat: THREE.MeshStandardMaterial;
  lanternMat: THREE.MeshStandardMaterial;
  lanterns: Array<{ holder: THREE.Group; light: THREE.PointLight }>;
  windowLight: THREE.PointLight;
  phLight: THREE.PointLight;
  slFireMat: THREE.MeshStandardMaterial;
  slLight: THREE.PointLight;
  smokePuffs: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; t: number }>;
  teapotMat: THREE.MeshStandardMaterial;
  brazierMat: THREE.MeshStandardMaterial;
  brazierLight: THREE.PointLight;
  chimeGroup: THREE.Group;
  sweetPlate: THREE.Group;
  incenseGroup: THREE.Group;
  floorLamp: THREE.Group;
  floorLampLight: THREE.PointLight;
  yardPine: THREE.Group;
  yardLantern: THREE.Group;
  yardLanternLight: THREE.PointLight;
  yardBamboo: THREE.Group;
  cornerPlum: THREE.Group;
  pavPos: THREE.Vector3;
}

/** Build angled 3D Jiangnan Tea Pavilion, pet shelter, stone lantern, fence, and interactive decor meshes. */
export function buildArchitecture(scene: THREE.Scene, tex: PixelTextures): ArchitectureBundle {
  const pavGroup = new THREE.Group();
  const basePos = PAVILION_WORLD_POS;
  pavGroup.position.set(basePos.x, basePos.y, basePos.z);
  pavGroup.rotation.y = -0.38;

  const stoneMat = new THREE.MeshStandardMaterial({ map: tex.stoneWall, roughness: 0.9 });
  const plankTex = tex.planks.clone();
  plankTex.needsUpdate = true;
  plankTex.repeat.set(2, 1.5);
  const plankMat = new THREE.MeshStandardMaterial({ map: plankTex, roughness: 0.8 });
  const woodDarkMat = new THREE.MeshStandardMaterial({ color: 0x563723, roughness: 0.88 });
  const plasterMat = new THREE.MeshStandardMaterial({ map: tex.plaster, roughness: 0.86 });
  const roofMat = new THREE.MeshStandardMaterial({ map: tex.roofTile, roughness: 0.78, color: 0xd0e2ea, side: THREE.DoubleSide });
  const warmRoofMat = new THREE.MeshStandardMaterial({ map: tex.roofTile, roughness: 0.75, color: 0xe3b973 });
  const shojiMat = new THREE.MeshStandardMaterial({
    map: tex.shoji,
    emissive: 0xffbc5e,
    emissiveIntensity: 0.25,
    roughness: 0.55
  });

  // Stone foundation & raised veranda deck
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.56, 3.6), stoneMat);
  plinth.position.set(0, -0.02, 0.15);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  pavGroup.add(plinth);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(4.55, 0.14, 3.85), plankMat);
  deck.position.set(0, 0.3, 0.25);
  deck.castShadow = true;
  deck.receiveShadow = true;
  pavGroup.add(deck);

  for (let i = 0; i < 2; i++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.16, 0.42), i === 0 ? stoneMat : plankMat);
    step.position.set(0.25, 0.08 + i * 0.14, 2.58 - i * 0.34);
    step.castShadow = true;
    step.receiveShadow = true;
    pavGroup.add(step);
  }

  // Plaster body + glowing shoji screens + columns
  const cabinBody = new THREE.Mesh(new THREE.BoxGeometry(3.45, 1.95, 2.25), plasterMat);
  cabinBody.position.set(0, 1.32, -0.45);
  cabinBody.castShadow = true;
  cabinBody.receiveShadow = true;
  pavGroup.add(cabinBody);

  const shojiFront = new THREE.Mesh(new THREE.PlaneGeometry(2.85, 1.48), shojiMat);
  shojiFront.position.set(0, 1.18, 0.69);
  pavGroup.add(shojiFront);

  const shojiSide = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 0.95), shojiMat);
  shojiSide.position.set(1.74, 1.35, -0.4);
  shojiSide.rotation.y = Math.PI / 2;
  pavGroup.add(shojiSide);

  const beam = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.18, 0.18), woodDarkMat);
  beam.position.set(0, 2.26, 1.85);
  beam.castShadow = true;
  pavGroup.add(beam);

  [[-1.95, 1.85], [1.95, 1.85], [-1.95, -1.65], [1.95, -1.65], [-0.55, 1.85], [1.05, 1.85]].forEach(([cx, cz]) => {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 2.0, 8), woodDarkMat);
    col.position.set(cx, 1.32, cz);
    col.castShadow = true;
    pavGroup.add(col);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.14, 8), stoneMat);
    base.position.set(cx, 0.42, cz);
    pavGroup.add(base);
  });

  const railL = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.09, 0.09), woodDarkMat);
  railL.position.set(-1.26, 0.85, 1.88);
  pavGroup.add(railL);
  const railR = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.09, 0.09), woodDarkMat);
  railR.position.set(1.5, 0.85, 1.88);
  pavGroup.add(railR);

  // Curved flying-eave Jiangnan clay-tile roof (t clamped strictly to [0, 1] -> zero NaN vertices!)
  function makeCurvedSlope(signZ: number): THREE.Mesh {
    const g = new THREE.PlaneGeometry(5.65, 2.95, 16, 10);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const ly = pos.getY(i);
      const t = Math.max(0, Math.min(1, (1.475 - ly) / 2.95));
      const sag = Math.pow(t, 1.35) * 1.48;
      const cornerFactor = Math.pow(Math.min(1, Math.abs(lx) / 2.825), 2.8) * Math.pow(t, 1.5);
      const y = 1.62 - sag + cornerFactor * 0.46;
      const z = signZ * (t * 2.55 + cornerFactor * 0.22);
      pos.setXYZ(i, lx, y, z);
    }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, roofMat);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }

  const roofWrap = new THREE.Group();
  roofWrap.position.set(0, 2.28, 0.08);
  roofWrap.add(makeCurvedSlope(1));
  roofWrap.add(makeCurvedSlope(-1));

  const gableInner = new THREE.Mesh(new THREE.BoxGeometry(3.52, 0.85, 2.38), woodDarkMat);
  gableInner.position.set(0, 0.45, 0);
  roofWrap.add(gableInner);

  const ridge = new THREE.Mesh(new THREE.BoxGeometry(5.85, 0.28, 0.34), woodDarkMat);
  ridge.position.set(0, 1.66, 0);
  ridge.castShadow = false;
  roofWrap.add(ridge);

  [-2.9, 2.9].forEach(rx => {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.48, 0.36), warmRoofMat);
    fin.position.set(rx, 1.84, 0);
    fin.rotation.z = rx > 0 ? -0.25 : 0.25;
    fin.castShadow = true;
    roofWrap.add(fin);
  });
  pavGroup.add(roofWrap);

  const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.46, 1.25, 0.46), stoneMat);
  chimney.position.set(-1.6, 3.65, -0.75);
  chimney.castShadow = true;
  pavGroup.add(chimney);
  const chimneyCap = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.14, 0.62), woodDarkMat);
  chimneyCap.position.set(-1.6, 4.3, -0.75);
  pavGroup.add(chimneyCap);

  // Veranda tea table + teapot (zisha upgrade) + brazier (seal_tanuki permanent ember)
  const table = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.34, 0.65), woodDarkMat);
  table.position.set(-0.95, 0.56, 1.18);
  table.castShadow = true;
  pavGroup.add(table);

  const teapotMat = new THREE.MeshStandardMaterial({ color: 0xc2d4cc, roughness: 0.4 });
  const teapot = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), teapotMat);
  teapot.position.set(-0.95, 0.8, 1.18);
  pavGroup.add(teapot);

  const sweetPlate = new THREE.Group();
  const plateMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.14, 0.04, 8),
    new THREE.MeshStandardMaterial({ color: 0xf2ece1, roughness: 0.5 })
  );
  sweetPlate.add(plateMesh);
  [-0.06, 0.06].forEach(ox => {
    const cake = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.06, 0.08),
      new THREE.MeshStandardMaterial({ color: 0xe8b858, roughness: 0.8 })
    );
    cake.position.set(ox, 0.04, 0);
    sweetPlate.add(cake);
  });
  sweetPlate.position.set(-0.68, 0.76, 1.16);
  sweetPlate.visible = false;
  pavGroup.add(sweetPlate);

  const brazierMat = new THREE.MeshStandardMaterial({ color: 0xd6522d, emissive: 0xff6e2b, emissiveIntensity: 0.3 });
  const brazier = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.24, 8), new THREE.MeshStandardMaterial({ color: 0x3b3533 }));
  brazier.position.set(1.42, 0.49, 1.05);
  pavGroup.add(brazier);
  const coals = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.06, 8), brazierMat);
  coals.position.set(1.42, 0.61, 1.05);
  pavGroup.add(coals);
  const brazierLight = new THREE.PointLight(0xff8c42, 0, 4.5, 1.5);
  brazierLight.position.set(1.42, 0.85, 1.05);
  pavGroup.add(brazierLight);

  // Hanging swaying lanterns + real PointLights
  const lanterns: Array<{ holder: THREE.Group; light: THREE.PointLight }> = [];
  const lanternMat = new THREE.MeshStandardMaterial({
    color: 0xffd073,
    emissive: 0xff9f38,
    emissiveIntensity: 0.55,
    roughness: 0.35
  });
  [[-1.85, 1.98, 2.15], [1.85, 1.98, 2.15]].forEach(([lx, ly, lz]) => {
    const holder = new THREE.Group();
    holder.position.set(lx, ly + 0.35, lz);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.35, 4), woodDarkMat);
    cord.position.y = -0.17;
    holder.add(cord);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.34, 8), lanternMat);
    body.position.y = -0.45;
    holder.add(body);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.06, 8), woodDarkMat);
    cap.position.y = -0.26;
    holder.add(cap);
    const light = new THREE.PointLight(0xffb552, 0, 8.5, 1.5);
    light.position.y = -0.5;
    holder.add(light);
    pavGroup.add(holder);
    lanterns.push({ holder, light });
  });

  const windowLight = new THREE.PointLight(0xffc068, 0, 7.5, 1.5);
  windowLight.position.set(0.2, 1.35, 1.2);
  pavGroup.add(windowLight);

  scene.add(pavGroup);

  // Small red-roofed pet shelter
  const petHouse = new THREE.Group();
  petHouse.position.set(PET_HOUSE_3D.x, getTerrainY(PET_HOUSE_3D.x, PET_HOUSE_3D.z), PET_HOUSE_3D.z);
  petHouse.rotation.y = 0.25;
  const phBody = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.78, 0.9), plankMat);
  phBody.position.y = 0.39;
  phBody.castShadow = true;
  phBody.receiveShadow = true;
  petHouse.add(phBody);
  const phDoor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 0.06), new THREE.MeshStandardMaterial({ color: 0x261a14 }));
  phDoor.position.set(0, 0.24, 0.46);
  petHouse.add(phDoor);
  const phRoof = new THREE.Mesh(
    new THREE.ConeGeometry(0.84, 0.56, 4),
    new THREE.MeshStandardMaterial({ color: 0xb64b3b, roughness: 0.78 })
  );
  phRoof.position.y = 1.02;
  phRoof.rotation.y = Math.PI / 4;
  phRoof.castShadow = true;
  petHouse.add(phRoof);
  const phLamp = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), lanternMat);
  phLamp.position.set(0.32, 0.62, 0.48);
  petHouse.add(phLamp);
  const phLight = new THREE.PointLight(0xffb552, 0, 4.5, 1.6);
  phLight.position.set(0.32, 0.6, 0.6);
  petHouse.add(phLight);
  scene.add(petHouse);

  // Carved mossy Stone Lantern beside cobblestone bend
  const slGroup = new THREE.Group();
  slGroup.position.set(STONE_LANTERN_3D.x, getTerrainY(STONE_LANTERN_3D.x, STONE_LANTERN_3D.z), STONE_LANTERN_3D.z);
  const slBase = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.22, 6), stoneMat);
  slBase.position.y = 0.11;
  slBase.castShadow = true;
  slGroup.add(slBase);
  const slShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.48, 6), stoneMat);
  slShaft.position.y = 0.44;
  slShaft.castShadow = true;
  slGroup.add(slShaft);
  const slFireMat = new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xff9f38, emissiveIntensity: 0.55 });
  const slFire = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.24), slFireMat);
  slFire.position.y = 0.78;
  slGroup.add(slFire);
  const slCap = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.28, 6), stoneMat);
  slCap.position.y = 1.02;
  slCap.castShadow = true;
  slGroup.add(slCap);
  const slLight = new THREE.PointLight(0xffba5c, 0, 5.5, 1.6);
  slLight.position.y = 0.8;
  slGroup.add(slLight);
  scene.add(slGroup);

  // Rustic low cedar fence
  const fenceGroup = new THREE.Group();
  [
    [-5.8, -4.4], [-4.8, -4.75], [-3.75, -5.0], [-2.5, -5.05],
    [1.8, -4.65], [2.8, -4.35]
  ].forEach(([fx, fz], idx) => {
    const fy = getTerrainY(fx, fz);
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.72, 0.14), woodDarkMat);
    post.position.set(fx, fy + 0.34, fz);
    post.castShadow = true;
    fenceGroup.add(post);
    if (idx !== 3 && idx !== 5) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.08, 0.06), plankMat);
      rail.position.set(fx + 0.5, fy + 0.52, fz - 0.1);
      rail.rotation.y = idx < 3 ? 0.25 : -0.25;
      fenceGroup.add(rail);
    }
  });
  scene.add(fenceGroup);

  // Interactive 3D poetic decor anchor props (hidden until unlocked via save.anchors!)
  const chimeGroup = new THREE.Group();
  chimeGroup.position.set(CHIME_3D.x, CHIME_3D.y, CHIME_3D.z);
  const chimeBell = new THREE.Mesh(
    new THREE.ConeGeometry(0.12, 0.22, 6),
    new THREE.MeshStandardMaterial({ color: 0x6ea39a, roughness: 0.45 })
  );
  chimeBell.position.y = -0.15;
  chimeGroup.add(chimeBell);
  const chimeTag = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.28, 0.02),
    new THREE.MeshStandardMaterial({ color: 0xefe3cb })
  );
  chimeTag.position.y = -0.44;
  chimeGroup.add(chimeTag);
  chimeGroup.visible = false;
  scene.add(chimeGroup);

  const incenseGroup = new THREE.Group();
  const incPos = DECOR_ANCHORS_3D.pav_incense;
  incenseGroup.position.set(incPos.x, incPos.y, incPos.z);
  const incMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.14, 0.24, 8),
    new THREE.MeshStandardMaterial({ color: 0x5c8a82, roughness: 0.5 })
  );
  incMesh.position.y = 0.12;
  incenseGroup.add(incMesh);
  incenseGroup.visible = false;
  scene.add(incenseGroup);

  const floorLamp = new THREE.Group();
  const flPos = DECOR_ANCHORS_3D.pav_scroll_lamp;
  floorLamp.position.set(flPos.x, flPos.y, flPos.z);
  const flBase = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.65, 0.24), lanternMat);
  flBase.position.y = 0.35;
  floorLamp.add(flBase);
  const floorLampLight = new THREE.PointLight(0xffb858, 0, 5.5, 1.5);
  floorLampLight.position.y = 0.45;
  floorLamp.add(floorLampLight);
  floorLamp.visible = false;
  scene.add(floorLamp);

  const yardPine = new THREE.Group();
  const ypPos = DECOR_ANCHORS_3D.yard_pine;
  yardPine.position.set(ypPos.x, getTerrainY(ypPos.x, ypPos.z), ypPos.z);
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.24, 0.26, 7), stoneMat);
  pot.position.y = 0.13;
  yardPine.add(pot);
  const pineTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.6, 5), woodDarkMat);
  pineTrunk.position.y = 0.45;
  yardPine.add(pineTrunk);
  const pineTop = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.42, 0),
    new THREE.MeshStandardMaterial({ color: 0x3b7352, roughness: 0.85 })
  );
  pineTop.position.set(0.08, 0.78, 0);
  pineTop.scale.set(1.25, 0.62, 1.0);
  yardPine.add(pineTop);
  yardPine.visible = false;
  scene.add(yardPine);

  const yardLantern = new THREE.Group();
  const ylPos = DECOR_ANCHORS_3D.yard_lantern;
  yardLantern.position.set(ylPos.x, getTerrainY(ylPos.x, ylPos.z), ylPos.z);
  const ylB = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.3, 6), stoneMat);
  ylB.position.y = 0.15;
  yardLantern.add(ylB);
  const ylCore = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.18), slFireMat);
  ylCore.position.y = 0.38;
  yardLantern.add(ylCore);
  const ylCap = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.2, 6), stoneMat);
  ylCap.position.y = 0.56;
  yardLantern.add(ylCap);
  const yardLanternLight = new THREE.PointLight(0xffb858, 0, 5.0, 1.6);
  yardLanternLight.position.y = 0.42;
  yardLantern.add(yardLanternLight);
  yardLantern.visible = false;
  scene.add(yardLantern);

  const yardBamboo = new THREE.Group();
  const ybPos = DECOR_ANCHORS_3D.yard_bamboo;
  yardBamboo.position.set(ybPos.x, getTerrainY(ybPos.x, ybPos.z), ybPos.z);
  const ybScreen = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 0.95, 0.1),
    new THREE.MeshStandardMaterial({ color: 0x4b755d, roughness: 0.85 })
  );
  ybScreen.position.y = 0.48;
  yardBamboo.add(ybScreen);
  yardBamboo.visible = false;
  scene.add(yardBamboo);

  const cornerPlum = new THREE.Group();
  const cpPos = DECOR_ANCHORS_3D.corner_plum;
  cornerPlum.position.set(cpPos.x, cpPos.y, cpPos.z);
  const plumTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 1.4, 5), woodDarkMat);
  plumTrunk.rotation.z = 0.65;
  plumTrunk.position.y = 0.45;
  cornerPlum.add(plumTrunk);
  const blossomMat = new THREE.MeshBasicMaterial({ color: 0xf5a3b0 });
  [[-0.35, 0.78, 0.15], [-0.1, 0.95, -0.08], [0.22, 0.68, 0.18], [-0.55, 0.98, 0.0]].forEach(([bx, by, bz]) => {
    const bl = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), blossomMat);
    bl.position.set(bx, by, bz);
    cornerPlum.add(bl);
  });
  cornerPlum.visible = false;
  scene.add(cornerPlum);

  // Rising chimney smoke puffs
  const smokePuffs: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; t: number }> = [];
  for (let i = 0; i < 6; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xf4f2ea, transparent: true, opacity: 0.45 });
    const sp = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16 + i * 0.03, 0), mat);
    sp.position.set(basePos.x - 1.4, basePos.y + 4.45 + i * 0.45, basePos.z - 0.8);
    scene.add(sp);
    smokePuffs.push({ mesh: sp, mat, t: i / 6 });
  }

  return {
    shojiMat,
    lanternMat,
    lanterns,
    windowLight,
    phLight,
    slFireMat,
    slLight,
    smokePuffs,
    teapotMat,
    brazierMat,
    brazierLight,
    chimeGroup,
    sweetPlate,
    incenseGroup,
    floorLamp,
    floorLampLight,
    yardPine,
    yardLantern,
    yardLanternLight,
    yardBamboo,
    cornerPlum,
    pavPos: new THREE.Vector3(basePos.x + 0.45, basePos.y, basePos.z + 2.25)
  };
}
