import * as THREE from 'three';
import type { CharacterId } from '../core/save.ts';

const CAST_ROWS: Record<CharacterId, number> = {
  keeper: 0,
  tanuki: 1,
  fox: 2,
  scholar: 3,
  frog: 4,
  cat: 5
};
const CELL = 48;

export interface CastSpriteActor {
  id: CharacterId;
  wrap: THREE.Group;
  mesh: THREE.Mesh;
  idleTex: THREE.CanvasTexture;
  toastTexs: THREE.CanvasTexture[];
  walkTexs: THREE.CanvasTexture[];
  runTexs: THREE.CanvasTexture[];
  setTex: (t: THREE.CanvasTexture) => void;
  setFlip: (neg: boolean) => void;
}

export interface CastBundle {
  sprites: Record<CharacterId, CastSpriteActor>;
  rodGroup: THREE.Group;
  rodMat: THREE.MeshStandardMaterial;
  drawPortrait: (ctx: CanvasRenderingContext2D, id: CharacterId, anim?: 'idle' | 'toast_tea', frameIdx?: number) => void;
}

function makeSliceCanvas(
  img: HTMLImageElement,
  col: number,
  row: number,
  mode: 'idle' | 'walkA' | 'walkB' | 'runA' | 'runB' = 'idle'
): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = CELL;
  c.height = CELL;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  const sx = col * CELL;
  const sy = row * CELL;
  if (mode !== 'idle') {
    const isRun = mode.startsWith('run');
    const dir = mode.endsWith('A') ? 1 : -1;
    const liftL = dir > 0 ? (isRun ? 2 : 1) : 0;
    const liftR = dir < 0 ? (isRun ? 2 : 1) : 0;
    const slideL = dir * (isRun ? 2 : 1);
    const slideR = -dir * (isRun ? 2 : 1);
    const torsoBob = isRun ? -2 : -1;
    const splitY = 34;
    const overlap = 4;
    const legSrcY = splitY - overlap;
    const legH = CELL - legSrcY;
    ctx.drawImage(img, sx, sy + legSrcY, 24, legH, slideL, legSrcY - liftL, 24, legH);
    ctx.drawImage(img, sx + 24, sy + legSrcY, 24, legH, 24 + slideR, legSrcY - liftR, 24, legH);
    ctx.drawImage(img, sx, sy, CELL, splitY, isRun ? 1 : 0, torsoBob, CELL, splitY);
  } else {
    ctx.drawImage(img, sx, sy, CELL, CELL, 0, 0, CELL, CELL);
  }
  return c;
}

function toTex(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Load all 6 user pixel-art cast characters as HD-2D billboard sprites with silhouette shadows & HUD portrait helper. */
export function loadCastSprites(scene: THREE.Scene, src = './sprites/cast_sheet.png'): Promise<CastBundle> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const sprites = {} as Record<CharacterId, CastSpriteActor>;

      (Object.keys(CAST_ROWS) as CharacterId[]).forEach(id => {
        const row = CAST_ROWS[id];
        const scale = id === 'keeper' ? 1.62 : 1.56;
        const idleTex = toTex(makeSliceCanvas(img, 0, row, 'idle'));
        const toastTexs = [1, 2, 3, 4].map(c => toTex(makeSliceCanvas(img, c, row, 'idle')));
        const walkTexs = [
          toTex(makeSliceCanvas(img, 0, row, 'walkA')),
          idleTex,
          toTex(makeSliceCanvas(img, 0, row, 'walkB')),
          idleTex
        ];
        const runTexs = [
          toTex(makeSliceCanvas(img, 0, row, 'runA')),
          idleTex,
          toTex(makeSliceCanvas(img, 0, row, 'runB')),
          idleTex
        ];

        const geo = new THREE.PlaneGeometry(scale, scale);
        geo.translate(0, scale * 0.44, 0);

        const mat = new THREE.MeshStandardMaterial({
          map: idleTex,
          alphaTest: 0.45,
          side: THREE.DoubleSide,
          roughness: 0.78
        });

        const depthMat = new THREE.MeshDepthMaterial({
          depthPacking: THREE.RGBADepthPacking,
          map: idleTex,
          alphaTest: 0.45
        });

        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.customDepthMaterial = depthMat;

        const wrap = new THREE.Group();
        wrap.add(mesh);

        const blob = new THREE.Mesh(
          new THREE.CircleGeometry(scale * 0.25, 10),
          new THREE.MeshBasicMaterial({ color: 0x16241a, transparent: true, opacity: 0.34, depthWrite: false })
        );
        blob.rotation.x = -Math.PI / 2;
        blob.position.y = 0.02;
        wrap.add(blob);
        scene.add(wrap);

        sprites[id] = {
          id,
          wrap,
          mesh,
          idleTex,
          toastTexs,
          walkTexs,
          runTexs,
          setTex(t) {
            if (mat.map !== t) {
              mat.map = t;
              depthMat.map = t;
              mat.needsUpdate = true;
              depthMat.needsUpdate = true;
            }
          },
          setFlip(neg) {
            mesh.scale.x = neg ? -1 : 1;
          }
        };
      });

      const rodGroup = new THREE.Group();
      const rodMat = new THREE.MeshStandardMaterial({ color: 0xc29e5e, roughness: 0.65 });
      const rodMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.032, 2.25, 5), rodMat);
      rodMesh.position.set(0, 1.05, 0);
      rodGroup.add(rodMesh);
      rodGroup.position.set(0.32, 0.56, 0.15);
      rodGroup.rotation.set(0.85, 0, -0.35);
      rodGroup.visible = false;
      sprites.keeper.wrap.add(rodGroup);

      const drawPortrait = (
        ctx: CanvasRenderingContext2D,
        id: CharacterId,
        anim: 'idle' | 'toast_tea' = 'idle',
        frameIdx = 0
      ): void => {
        ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
        ctx.imageSmoothingEnabled = false;
        const row = CAST_ROWS[id];
        const col = anim === 'toast_tea' ? 1 + (Math.floor(frameIdx) % 4) : 0;
        ctx.drawImage(img, col * CELL + 6, row * CELL + 2, 36, 36, 0, 0, ctx.canvas.width, ctx.canvas.height);
      };

      resolve({ sprites, rodGroup, rodMat, drawPortrait });
    };
    img.onerror = () => reject(new Error('Failed to load cast_sheet.png'));
    img.src = src;
  });
}
