import * as THREE from 'three';

export interface StarfieldQualityOptions {
  /** Enable nebula + faint constellation lines (automatically disabled in `battery_saver`). */
  showConstellations: boolean;
  /** Star count budget (e.g. 1400 high/balanced, 360 battery_saver). */
  starCount: number;
}

/**
 * Recognizable Northern/Equatorial constellation stick figures expressed
 * as `(raDeg, decDeg)` sky coordinates.
 */
const CONSTELLATION_EDGES: Array<[[number, number], [number, number]]> = [
  // Ursa Major (Big Dipper)
  [[165.9, 61.8], [165.5, 56.4]],
  [[165.5, 56.4], [178.5, 53.7]],
  [[178.5, 53.7], [183.9, 57.0]],
  [[183.9, 57.0], [165.9, 61.8]],
  [[183.9, 57.0], [193.5, 55.9]],
  [[193.5, 55.9], [201.0, 54.9]],
  [[201.0, 54.9], [206.9, 49.3]],

  // Cassiopeia (W)
  [[2.3, 59.1], [10.1, 56.5]],
  [[10.1, 56.5], [14.2, 60.7]],
  [[14.2, 60.7], [21.5, 60.2]],
  [[21.5, 60.2], [28.6, 63.7]],

  // Orion
  [[88.8, 7.4], [81.3, 6.3]],
  [[88.8, 7.4], [85.2, -1.2]],
  [[81.3, 6.3], [83.0, -0.3]],
  [[83.0, -0.3], [84.1, -1.9]],
  [[84.1, -1.9], [85.2, -1.2]],
  [[83.0, -0.3], [78.6, -8.2]],
  [[85.2, -1.2], [86.9, -9.7]],
  [[78.6, -8.2], [86.9, -9.7]],

  // Cygnus (Northern Cross)
  [[310.4, 45.3], [305.6, 40.3]],
  [[305.6, 40.3], [292.7, 27.9]],
  [[296.2, 45.1], [305.6, 40.3]],
  [[305.6, 40.3], [311.5, 33.9]],

  // Lyra
  [[279.2, 38.8], [281.1, 39.7]],
  [[281.1, 39.7], [282.5, 33.4]],
  [[282.5, 33.4], [284.7, 32.7]],
  [[284.7, 32.7], [283.6, 36.9]],
  [[283.6, 36.9], [281.1, 39.7]],

  // Leo
  [[152.1, 12.0], [154.9, 16.8]],
  [[154.9, 16.8], [155.0, 19.8]],
  [[155.0, 19.8], [148.2, 26.0]],
  [[155.0, 19.8], [168.5, 20.5]],
  [[168.5, 20.5], [177.3, 14.6]],
  [[177.3, 14.6], [168.6, 15.4]],
  [[168.6, 15.4], [152.1, 12.0]],

  // Scorpius / Sagittarius southern arc
  [[247.3, -26.4], [240.1, -22.6]],
  [[247.3, -26.4], [252.5, -34.3]],
  [[252.5, -34.3], [263.4, -37.1]],
  [[263.4, -37.1], [265.6, -39.0]],
];

function raDecToUnitVec(raDeg: number, decDeg: number, radius = 100): [number, number, number] {
  const ra = (raDeg * Math.PI) / 180;
  const dec = (decDeg * Math.PI) / 180;
  const cosDec = Math.cos(dec);
  return [
    radius * cosDec * Math.cos(ra),
    radius * Math.sin(dec),
    radius * cosDec * Math.sin(ra),
  ];
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NEBULA_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const NEBULA_FRAG = /* glsl */ `
  varying vec3 vDir;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
          mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
          mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
      f.z
    );
  }

  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise(p);
      p = p * 2.07 + vec3(13.1, 7.7, 5.3);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 d = normalize(vDir);

    // Deep cosmic base gradient
    vec3 base = mix(vec3(0.015, 0.025, 0.055), vec3(0.03, 0.05, 0.11), clamp(d.y * 0.5 + 0.5, 0.0, 1.0));

    // Tilted Milky Way galactic plane
    vec3 galacticNormal = normalize(vec3(0.32, 0.78, -0.54));
    float bandDist = abs(dot(d, galacticNormal));
    float galacticBand = exp(-bandDist * bandDist * 7.5);

    float n1 = fbm(d * 3.4);
    float n2 = fbm(d * 6.8 + vec3(2.4, -1.7, 4.1));
    float dust = smoothstep(0.36, 0.78, n1 * 0.65 + n2 * 0.35);

    // Subtle sapphire-indigo & faint violet-cyan cosmic nebula wisps
    vec3 sapphire = vec3(0.09, 0.18, 0.36) * galacticBand * dust * 0.75;
    vec3 violet = vec3(0.18, 0.11, 0.30) * galacticBand * smoothstep(0.45, 0.85, n2) * 0.42;
    vec3 coreWarm = vec3(0.24, 0.19, 0.16) * exp(-bandDist * bandDist * 22.0) * dust * 0.32;

    // Distant faint ambient nebula clouds across the whole sky
    float outerCloud = smoothstep(0.55, 0.88, fbm(d * 2.2 + vec3(-4.0, 2.0, 1.0)));
    vec3 outerTint = vec3(0.04, 0.09, 0.19) * outerCloud * 0.45;

    vec3 col = base + sapphire + violet + coreWarm + outerTint;
    gl_FragColor = vec4(col, 1.0);
  }
`;

/**
 * Rich procedural cosmic backdrop (Milky Way nebula dome + soft-glow multi-tier
 * stars + faint constellations) rendered behind Google Photorealistic 3D Tiles
 * at planetary zoom using a dedicated rotation-only perspective camera.
 */
export class StarfieldBackdrop {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(40, 1, 1, 400);
  private nebulaDome: THREE.Mesh | null = null;
  private starSprite: THREE.CanvasTexture | null = null;
  private stars: THREE.Points | null = null;
  private heroStars: THREE.Points | null = null;
  private starNodes: THREE.Points | null = null;
  private constellations: THREE.LineSegments | null = null;
  private currentStarCount = 0;

  private getStarSprite(): THREE.CanvasTexture | null {
    if (this.starSprite) return this.starSprite;
    if (typeof document === 'undefined') return null;

    const size = 32;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const half = size / 2;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.28, 'rgba(240, 248, 255, 0.85)');
    grad.addColorStop(0.62, 'rgba(180, 215, 255, 0.22)');
    grad.addColorStop(1, 'rgba(180, 215, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    this.starSprite = tex;
    return tex;
  }

  private ensureBuilt(opts: StarfieldQualityOptions): void {
    if (opts.showConstellations && !this.nebulaDome) {
      this.buildNebulaDome();
    } else if (this.nebulaDome) {
      this.nebulaDome.visible = opts.showConstellations;
    }

    if (!this.stars || this.currentStarCount !== opts.starCount) {
      this.disposeStars();
      this.buildStars(opts.starCount);
      this.currentStarCount = opts.starCount;
    }

    if (opts.showConstellations && !this.constellations) {
      this.buildConstellations();
    } else if (this.constellations) {
      this.constellations.visible = opts.showConstellations;
      if (this.starNodes) this.starNodes.visible = opts.showConstellations;
    }
  }

  private buildNebulaDome(): void {
    const geo = new THREE.SphereGeometry(160, 32, 24);
    const mat = new THREE.ShaderMaterial({
      vertexShader: NEBULA_VERT,
      fragmentShader: NEBULA_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = -2;
    this.nebulaDome = mesh;
    this.scene.add(mesh);
  }

  private buildStars(count: number): void {
    const rand = mulberry32(421973);
    const sprite = this.getStarSprite();

    // Layer 1: Dense crisp background starfield (with subtle clustering near the galactic plane)
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const radius = 135;

    for (let i = 0; i < count; i++) {
      const u = rand() * 2 - 1;
      const theta = rand() * Math.PI * 2;
      const sqrt = Math.sqrt(Math.max(0, 1 - u * u));
      positions[i * 3] = radius * sqrt * Math.cos(theta);
      positions[i * 3 + 1] = radius * u;
      positions[i * 3 + 2] = radius * sqrt * Math.sin(theta);

      const tint = rand();
      const brightness = 0.48 + rand() * 0.52;
      if (tint < 0.25) {
        colors[i * 3] = brightness * 0.78;
        colors[i * 3 + 1] = brightness * 0.9;
        colors[i * 3 + 2] = brightness;
      } else if (tint > 0.82) {
        colors[i * 3] = brightness;
        colors[i * 3 + 1] = brightness * 0.9;
        colors[i * 3 + 2] = brightness * 0.72;
      } else {
        colors[i * 3] = brightness * 0.96;
        colors[i * 3 + 1] = brightness * 0.97;
        colors[i * 3 + 2] = brightness;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: sprite ? 3.4 : 2.0,
      sizeAttenuation: false,
      vertexColors: true,
      ...(sprite ? { map: sprite } : {}),
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    });

    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = -1;
    this.stars = pts;
    this.scene.add(pts);

    // Layer 2: Bright hero stars with soft radial glow halos
    const heroCount = Math.max(40, Math.floor(count * 0.11));
    const hPos = new Float32Array(heroCount * 3);
    const hCol = new Float32Array(heroCount * 3);

    for (let i = 0; i < heroCount; i++) {
      const u = rand() * 2 - 1;
      const theta = rand() * Math.PI * 2;
      const sqrt = Math.sqrt(Math.max(0, 1 - u * u));
      hPos[i * 3] = radius * sqrt * Math.cos(theta);
      hPos[i * 3 + 1] = radius * u;
      hPos[i * 3 + 2] = radius * sqrt * Math.sin(theta);

      const tint = rand();
      if (tint < 0.35) {
        hCol[i * 3] = 0.78;
        hCol[i * 3 + 1] = 0.9;
        hCol[i * 3 + 2] = 1.0;
      } else if (tint > 0.75) {
        hCol[i * 3] = 1.0;
        hCol[i * 3 + 1] = 0.88;
        hCol[i * 3 + 2] = 0.7;
      } else {
        hCol[i * 3] = 0.96;
        hCol[i * 3 + 1] = 0.98;
        hCol[i * 3 + 2] = 1.0;
      }
    }

    const hGeo = new THREE.BufferGeometry();
    hGeo.setAttribute('position', new THREE.BufferAttribute(hPos, 3));
    hGeo.setAttribute('color', new THREE.BufferAttribute(hCol, 3));

    const hMat = new THREE.PointsMaterial({
      size: sprite ? 6.8 : 3.2,
      sizeAttenuation: false,
      vertexColors: true,
      ...(sprite ? { map: sprite } : {}),
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    });

    const hPts = new THREE.Points(hGeo, hMat);
    hPts.frustumCulled = false;
    hPts.renderOrder = -1;
    this.heroStars = hPts;
    this.scene.add(hPts);
  }

  private buildConstellations(): void {
    const sprite = this.getStarSprite();
    const lineVerts: number[] = [];
    const nodeSet = new Map<string, [number, number, number]>();
    const radius = 128;

    for (const [a, b] of CONSTELLATION_EDGES) {
      const va = raDecToUnitVec(a[0], a[1], radius);
      const vb = raDecToUnitVec(b[0], b[1], radius);
      lineVerts.push(va[0], va[1], va[2], vb[0], vb[1], vb[2]);
      nodeSet.set(`${a[0]},${a[1]}`, va);
      nodeSet.set(`${b[0]},${b[1]}`, vb);
    }

    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(lineVerts, 3));
    const lineMat = new THREE.LineBasicMaterial({
      color: 0x8ec5ff,
      transparent: true,
      opacity: 0.3,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    });
    const lines = new THREE.LineSegments(lineGeo, lineMat);
    lines.frustumCulled = false;
    lines.renderOrder = -1;
    this.constellations = lines;
    this.scene.add(lines);

    const nodeVerts: number[] = [];
    for (const v of nodeSet.values()) {
      nodeVerts.push(v[0], v[1], v[2]);
    }
    const nodeGeo = new THREE.BufferGeometry();
    nodeGeo.setAttribute('position', new THREE.Float32BufferAttribute(nodeVerts, 3));
    const nodeMat = new THREE.PointsMaterial({
      color: 0xdbeafe,
      size: sprite ? 6.0 : 3.2,
      sizeAttenuation: false,
      ...(sprite ? { map: sprite } : {}),
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    });
    const nodes = new THREE.Points(nodeGeo, nodeMat);
    nodes.frustumCulled = false;
    nodes.renderOrder = -1;
    this.starNodes = nodes;
    this.scene.add(nodes);
  }

  render(
    renderer: THREE.WebGLRenderer,
    sourceCamera: THREE.PerspectiveCamera,
    opts: StarfieldQualityOptions,
  ): void {
    this.ensureBuilt(opts);
    this.camera.fov = sourceCamera.fov;
    this.camera.aspect = sourceCamera.aspect;
    this.camera.quaternion.copy(sourceCamera.quaternion);
    this.camera.position.set(0, 0, 0);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);

    renderer.setClearColor(0x040814, 1);
    renderer.clear(true, true, false);
    renderer.render(this.scene, this.camera);
    // Clear depth buffer so Earth globe renders strictly in front of every star/nebula
    renderer.clear(false, true, false);
  }

  private disposeStars(): void {
    if (this.stars) {
      this.scene.remove(this.stars);
      this.stars.geometry.dispose();
      (this.stars.material as THREE.Material).dispose();
      this.stars = null;
    }
    if (this.heroStars) {
      this.scene.remove(this.heroStars);
      this.heroStars.geometry.dispose();
      (this.heroStars.material as THREE.Material).dispose();
      this.heroStars = null;
    }
  }

  dispose(): void {
    this.disposeStars();
    if (this.nebulaDome) {
      this.scene.remove(this.nebulaDome);
      this.nebulaDome.geometry.dispose();
      (this.nebulaDome.material as THREE.Material).dispose();
      this.nebulaDome = null;
    }
    if (this.constellations) {
      this.scene.remove(this.constellations);
      this.constellations.geometry.dispose();
      (this.constellations.material as THREE.Material).dispose();
      this.constellations = null;
    }
    if (this.starNodes) {
      this.scene.remove(this.starNodes);
      this.starNodes.geometry.dispose();
      (this.starNodes.material as THREE.Material).dispose();
      this.starNodes = null;
    }
    this.starSprite?.dispose();
    this.starSprite = null;
    this.currentStarCount = 0;
  }
}
