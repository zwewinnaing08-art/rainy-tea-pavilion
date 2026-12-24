import * as THREE from 'three';
import type { PixelTextures } from './textures.ts';
import { getPondDepth, getTerrainY, WATER_LEVEL } from './terrain.ts';
import { DECOR_ANCHORS_3D } from './dioramaData.ts';
import { DECOR_ANCHORS } from '../gameplay/data.ts';

export interface FishActor3D {
  id: string;
  mesh: THREE.Group;
  tail: THREE.Mesh;
  angle: number;
  r: number;
  speed: number;
  y: number;
  phase: number;
  chasePos: { x: number; z: number } | null;
}

export interface PondLanternObj {
  id: string;
  group: THREE.Group;
  coreMat: THREE.MeshStandardMaterial;
  light: THREE.PointLight;
}

export interface FoliageWaterBundle {
  treeCanopies: Array<{ canopy: THREE.Group; phase: number }>;
  lilyPads: Array<{ group: THREE.Group; baseY: number; phase: number }>;
  pondLanterns: PondLanternObj[];
  twinLotus: THREE.Group;
  sealFrogLotus: THREE.Group;
  grandLantern: THREE.Group;
  grandLanternLight: THREE.PointLight;
  boatGroup: THREE.Group;
  boatLight: THREE.PointLight;
  anchorRings: Record<string, THREE.Mesh>;
  waterUniforms: {
    uTime: { value: number };
    uShallow: { value: THREE.Color };
    uDeep: { value: THREE.Color };
    uSkyColor: { value: THREE.Color };
    uFoamColor: { value: THREE.Color };
    uLanternGlow: { value: number };
    uRainFactor: { value: number };
    uBobberPos: { value: THREE.Vector2 };
    uBobberActive: { value: number };
  };
  fishList: FishActor3D[];
  waterMesh: THREE.Mesh;
}

/** Build layered rounded diorama trees, bamboo grove, reeds, lily pads, GLSL water shader, fish, Wupeng boat & decor rings. */
export function buildFoliageAndWater(scene: THREE.Scene, tex: PixelTextures): FoliageWaterBundle {
  const leafMatBase = new THREE.MeshStandardMaterial({ map: tex.leaves, roughness: 0.88 });
  const trunkMat = new THREE.MeshStandardMaterial({ map: tex.bark, roughness: 0.92 });
  const treeCanopies: Array<{ canopy: THREE.Group; phase: number }> = [];

  function addRoundedTree(x: number, z: number, scale = 1, tint = 0xffffff): void {
    const g = new THREE.Group();
    g.position.set(x, getTerrainY(x, z), z);

    const trunkH = 1.45 * scale;
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18 * scale, 0.28 * scale, trunkH, 7),
      trunkMat
    );
    trunk.position.y = trunkH * 0.45;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    g.add(trunk);

    const canopy = new THREE.Group();
    canopy.position.y = trunkH;

    const mDark = leafMatBase.clone(); mDark.color = new THREE.Color(tint).multiplyScalar(0.68);
    const mMid = leafMatBase.clone(); mMid.color = new THREE.Color(tint).multiplyScalar(0.96);
    const mHi = leafMatBase.clone(); mHi.color = new THREE.Color(tint).multiplyScalar(1.16);

    const puffs: Array<[number, number, number, number, THREE.MeshStandardMaterial]> = [
      [0, 0.35, 0, 1.05, mMid],
      [-0.68, 0.1, 0.32, 0.72, mDark],
      [0.65, 0.18, 0.22, 0.76, mMid],
      [0.2, 0.88, -0.1, 0.78, mHi],
      [-0.42, 0.65, -0.25, 0.62, mHi],
      [0.12, -0.05, -0.58, 0.74, mDark]
    ];
    for (const [px, py, pz, pr, mat] of puffs) {
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(pr * scale, 1), mat);
      puff.position.set(px * scale, py * scale, pz * scale);
      puff.scale.y = 0.82;
      puff.castShadow = true;
      puff.receiveShadow = true;
      canopy.add(puff);
    }
    g.add(canopy);
    scene.add(g);
    treeCanopies.push({ canopy, phase: x * 0.7 + z * 0.5 });
  }

  addRoundedTree(-6.8, -3.5, 1.25, 0x62af48);
  addRoundedTree(-7.6, 0.4, 1.15, 0x73c253);
  addRoundedTree(-5.8, 3.3, 1.05, 0x5ca444);
  addRoundedTree(-6.4, 5.9, 1.18, 0x79c657);
  addRoundedTree(-4.2, 6.2, 0.88, 0x68b54c);
  addRoundedTree(-0.5, -5.2, 1.28, 0x69b84d);
  addRoundedTree(2.9, -5.6, 1.15, 0x76c255);
  addRoundedTree(7.4, -0.6, 1.22, 0x5da746);
  addRoundedTree(6.8, 3.9, 1.12, 0x6cb84f);
  addRoundedTree(4.6, 6.6, 0.96, 0x7bc958);
  addRoundedTree(-8.4, -1.6, 1.32, 0x54983f);
  addRoundedTree(8.1, -3.4, 1.3, 0x5aa343);

  // Slender bamboo grove
  const bambooMat = new THREE.MeshStandardMaterial({ color: 0x4b8756, roughness: 0.75 });
  const bambooLeafMat = new THREE.MeshStandardMaterial({ color: 0x6eb06b, side: THREE.DoubleSide, roughness: 0.8 });
  [
    [-5.1, -4.6], [-4.5, -4.8], [-3.9, -5.1], [-1.7, -4.9],
    [3.8, -3.8], [4.3, -4.4], [6.5, -4.8], [7.2, -3.7]
  ].forEach(([bx, bz]) => {
    const by = getTerrainY(bx, bz);
    const h = 3.2 + Math.abs(Math.sin(bx * 12)) * 1.6;
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, h, 6), bambooMat);
    stalk.position.set(bx, by + h * 0.45, bz);
    stalk.castShadow = true;
    scene.add(stalk);
    for (let k = 0; k < 3; k++) {
      const leaf = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.22), bambooLeafMat);
      leaf.position.set(bx + (k % 2 ? 0.3 : -0.3), by + h * (0.55 + k * 0.16), bz + 0.12);
      leaf.rotation.set(0.25, k * 1.2, k % 2 ? -0.45 : 0.45);
      scene.add(leaf);
    }
  });

  // Cattails & reeds
  const reedMat = new THREE.MeshStandardMaterial({ color: 0x4f7d42, roughness: 0.88 });
  const cattailMat = new THREE.MeshStandardMaterial({ color: 0x69422a, roughness: 0.9 });
  [
    [3.4, -0.35], [3.65, -0.25], [3.8, -0.05], [-1.75, 2.55], [-1.6, 2.75],
    [4.45, 2.65], [4.3, 2.85], [-1.35, 3.85]
  ].forEach(([rx, rz], idx) => {
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.95 + (idx % 3) * 0.18, 4), reedMat);
    stalk.position.set(rx, WATER_LEVEL + 0.35, rz);
    stalk.rotation.z = idx % 2 ? 0.08 : -0.09;
    scene.add(stalk);
    if (idx % 2 === 0) {
      const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.22, 5), cattailMat);
      tip.position.set(rx, WATER_LEVEL + 0.72, rz);
      scene.add(tip);
    }
  });

  // Tree stump & wildflowers
  const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.34, 8), trunkMat);
  stump.position.set(-4.35, getTerrainY(-4.35, 1.8) + 0.16, 1.8);
  stump.castShadow = true;
  scene.add(stump);

  const petalCols = [0xf7e9a8, 0xf2b5c4, 0xffffff, 0xbfd8f5];
  for (let i = 0; i < 24; i++) {
    const fx = Math.sin(i * 17.3) * 6.4;
    const fz = Math.cos(i * 9.7) * 5.4;
    if (getPondDepth(fx, fz) > -0.45) continue;
    const fy = getTerrainY(fx, fz);
    if (fy > 1.4) continue;
    const fl = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.09, 0),
      new THREE.MeshBasicMaterial({ color: petalCols[i % petalCols.length] })
    );
    fl.position.set(fx, fy + 0.08, fz);
    scene.add(fl);
  }

  // Lily pads & lotuses
  const padMat = new THREE.MeshStandardMaterial({ color: 0x4b9362, roughness: 0.78 });
  const lotusMat = new THREE.MeshStandardMaterial({ color: 0xf4a9bc, roughness: 0.55 });
  const whiteLotusMat = new THREE.MeshStandardMaterial({ color: 0xfcf6f2, roughness: 0.5 });
  const lilyPads: Array<{ group: THREE.Group; baseY: number; phase: number }> = [];

  function makeLotusGroup(lx: number, lz: number, r: number, flower: boolean, white: boolean): THREE.Group {
    const g = new THREE.Group();
    g.position.set(lx, WATER_LEVEL + 0.03, lz);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.04, 12, 1, false, 0.25, Math.PI * 1.85), padMat);
    pad.receiveShadow = true;
    g.add(pad);
    if (flower) {
      const fl = new THREE.Mesh(new THREE.ConeGeometry(r * 0.46, r * 0.45, 7), white ? whiteLotusMat : lotusMat);
      fl.position.y = 0.09;
      fl.rotation.x = Math.PI;
      g.add(fl);
      const bud = new THREE.Mesh(new THREE.SphereGeometry(r * 0.16, 6, 6), new THREE.MeshBasicMaterial({ color: 0xf5d66b }));
      bud.position.y = 0.11;
      g.add(bud);
    }
    return g;
  }

  const padCoords: Array<[number, number, number, boolean, boolean]> = [
    [3.15, 1.15, 0.42, true, false],
    [3.55, 1.65, 0.32, false, false],
    [0.55, 1.05, 0.44, true, true],
    [0.05, 1.75, 0.34, false, false],
    [2.15, 2.95, 0.38, true, false],
    [3.35, 3.05, 0.4, false, false]
  ];
  for (const [lx, lz, r, flower, white] of padCoords) {
    const g = makeLotusGroup(lx, lz, r, flower, white);
    scene.add(g);
    lilyPads.push({ group: g, baseY: WATER_LEVEL + 0.03, phase: lx * 1.7 + lz });
  }

  // Twin lotus anchor (pond_lily_e) + seal_frog permanent white twin lotus
  const twinLotus = makeLotusGroup(DECOR_ANCHORS_3D.pond_lily_e.x, DECOR_ANCHORS_3D.pond_lily_e.z, 0.48, true, true);
  twinLotus.visible = false;
  scene.add(twinLotus);

  const sealFrogLotus = new THREE.Group();
  sealFrogLotus.add(makeLotusGroup(-0.25, 0.95, 0.46, true, true));
  sealFrogLotus.add(makeLotusGroup(0.28, 1.12, 0.38, true, true));
  sealFrogLotus.visible = false;
  scene.add(sealFrogLotus);

  // Floating pond lantern anchors (pond_lantern_w, pond_lantern_c, pond_lantern_e)
  const pondLanterns: PondLanternObj[] = ['pond_lantern_w', 'pond_lantern_c', 'pond_lantern_e'].map(id => {
    const p = DECOR_ANCHORS_3D[id];
    const g = new THREE.Group();
    g.position.set(p.x, WATER_LEVEL + 0.04, p.z);
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.05, 8), lotusMat));
    const coreMat = new THREE.MeshStandardMaterial({ color: 0xffe4a1, emissive: 0xffb347, emissiveIntensity: 0.65 });
    const core = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), coreMat);
    core.position.y = 0.12;
    g.add(core);
    const light = new THREE.PointLight(0xffb552, 0, 5.5, 1.5);
    light.position.y = 0.25;
    g.add(light);
    g.visible = false;
    scene.add(g);
    return { id, group: g, coreMat, light };
  });

  // Grand dawn lotus lantern for ending sequence
  const grandLantern = new THREE.Group();
  grandLantern.position.set(1.4, WATER_LEVEL + 0.05, 2.0);
  grandLantern.add(new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 0.1, 10), lotusMat));
  const glCore = new THREE.Mesh(
    new THREE.BoxGeometry(0.38, 0.38, 0.38),
    new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffc254, emissiveIntensity: 1.5 })
  );
  glCore.position.y = 0.24;
  grandLantern.add(glCore);
  const grandLanternLight = new THREE.PointLight(0xffcb66, 0, 9, 1.3);
  grandLanternLight.position.y = 0.5;
  grandLantern.add(grandLanternLight);
  grandLantern.visible = false;
  scene.add(grandLantern);

  // Drifting traditional Wupeng woven-bamboo boat (arrives with scholar/fox!)
  const boatGroup = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x6b472d, roughness: 0.85 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x2a333c, roughness: 0.9 });
  const hull = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.28, 0.78), hullMat);
  hull.position.y = 0.06;
  hull.castShadow = true;
  boatGroup.add(hull);
  const canopy = new THREE.Mesh(
    new THREE.CylinderGeometry(0.4, 0.4, 1.05, 8, 1, false, 0, Math.PI),
    canopyMat
  );
  canopy.rotation.z = Math.PI / 2;
  canopy.rotation.y = Math.PI / 2;
  canopy.position.y = 0.16;
  boatGroup.add(canopy);
  const bowLamp = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.22, 0.16),
    new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xff9f38, emissiveIntensity: 1.2 })
  );
  bowLamp.position.set(-1.02, 0.42, 0);
  boatGroup.add(bowLamp);
  const boatLight = new THREE.PointLight(0xffb552, 0, 5.5, 1.5);
  boatLight.position.set(-1.02, 0.42, 0);
  boatGroup.add(boatLight);
  boatGroup.position.set(2.65, WATER_LEVEL + 0.02, 0.85);
  boatGroup.rotation.y = -0.3;
  boatGroup.visible = false;
  scene.add(boatGroup);

  // Glowing golden placement rings for all 14 poetic decor anchors (shown in 置 mode)
  const anchorRings: Record<string, THREE.Mesh> = {};
  const ringGeo = new THREE.RingGeometry(0.28, 0.42, 16);
  ringGeo.rotateX(-Math.PI / 2);
  for (const a of DECOR_ANCHORS) {
    const p = DECOR_ANCHORS_3D[a.id];
    if (!p) continue;
    const mat = new THREE.MeshBasicMaterial({
      color: 0xf7c96b,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide
    });
    const m = new THREE.Mesh(ringGeo, mat);
    m.position.set(p.x, p.y + 0.08, p.z);
    m.visible = false;
    m.userData = { anchorId: a.id };
    scene.add(m);
    anchorRings[a.id] = m;
  }

  // Live swimming 3D fish beneath translucent pond surface (excluded from outline pass)
  const fishList: FishActor3D[] = [];
  const fishSpecs = [
    { id: 'cinnabar_koi', col: 0xf27d42, accent: 0xffffff, size: 0.34, r: 1.55, speed: 0.48, y: -0.32, phase: 0 },
    { id: 'jade_carp', col: 0x3b4958, accent: 0x5c6e80, size: 0.30, r: 2.05, speed: -0.38, y: -0.45, phase: 1.8 },
    { id: 'ink_goldfish', col: 0x3f5460, accent: 0xe5b65c, size: 0.28, r: 1.15, speed: 0.55, y: -0.36, phase: 3.3 },
    { id: 'snow_koi', col: 0xf4f0e8, accent: 0xd9483b, size: 0.36, r: 1.85, speed: 0.42, y: -0.28, phase: 4.5 },
    { id: 'lantern_fish', col: 0x52d1be, accent: 0xc2fff5, size: 0.26, r: 0.95, speed: -0.6, y: -0.4, phase: 2.4 }
  ];
  for (const sp of fishSpecs) {
    const fg = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(sp.size * 0.45, 7, 5),
      new THREE.MeshBasicMaterial({ color: sp.col })
    );
    body.scale.set(0.65, 0.55, 1.9);
    fg.add(body);
    const tail = new THREE.Mesh(
      new THREE.ConeGeometry(sp.size * 0.36, sp.size * 0.72, 4),
      new THREE.MeshBasicMaterial({ color: sp.accent })
    );
    tail.rotation.x = Math.PI / 2;
    tail.position.z = -sp.size * 1.15;
    fg.add(tail);
    scene.add(fg);
    fishList.push({ id: sp.id, mesh: fg, tail, angle: sp.phase, r: sp.r, speed: sp.speed, y: sp.y, phase: sp.phase, chasePos: null });
  }

  // Custom GLSL Translucent Water Shader
  const waterUniforms = {
    uTime: { value: 0 },
    uShallow: { value: new THREE.Color(0x62bddb) },
    uDeep: { value: new THREE.Color(0x266396) },
    uSkyColor: { value: new THREE.Color(0xe6f6ff) },
    uFoamColor: { value: new THREE.Color(0xf4fcff) },
    uLanternGlow: { value: 0.0 },
    uRainFactor: { value: 0.0 },
    uBobberPos: { value: new THREE.Vector2(99, 99) },
    uBobberActive: { value: 0.0 }
  };

  const waterGeo = new THREE.PlaneGeometry(12.0, 10.5, 64, 56);
  waterGeo.rotateX(-Math.PI / 2);

  const waterMat = new THREE.ShaderMaterial({
    uniforms: waterUniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float uTime;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        wp.y += sin(wp.x * 1.4 + uTime * 1.8) * 0.018 + cos(wp.z * 1.6 + uTime * 1.4) * 0.016;
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uShallow;
      uniform vec3 uDeep;
      uniform vec3 uSkyColor;
      uniform vec3 uFoamColor;
      uniform float uLanternGlow;
      uniform float uRainFactor;
      uniform vec2 uBobberPos;
      uniform float uBobberActive;
      varying vec3 vWorldPos;

      float pondEdge(vec2 p) {
        vec2 d = p - vec2(1.95, 1.95);
        vec2 a = vec2(d.x * 0.96 + d.y * 0.14, -d.x * 0.14 + d.y * 1.16);
        float ang = atan(a.y, a.x);
        float r = 3.85 + 0.44 * sin(ang * 2.0 + 0.5) + 0.26 * cos(ang * 3.0 - 0.8) + 0.14 * sin(ang * 5.0 + 1.2);
        return r - length(a);
      }

      void main() {
        float edge = pondEdge(vWorldPos.xz);
        if (edge < -0.05) discard;
        float depth = clamp(edge / 1.9, 0.0, 1.0);
        vec3 col = mix(uShallow, uDeep, pow(depth, 0.72));

        vec2 uv = floor(vWorldPos.xz * 4.5) / 4.5;
        float caust = sin(uv.x * 2.1 + uTime * 1.3) * cos(uv.y * 2.5 - uTime * 1.1);
        float cloud = smoothstep(0.28, 0.78, sin(vWorldPos.x * 0.42 + uTime * 0.14) * cos(vWorldPos.z * 0.36 - uTime * 0.08) * 0.5 + 0.5);
        col = mix(col, uSkyColor, cloud * 0.24 + 0.12);
        col += vec3(0.10, 0.14, 0.16) * smoothstep(0.45, 0.85, caust) * 0.5;

        float foam = smoothstep(0.24, 0.03, edge + sin(vWorldPos.x * 5.0 + uTime * 2.5) * 0.04);
        col = mix(col, uFoamColor, foam * 0.7);

        float wfDist = length(vWorldPos.xz - vec2(3.55, 0.0));
        float wfRing = smoothstep(0.09, 0.0, abs(fract(wfDist * 1.3 - uTime * 0.9) - 0.5) - 0.30) * smoothstep(2.0, 0.15, wfDist);
        col = mix(col, uFoamColor, wfRing * 0.75);

        if (uBobberActive > 0.5) {
          float bDist = length(vWorldPos.xz - uBobberPos);
          float bRing = smoothstep(0.08, 0.0, abs(fract(bDist * 2.2 - uTime * 1.4) - 0.5) - 0.34) * smoothstep(1.6, 0.05, bDist);
          col = mix(col, uFoamColor, bRing * 0.85);
        }

        if (uRainFactor > 0.05) {
          vec2 cell = floor(vWorldPos.xz * 1.15);
          vec2 local = fract(vWorldPos.xz * 1.15) - 0.5;
          float h = fract(sin(dot(cell, vec2(127.1, 311.7))) * 43758.5453);
          float rt = fract(uTime * 1.2 + h);
          float rr = abs(length(local) - rt * 0.42);
          float rMask = smoothstep(0.04, 0.0, rr) * (1.0 - rt) * uRainFactor;
          col = mix(col, uFoamColor, rMask * 0.65);
        }

        if (uLanternGlow > 0.01) {
          float gDock = exp(-dot(vWorldPos.xz - vec2(-0.1, 3.85), vWorldPos.xz - vec2(-0.1, 3.85)) * 0.55);
          float gFloat = exp(-dot(vWorldPos.xz - vec2(1.55, 2.55), vWorldPos.xz - vec2(1.55, 2.55)) * 0.85);
          float gPav = exp(-dot(vWorldPos.xz - vec2(-1.1, 0.75), vWorldPos.xz - vec2(-1.1, 0.75)) * 0.4);
          float rippleShimmer = 0.72 + 0.28 * sin(vWorldPos.z * 9.0 + uTime * 4.2);
          col += vec3(1.0, 0.68, 0.26) * (gDock + gFloat + gPav * 0.8) * uLanternGlow * rippleShimmer * 0.62;
        }

        float alpha = clamp(0.58 + depth * 0.26 + foam * 0.22, 0.0, 0.86);
        gl_FragColor = vec4(col, alpha);
      }
    `
  });

  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.position.set(1.95, WATER_LEVEL, 1.95);
  scene.add(waterMesh);

  return {
    treeCanopies,
    lilyPads,
    pondLanterns,
    twinLotus,
    sealFrogLotus,
    grandLantern,
    grandLanternLight,
    boatGroup,
    boatLight,
    anchorRings,
    waterUniforms,
    fishList,
    waterMesh
  };
}
