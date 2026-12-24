import * as THREE from 'three';

export interface PixelTextures {
  grass: THREE.CanvasTexture;
  leaves: THREE.CanvasTexture;
  planks: THREE.CanvasTexture;
  roofTile: THREE.CanvasTexture;
  stoneWall: THREE.CanvasTexture;
  cobble: THREE.CanvasTexture;
  plaster: THREE.CanvasTexture;
  shoji: THREE.CanvasTexture;
  bark: THREE.CanvasTexture;
}

function hash2(x: number, y: number, seed = 1337): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function makeCanvas(
  w: number,
  h: number,
  drawFn: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return tex;
}

/** Generate crisp, low-noise NearestFilter pixel-art CanvasTextures tuned for Pixelated-3D rendering. */
export function createPixelTextures(): PixelTextures {
  const grass = makeCanvas(64, 64, (ctx, w, h) => {
    ctx.fillStyle = '#dcecd5';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4) {
      for (let x = 0; x < w; x += 4) {
        const r = hash2(x, y, 17);
        if (r < 0.16) {
          ctx.fillStyle = '#cde2c2';
          ctx.fillRect(x, y, 4, 4);
        } else if (r > 0.88) {
          ctx.fillStyle = '#e7f4de';
          ctx.fillRect(x, y, 4, 2);
        }
      }
    }
  }, 8, 8);

  const leaves = makeCanvas(32, 32, (ctx, w, h) => {
    ctx.fillStyle = '#d7ebd0';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4) {
      for (let x = 0; x < w; x += 4) {
        const r = hash2(x, y, 71);
        if (r < 0.24) {
          ctx.fillStyle = '#bbd9b2';
          ctx.fillRect(x, y, 6, 4);
        } else if (r > 0.84) {
          ctx.fillStyle = '#ebf7e2';
          ctx.fillRect(x, y, 4, 4);
        }
      }
    }
  }, 2, 2);

  const planks = makeCanvas(64, 64, (ctx, w, h) => {
    ctx.fillStyle = '#ba8552';
    ctx.fillRect(0, 0, w, h);
    const rows = 4;
    const rh = h / rows;
    for (let i = 0; i < rows; i++) {
      const y = i * rh;
      ctx.fillStyle = i % 2 === 0 ? '#c8925a' : '#b27d4a';
      ctx.fillRect(0, y + 1, w, rh - 2);
      ctx.fillStyle = '#d9a870';
      ctx.fillRect(0, y + 1, w, 2);
      ctx.fillStyle = '#5f3b22';
      ctx.fillRect(0, y + rh - 2, w, 2);
      for (let gx = 4; gx < w - 4; gx += 6) {
        if (hash2(gx, y, 31) > 0.45) {
          ctx.fillStyle = '#9c6a3e';
          ctx.fillRect(gx, y + 5 + Math.floor(hash2(gx, y, 13) * 6), 5, 1);
        }
      }
      const joint = ((i * 23) + 12) % (w - 8);
      ctx.fillStyle = '#5f3b22';
      ctx.fillRect(joint, y, 2, rh);
      ctx.fillStyle = '#3b2416';
      ctx.fillRect(joint - 3, y + 4, 2, 2);
      ctx.fillRect(joint - 3, y + rh - 6, 2, 2);
      ctx.fillRect(joint + 3, y + 4, 2, 2);
      ctx.fillRect(joint + 3, y + rh - 6, 2, 2);
    }
  }, 1, 1);

  const roofTile = makeCanvas(64, 64, (ctx, w, h) => {
    ctx.fillStyle = '#364552';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 8) {
      ctx.fillStyle = '#2d3a46';
      ctx.fillRect(0, y + 6, w, 2);
      const stag = ((y / 8) % 2) * 4;
      for (let x = -4; x < w + 4; x += 8) {
        ctx.fillStyle = '#485b6a';
        ctx.fillRect(x + stag, y, 6, 6);
        ctx.fillStyle = '#607788';
        ctx.fillRect(x + stag + 1, y + 1, 2, 5);
        ctx.fillStyle = '#232e38';
        ctx.fillRect(x + stag + 6, y, 2, 8);
      }
    }
  }, 3, 2);

  const stoneWall = makeCanvas(64, 64, (ctx, w, h) => {
    ctx.fillStyle = '#5a636b';
    ctx.fillRect(0, 0, w, h);
    const rows = 4;
    const rh = h / rows;
    for (let r = 0; r < rows; r++) {
      const y = r * rh;
      const offset = (r % 2) * 8;
      for (let x = -8; x < w + 8; x += 16) {
        const tone = hash2(x, y, 59);
        ctx.fillStyle = tone > 0.6 ? '#8f9696' : tone > 0.3 ? '#7c8587' : '#6f797d';
        ctx.fillRect(x + offset + 1, y + 1, 14, rh - 2);
        ctx.fillStyle = '#a7aeab';
        ctx.fillRect(x + offset + 1, y + 1, 14, 2);
        ctx.fillStyle = '#4e585f';
        ctx.fillRect(x + offset + 1, y + rh - 3, 14, 2);
        if (hash2(x, y, 97) > 0.72) {
          ctx.fillStyle = '#678c5d';
          ctx.fillRect(x + offset + 3, y + rh - 5, 6, 3);
        }
      }
    }
  }, 2, 1);

  const cobble = makeCanvas(32, 32, (ctx, w, h) => {
    ctx.fillStyle = '#a9a79d';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#d3cec1';
    ctx.fillRect(2, 2, w - 4, h - 4);
    ctx.fillStyle = '#e5e0d4';
    ctx.fillRect(2, 2, w - 4, 3);
    ctx.fillStyle = '#908e84';
    ctx.fillRect(2, h - 5, w - 4, 3);
    for (let i = 0; i < 16; i++) {
      const gx = Math.floor(hash2(i, 1, 88) * (w - 6)) + 3;
      const gy = Math.floor(hash2(i, 2, 88) * (h - 6)) + 3;
      ctx.fillStyle = i % 2 === 0 ? '#bdb8aa' : '#e0dbd0';
      ctx.fillRect(gx, gy, 2, 2);
    }
  }, 1, 1);

  const plaster = makeCanvas(64, 64, (ctx, w, h) => {
    ctx.fillStyle = '#e9e2d2';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        const r = hash2(x, y, 103);
        if (r < 0.08) {
          ctx.fillStyle = '#dcd4c2';
          ctx.fillRect(x, y, 2, 2);
        } else if (r > 0.94) {
          ctx.fillStyle = '#f3eee2';
          ctx.fillRect(x, y, 2, 2);
        }
      }
    }
    ctx.fillStyle = '#d1c8b4';
    ctx.fillRect(0, h - 10, w, 10);
    for (let x = 0; x < w; x += 6) {
      if (hash2(x, h, 43) > 0.45) {
        ctx.fillStyle = '#739162';
        ctx.fillRect(x, h - 6, 4, 6);
      }
    }
  }, 1, 1);

  const shoji = makeCanvas(64, 64, (ctx, w, h) => {
    ctx.fillStyle = '#f7ebd1';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#fff5de';
    ctx.fillRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = 'rgba(135, 118, 92, 0.25)';
    ctx.fillRect(18, 12, 2, 40);
    ctx.fillRect(20, 26, 8, 2);
    ctx.fillRect(10, 34, 8, 2);
    ctx.fillStyle = '#5c3c24';
    ctx.fillRect(0, 0, w, 4);
    ctx.fillRect(0, h - 4, w, 4);
    ctx.fillRect(0, 0, 4, h);
    ctx.fillRect(w - 4, 0, 4, h);
    for (let x = 16; x < w; x += 16) ctx.fillRect(x - 1, 0, 2, h);
    for (let y = 16; y < h; y += 16) ctx.fillRect(0, y - 1, w, 2);
  }, 1, 1);

  const bark = makeCanvas(32, 32, (ctx, w, h) => {
    ctx.fillStyle = '#785438';
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 4) {
      ctx.fillStyle = x % 8 === 0 ? '#5c3e27' : '#8c6444';
      ctx.fillRect(x, 0, 2, h);
    }
  }, 1, 2);

  return { grass, leaves, planks, roofTile, stoneWall, cobble, plaster, shoji, bark };
}
