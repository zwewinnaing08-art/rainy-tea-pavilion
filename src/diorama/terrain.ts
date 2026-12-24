import * as THREE from 'three';
import type { PixelTextures } from './textures.ts';
import { PIER_CAT_3D } from './dioramaData.ts';

export const WATER_LEVEL = -0.06;
export const POND_CENTER = new THREE.Vector2(1.95, 1.95);

/** Analytical organic pond signed depth (> 0 means submerged water basin). */
export function getPondDepth(x: number, z: number): number {
  const dx = x - POND_CENTER.x;
  const dz = z - POND_CENTER.y;
  const ax = dx * 0.96 + dz * 0.14;
  const az = -dx * 0.14 + dz * 1.16;
  const angle = Math.atan2(az, ax);
  const baseR =
    3.85 +
    0.44 * Math.sin(angle * 2.0 + 0.5) +
    0.26 * Math.cos(angle * 3.0 - 0.8) +
    0.14 * Math.sin(angle * 5.0 + 1.2);
  const dist = Math.hypot(ax, az);
  const edge = baseR - dist;
  if (edge <= 0) return edge;
  const norm = Math.min(1, edge / 1.9);
  return 0.15 + Math.pow(norm, 0.72) * 1.25;
}

/** Analytical terrain surface Y for sculpting, planting, and character grounding. */
export function getTerrainY(x: number, z: number): number {
  const pondD = getPondDepth(x, z);
  if (pondD > 0) {
    const shoal = Math.max(0, 0.38 - Math.hypot(x - 2.6, z - 2.2) * 0.24);
    return WATER_LEVEL - Math.max(0.05, pondD - shoal);
  }
  let y = 0.08 + Math.sin(x * 0.28) * 0.06 + Math.cos(z * 0.32) * 0.05;

  const pdx = x - -3.35;
  const pdz = z - -2.35;
  const pavDist = Math.hypot(pdx * 0.85, pdz * 0.95);
  if (pavDist < 4.4) {
    const t = Math.max(0, Math.min(1, (4.4 - pavDist) / 1.5));
    y = Math.max(y, t * t * (3 - 2 * t) * 0.72);
  }

  const cdx = x - 5.35;
  const cdz = z - -2.65;
  const cliffDist = Math.hypot(cdx * 0.85, cdz * 0.92);
  if (cliffDist < 3.6) {
    const t = Math.max(0, Math.min(1, (3.6 - cliffDist) / 1.3));
    y = Math.max(y, t * t * (3 - 2 * t) * 2.05);
  }

  if (z < -4.2) {
    const t = Math.min(1, (-4.2 - z) / 5.5);
    y += t * t * (1.2 + 0.55 * Math.sin(x * 0.45));
  }

  return y;
}

export const DOCK_BOUNDS = { minX: -0.45, maxX: 2.55, minZ: 4.15, maxZ: 6.45, topY: 0.38 };

export function isOnDock(x: number, z: number): boolean {
  const stem = x >= 0.2 && x <= 1.9 && z >= 5.3 && z <= 7.05;
  const head = x >= DOCK_BOUNDS.minX && x <= DOCK_BOUNDS.maxX && z >= DOCK_BOUNDS.minZ && z <= 5.65;
  return stem || head;
}

export function getGroundHeight(x: number, z: number): number {
  if (isOnDock(x, z)) return DOCK_BOUNDS.topY;
  return getTerrainY(x, z);
}

export function isWalkable(x: number, z: number): boolean {
  if (x < -8.2 || x > 8.2 || z < -6.8 || z > 8.2) return false;
  if (isOnDock(x, z)) return true;
  if (getPondDepth(x, z) > -0.22) return false;
  if (Math.hypot(x - 5.35, z - -2.65) < 2.15) return false;
  const dx = x - -3.35;
  const dz = z - -2.35;
  const ang = 0.38;
  const lx = dx * Math.cos(ang) - dz * Math.sin(ang);
  const lz = dx * Math.sin(ang) + dz * Math.cos(ang);
  if (lx > -1.7 && lx < 1.7 && lz > -1.6 && lz < 0.7) return false;
  return true;
}

export interface TerrainBundle {
  waterfallTex: THREE.CanvasTexture;
  wfMat: THREE.MeshStandardMaterial;
  upperPoolMat: THREE.MeshStandardMaterial;
  foamMat: THREE.MeshBasicMaterial;
  foamGroup: THREE.Group;
  subRockMeshes: THREE.Mesh[];
  dockLanternMat: THREE.MeshStandardMaterial;
  dockLight: THREE.PointLight;
  pierCatGroup: THREE.Group;
  pierCushion: THREE.Mesh;
  pierJar: THREE.Group;
}

/** Build organic curved terrain basin, mossy embankment rocks, cliff waterfall, cobblestones, and T-dock. */
export function buildTerrainAndDock(scene: THREE.Scene, tex: PixelTextures): TerrainBundle {
  const group = new THREE.Group();

  const geo = new THREE.PlaneGeometry(30, 26, 104, 90);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainY(x, z);
    pos.setY(i, y);

    const pd = getPondDepth(x, z);
    if (pd > 0.05) {
      const dNorm = Math.min(1, pd / 1.25);
      tmpColor.setRGB(
        THREE.MathUtils.lerp(0.66, 0.24, dNorm),
        THREE.MathUtils.lerp(0.72, 0.40, dNorm),
        THREE.MathUtils.lerp(0.66, 0.48, dNorm)
      );
    } else if (pd > -0.45) {
      tmpColor.setHex(0x628e4f);
    } else if (y > 1.35) {
      tmpColor.setHex(0x6f8e5d);
    } else {
      const patch = 0.5 + 0.5 * Math.sin(x * 0.45 + z * 0.35);
      tmpColor.setHex(patch > 0.52 ? 0x86c459 : 0x6ea84b);
      if (y > 0.65) tmpColor.setHex(0x7cbb56);
    }
    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const terrain = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ map: tex.grass, vertexColors: true, roughness: 0.92, metalness: 0.02 })
  );
  terrain.receiveShadow = true;
  group.add(terrain);

  // Submerged boulders visible softly beneath translucent water (excluded from outline pass)
  const rockMat = new THREE.MeshStandardMaterial({ map: tex.stoneWall, color: 0x7c8f92, roughness: 0.95 });
  const subRockMeshes: THREE.Mesh[] = [];
  const subRocks: Array<[number, number, number, number, number, number]> = [
    [2.8, -0.58, 2.25, 1.35, 0.52, 0.92],
    [0.9, -0.72, 1.15, 0.85, 0.48, 0.72],
    [3.85, -0.66, 1.05, 0.72, 0.42, 0.62],
    [-0.15, -0.52, 2.45, 0.68, 0.4, 0.56]
  ];
  for (const [rx, ry, rz, sx, sy, sz] of subRocks) {
    const rMesh = new THREE.Mesh(new THREE.DodecahedronGeometry(0.65, 1), rockMat);
    rMesh.position.set(rx, ry, rz);
    rMesh.scale.set(sx, sy, sz);
    rMesh.rotation.set(0.2, rx, 0.1);
    rMesh.receiveShadow = true;
    subRockMeshes.push(rMesh);
    group.add(rMesh);
  }

  // Tight organic mossy retaining boulders hugging curved pond shoreline
  const rimMat = new THREE.MeshStandardMaterial({ map: tex.stoneWall, roughness: 0.9 });
  const mossCapMat = new THREE.MeshStandardMaterial({ color: 0x679450, roughness: 0.95 });
  const rimSteps = 56;
  for (let i = 0; i < rimSteps; i++) {
    const ang = (i / rimSteps) * Math.PI * 2;
    if (ang > 1.48 && ang < 2.15) continue;
    if (ang > Math.PI * 2 - 1.18 && ang < Math.PI * 2 - 0.58) continue;
    let r = 2.4;
    let rx = POND_CENTER.x;
    let rz = POND_CENTER.y;
    for (; r < 6.4; r += 0.1) {
      const tx = POND_CENTER.x + Math.cos(ang) * r;
      const tz = POND_CENTER.y + Math.sin(ang) * r;
      if (getPondDepth(tx, tz) < -0.02) {
        rx = tx;
        rz = tz;
        break;
      }
    }
    const gy = getTerrainY(rx, rz);
    const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.46 + (i % 3) * 0.08, 0), rimMat);
    stone.position.set(rx, Math.min(0.18, gy - 0.12), rz);
    stone.scale.set(1.25, 0.72 + (i % 2) * 0.16, 1.05);
    stone.rotation.set(0.1, -ang + i * 0.2, 0.05);
    stone.castShadow = true;
    stone.receiveShadow = true;
    group.add(stone);
    if (i % 4 === 0) {
      const moss = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 0), mossCapMat);
      moss.position.set(rx + 0.05, stone.position.y + 0.22, rz);
      moss.scale.set(1.3, 0.4, 1.1);
      group.add(moss);
    }
  }

  // Rugged mossy cliff mound & animated cascading waterfall
  const cliffRockMat = new THREE.MeshStandardMaterial({ map: tex.stoneWall, color: 0x7e8f85, roughness: 0.92 });
  const cliffParts: Array<[number, number, number, number, number, number]> = [
    [5.15, 1.05, -2.15, 2.2, 1.25, 1.85],
    [6.55, 0.85, -1.25, 1.55, 1.2, 1.5],
    [3.55, 0.55, -2.25, 1.25, 0.85, 1.1],
    [5.95, 1.78, -2.75, 1.5, 0.88, 1.35],
    [4.15, 1.55, -2.4, 1.15, 0.78, 1.05],
    [5.1, 1.72, -1.55, 0.8, 0.45, 0.7]
  ];
  for (const [cx, cy, cz, sx, sy, sz] of cliffParts) {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.84, 1), cliffRockMat);
    m.position.set(cx, cy, cz);
    m.scale.set(sx, sy, sz);
    m.rotation.set(0.15, cx * 0.7, 0.08);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  }
  const tufts: Array<[number, number, number, number]> = [
    [4.6, 2.02, -2.55, 0.72],
    [5.85, 2.15, -2.8, 0.82],
    [6.5, 1.62, -1.55, 0.65]
  ];
  for (const [mx, my, mz, mr] of tufts) {
    const tuft = new THREE.Mesh(new THREE.DodecahedronGeometry(mr, 0), mossCapMat);
    tuft.position.set(mx, my, mz);
    tuft.scale.set(1.25, 0.55, 1.1);
    tuft.receiveShadow = true;
    group.add(tuft);
  }

  const wfCanvas = document.createElement('canvas');
  wfCanvas.width = 32;
  wfCanvas.height = 64;
  const wfCtx = wfCanvas.getContext('2d')!;
  wfCtx.fillStyle = '#5ec4e8';
  wfCtx.fillRect(0, 0, 32, 64);
  wfCtx.fillStyle = '#b4effc';
  for (let i = 0; i < 6; i++) wfCtx.fillRect(i * 5 + 2, (i * 11) % 64, 3, 24);
  wfCtx.fillStyle = '#ffffff';
  for (let i = 0; i < 9; i++) wfCtx.fillRect((i * 4 + 1) % 30, (i * 15) % 64, 2, 16);
  const wfTex = new THREE.CanvasTexture(wfCanvas);
  wfTex.magFilter = THREE.NearestFilter;
  wfTex.minFilter = THREE.NearestFilter;
  wfTex.wrapS = THREE.RepeatWrapping;
  wfTex.wrapT = THREE.RepeatWrapping;

  const wfMat = new THREE.MeshStandardMaterial({
    map: wfTex,
    transparent: true,
    opacity: 0.92,
    roughness: 0.18,
    emissive: 0x4592ad,
    emissiveIntensity: 0.16,
    side: THREE.DoubleSide
  });
  const waterfall = new THREE.Mesh(new THREE.PlaneGeometry(1.38, 2.35), wfMat);
  waterfall.position.set(4.15, 0.88, -0.35);
  waterfall.rotation.set(-0.62, -0.45, 0.08);
  group.add(waterfall);

  const upperPoolMat = new THREE.MeshStandardMaterial({
    color: 0x5ab8d6,
    roughness: 0.18,
    emissive: 0x225a70,
    emissiveIntensity: 0.08
  });
  const upperPool = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.72, 0.12, 10), upperPoolMat);
  upperPool.position.set(4.65, 1.88, -1.62);
  group.add(upperPool);

  const foamGroup = new THREE.Group();
  const foamMat = new THREE.MeshBasicMaterial({ color: 0xf4fcff, transparent: true, opacity: 0.88 });
  for (let i = 0; i < 12; i++) {
    const f = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18 + (i % 4) * 0.05, 0), foamMat);
    f.position.set(3.45 + (i - 5.5) * 0.14, WATER_LEVEL + 0.05, 0.02 + (i % 3) * 0.16);
    foamGroup.add(f);
  }
  group.add(foamGroup);

  // Winding cobblestone path
  const cobbleMat = new THREE.MeshStandardMaterial({ map: tex.cobble, roughness: 0.86 });
  const pathPts: Array<[number, number]> = [
    [-2.55, 0.05], [-3.15, 0.9], [-3.55, 1.85], [-3.65, 2.85],
    [-3.35, 3.85], [-2.75, 4.8], [-1.95, 5.65], [-1.05, 6.25],
    [-0.05, 6.45], [0.95, 6.45]
  ];
  for (let i = 0; i < pathPts.length; i++) {
    const [px, pz] = pathPts[i];
    const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.46 + (i % 2) * 0.08, 0.5, 0.14, 7), cobbleMat);
    stone.position.set(px, getTerrainY(px, pz) + 0.01, pz);
    stone.scale.set(1.2, 1, 0.92);
    stone.rotation.y = i * 0.8;
    stone.receiveShadow = true;
    group.add(stone);
    if (i % 2 === 0) {
      const p2 = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.11, 6), cobbleMat);
      p2.position.set(px + (i % 4 === 0 ? 0.52 : -0.48), getTerrainY(px + 0.4, pz) + 0.01, pz + 0.25);
      p2.receiveShadow = true;
      group.add(p2);
    }
  }

  // T-shaped wooden fishing dock (centered at x = 1.05)
  const dockGroup = new THREE.Group();
  const plankTex = tex.planks.clone();
  plankTex.needsUpdate = true;
  plankTex.repeat.set(1.6, 1.2);
  const plankMat = new THREE.MeshStandardMaterial({ map: plankTex, roughness: 0.82 });
  const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x5c3c24, roughness: 0.88 });

  const head = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.18, 1.65), plankMat);
  head.position.set(1.05, DOCK_BOUNDS.topY - 0.09, 4.92);
  head.castShadow = true;
  head.receiveShadow = true;
  dockGroup.add(head);

  const stem = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.18, 1.55), plankMat);
  stem.position.set(1.05, DOCK_BOUNDS.topY - 0.09, 6.28);
  stem.castShadow = true;
  stem.receiveShadow = true;
  dockGroup.add(stem);

  const pilingCoords: Array<[number, number]> = [
    [-0.4, 4.22], [1.05, 4.22], [2.5, 4.22],
    [-0.4, 5.6], [2.5, 5.6],
    [0.3, 6.7], [1.8, 6.7]
  ];
  for (const [x, z] of pilingCoords) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 1.5, 8), darkWoodMat);
    p.position.set(x, -0.25, z);
    p.castShadow = true;
    dockGroup.add(p);
  }

  const lanternPost = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.35, 6), darkWoodMat);
  lanternPost.position.set(-0.36, DOCK_BOUNDS.topY + 0.68, 4.35);
  lanternPost.castShadow = true;
  dockGroup.add(lanternPost);

  const lanternArm = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.06), darkWoodMat);
  lanternArm.position.set(-0.18, DOCK_BOUNDS.topY + 1.3, 4.35);
  dockGroup.add(lanternArm);

  const dockLanternMat = new THREE.MeshStandardMaterial({
    color: 0xffd27a,
    emissive: 0xffa638,
    emissiveIntensity: 0.4,
    roughness: 0.4
  });
  const dockLanternBody = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, 0.24), dockLanternMat);
  dockLanternBody.position.set(-0.02, DOCK_BOUNDS.topY + 1.08, 4.35);
  dockGroup.add(dockLanternBody);

  const dockLight = new THREE.PointLight(0xffb858, 0, 7.5, 1.6);
  dockLight.position.set(-0.02, DOCK_BOUNDS.topY + 1.05, 4.35);
  dockGroup.add(dockLight);

  const bucket = new THREE.Mesh(
    new THREE.CylinderGeometry(0.17, 0.13, 0.26, 8),
    new THREE.MeshStandardMaterial({ color: 0x3b78a8, roughness: 0.55 })
  );
  bucket.position.set(2.22, DOCK_BOUNDS.topY + 0.13, 5.22);
  bucket.castShadow = true;
  dockGroup.add(bucket);

  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.38), plankMat);
  crate.position.set(2.18, DOCK_BOUNDS.topY + 0.17, 4.6);
  crate.rotation.y = 0.24;
  crate.castShadow = true;
  dockGroup.add(crate);

  // Curled sleeping orange tabby cat right on the wooden fishing dock!
  const pierCushion = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.36, 0.09, 10),
    new THREE.MeshStandardMaterial({ color: 0xa6493a, roughness: 0.85 })
  );
  pierCushion.position.set(PIER_CAT_3D.x, DOCK_BOUNDS.topY + 0.04, PIER_CAT_3D.z);
  pierCushion.visible = false;
  dockGroup.add(pierCushion);

  const pierCatGroup = new THREE.Group();
  pierCatGroup.position.set(PIER_CAT_3D.x, DOCK_BOUNDS.topY + 0.1, PIER_CAT_3D.z);
  const catFur = new THREE.MeshStandardMaterial({ color: 0xd98a4a, roughness: 0.85 });
  const catCream = new THREE.MeshStandardMaterial({ color: 0xf2ddc0, roughness: 0.85 });
  const catBody = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), catFur);
  catBody.scale.set(1.2, 0.65, 0.95);
  catBody.castShadow = true;
  pierCatGroup.add(catBody);
  const catHead = new THREE.Mesh(new THREE.SphereGeometry(0.12, 7, 6), catCream);
  catHead.position.set(-0.15, 0.04, 0.03);
  pierCatGroup.add(catHead);
  [-0.06, 0.06].forEach(ez => {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.08, 4), catFur);
    ear.position.set(-0.15, 0.15, 0.03 + ez);
    pierCatGroup.add(ear);
  });
  dockGroup.add(pierCatGroup);

  // Decor anchor: woven bamboo fishing creel (pier_jar)
  const pierJar = new THREE.Group();
  const jarBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.18, 0.3, 8),
    new THREE.MeshStandardMaterial({ color: 0x9b7646, roughness: 0.88 })
  );
  jarBody.position.y = 0.15;
  jarBody.castShadow = true;
  pierJar.add(jarBody);
  pierJar.position.set(0.05, DOCK_BOUNDS.topY, 5.32);
  pierJar.visible = false;
  dockGroup.add(pierJar);

  group.add(dockGroup);
  scene.add(group);

  return {
    waterfallTex: wfTex,
    wfMat,
    upperPoolMat,
    foamMat,
    foamGroup,
    subRockMeshes,
    dockLanternMat,
    dockLight,
    pierCatGroup,
    pierCushion,
    pierJar
  };
}
