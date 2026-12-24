import * as THREE from 'three';

/**
 * True Pixelated-3D Post-Process Pipeline:
 * 1. Renders opaque above-water 3D solids into normalRT (with attached depthTexture so underwater
 *    boulders, fish, and waterfall foam never produce surface outline rings).
 * 2. Renders the full 3D scene into a low-res NearestFilter colorRT.
 * 3. Composites fullscreen with crisp 1px silhouette outlines, bevel creases, ACES-style contrast,
 *    and ordered Bayer 4x4 dithering + palette band quantization.
 */
export class PixelatedPipeline {
  private renderer: THREE.WebGLRenderer;
  private normalMat: THREE.MeshNormalMaterial;
  private postScene: THREE.Scene;
  private postCam: THREE.OrthographicCamera;
  private colorRT: THREE.WebGLRenderTarget | null = null;
  private normalRT: THREE.WebGLRenderTarget | null = null;
  private uniforms: {
    tColor: { value: THREE.Texture | null };
    tNormal: { value: THREE.Texture | null };
    tDepth: { value: THREE.DepthTexture | null };
    uRes: { value: THREE.Vector2 };
    uNear: { value: number };
    uFar: { value: number };
    uOutlineColor: { value: THREE.Color };
    uEdgeStrength: { value: number };
    uDitherStrength: { value: number };
    uLevels: { value: number };
  };
  resW: number;
  resH: number;
  enabled = true;

  constructor(renderer: THREE.WebGLRenderer, width = 480, height = 270) {
    this.renderer = renderer;
    this.resW = width;
    this.resH = height;

    this.normalMat = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
    this.postScene = new THREE.Scene();
    this.postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.uniforms = {
      tColor: { value: null },
      tNormal: { value: null },
      tDepth: { value: null },
      uRes: { value: new THREE.Vector2(width, height) },
      uNear: { value: 0.5 },
      uFar: { value: 90.0 },
      uOutlineColor: { value: new THREE.Color(0x203528) },
      uEdgeStrength: { value: 0.46 },
      uDitherStrength: { value: 0.022 },
      uLevels: { value: 28.0 }
    };

    const quadMat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D tColor;
        uniform sampler2D tNormal;
        uniform sampler2D tDepth;
        uniform vec2 uRes;
        uniform float uNear;
        uniform float uFar;
        uniform vec3 uOutlineColor;
        uniform float uEdgeStrength;
        uniform float uDitherStrength;
        uniform float uLevels;
        varying vec2 vUv;

        float linearDepth(vec2 uv) {
          float d = texture2D(tDepth, uv).r;
          float z = d * 2.0 - 1.0;
          return (2.0 * uNear * uFar) / max(0.0001, (uFar + uNear - z * (uFar - uNear)));
        }

        float bayer4(vec2 p) {
          vec2 f = mod(floor(p), 4.0);
          int idx = int(f.x) + int(f.y) * 4;
          float m = 0.0;
          if (idx == 0) m = 0.0; else if (idx == 1) m = 8.0; else if (idx == 2) m = 2.0; else if (idx == 3) m = 10.0;
          else if (idx == 4) m = 12.0; else if (idx == 5) m = 4.0; else if (idx == 6) m = 14.0; else if (idx == 7) m = 6.0;
          else if (idx == 8) m = 3.0; else if (idx == 9) m = 11.0; else if (idx == 10) m = 1.0; else if (idx == 11) m = 9.0;
          else if (idx == 12) m = 15.0; else if (idx == 13) m = 7.0; else if (idx == 14) m = 13.0; else m = 5.0;
          return (m / 16.0) - 0.5;
        }

        void main() {
          vec2 px = 1.0 / uRes;
          vec2 suv = (floor(vUv * uRes) + 0.5) * px;

          vec3 col = texture2D(tColor, suv).rgb;
          col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
          col = clamp((col - 0.04) * 1.14, 0.0, 1.0);
          col = pow(col, vec3(1.16));
          float luma = dot(col, vec3(0.299, 0.587, 0.114));
          col = clamp(mix(vec3(luma), col, 1.24), 0.0, 1.0);

          float dc = linearDepth(suv);
          float dl = linearDepth(suv - vec2(px.x, 0.0));
          float dr = linearDepth(suv + vec2(px.x, 0.0));
          float du = linearDepth(suv + vec2(0.0, px.y));
          float dd = linearDepth(suv - vec2(0.0, px.y));

          float dDiff = max(max(abs(dl - dc), abs(dr - dc)), max(abs(du - dc), abs(dd - dc)));
          float nearest = min(min(dl, dr), min(du, dd));
          float silEdge = smoothstep(0.58, 1.08, dDiff) * step(dc, nearest + 0.35);

          vec3 nc = texture2D(tNormal, suv).rgb * 2.0 - 1.0;
          vec3 nl = texture2D(tNormal, suv - vec2(px.x, 0.0)).rgb * 2.0 - 1.0;
          vec3 nr = texture2D(tNormal, suv + vec2(px.x, 0.0)).rgb * 2.0 - 1.0;
          vec3 nu = texture2D(tNormal, suv + vec2(0.0, px.y)).rgb * 2.0 - 1.0;
          vec3 nd = texture2D(tNormal, suv - vec2(0.0, px.y)).rgb * 2.0 - 1.0;
          float nDiff = length(nc - nl) + length(nc - nr) + length(nc - nu) + length(nc - nd);
          float crease = smoothstep(1.45, 2.5, nDiff) * (1.0 - silEdge);

          col = mix(col, min(vec3(1.0), col * 1.10 + vec3(0.025)), crease * 0.24);
          col = mix(col, uOutlineColor, silEdge * uEdgeStrength);

          float b = bayer4(suv * uRes);
          col += b * uDitherStrength;
          col = floor(clamp(col, 0.0, 1.0) * uLevels + 0.5) / uLevels;

          gl_FragColor = vec4(col, 1.0);
        }
      `
    });

    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), quadMat);
    this.postScene.add(quad);
    this.setResolution(width, height);
  }

  setResolution(w: number, h: number): void {
    if (w <= 0) {
      this.enabled = false;
      this.renderer.domElement.style.imageRendering = 'auto';
      this.renderer.setSize(window.innerWidth, window.innerHeight, true);
      return;
    }
    this.enabled = true;
    this.resW = Math.round(w);
    this.resH = Math.round(h);
    this.renderer.domElement.style.imageRendering = 'pixelated';
    this.renderer.setSize(window.innerWidth, window.innerHeight, true);

    this.colorRT?.dispose();
    this.normalRT?.dispose();

    const depthTex = new THREE.DepthTexture(this.resW, this.resH);
    depthTex.type = THREE.UnsignedIntType;
    depthTex.minFilter = THREE.NearestFilter;
    depthTex.magFilter = THREE.NearestFilter;

    this.colorRT = new THREE.WebGLRenderTarget(this.resW, this.resH, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: true,
      stencilBuffer: false,
      type: THREE.UnsignedByteType
    });

    this.normalRT = new THREE.WebGLRenderTarget(this.resW, this.resH, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: true,
      depthTexture: depthTex,
      stencilBuffer: false,
      type: THREE.UnsignedByteType
    });

    this.uniforms.tColor.value = this.colorRT.texture;
    this.uniforms.tDepth.value = depthTex;
    this.uniforms.tNormal.value = this.normalRT.texture;
    this.uniforms.uRes.value.set(this.resW, this.resH);
  }

  render(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    hiddenInOutline: THREE.Object3D[],
    outlineColorHex: number
  ): void {
    if (!this.enabled || !this.colorRT || !this.normalRT) {
      this.renderer.setRenderTarget(null);
      this.renderer.render(scene, camera);
      return;
    }

    this.uniforms.uNear.value = camera.near;
    this.uniforms.uFar.value = camera.far;
    this.uniforms.uOutlineColor.value.setHex(outlineColorHex);

    const prevVis = hiddenInOutline.map(o => o.visible);
    hiddenInOutline.forEach(o => { o.visible = false; });
    const prevOverride = scene.overrideMaterial;
    const prevBg = scene.background;
    const prevFog = scene.fog;
    scene.overrideMaterial = this.normalMat;
    scene.background = null;
    scene.fog = null;

    this.renderer.setRenderTarget(this.normalRT);
    this.renderer.clear();
    this.renderer.render(scene, camera);

    scene.overrideMaterial = prevOverride;
    scene.background = prevBg;
    scene.fog = prevFog;
    hiddenInOutline.forEach((o, i) => { o.visible = prevVis[i]; });

    this.renderer.setRenderTarget(this.colorRT);
    this.renderer.clear();
    this.renderer.render(scene, camera);

    this.renderer.setRenderTarget(null);
    this.renderer.render(this.postScene, this.postCam);
  }
}
