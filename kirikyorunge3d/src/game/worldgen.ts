import * as THREE from 'three';
import type { IslandDef } from '../data/types';
import { ISLANDS, CAPA } from '../data/world';
import type { Bubble } from './flight';

// ---------------------------------------------------------------------------
// Gürültü
// ---------------------------------------------------------------------------
function hash2(ix: number, iz: number, seed: number) {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function noise2(x: number, z: number, seed: number) {
  const ix = Math.floor(x); const iz = Math.floor(z); const fx = x - ix; const fz = z - iz;
  const u = fx * fx * (3 - 2 * fx); const v = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed); const b = hash2(ix + 1, iz, seed); const c = hash2(ix, iz + 1, seed); const d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x: number, z: number, seed: number, oct = 4) {
  let a = 0.5; let f = 1; let s = 0; let n = 0;
  for (let i = 0; i < oct; i++) { s += a * noise2(x * f, z * f, seed + i * 17); n += a; a *= 0.5; f *= 2.03; }
  return s / n;
}
const sstep = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const rnd = (() => { let s = 1234567; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; })();
export const seeded = (seed: number) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };

// ---------------------------------------------------------------------------
// Çarpışma (engeller)
// ---------------------------------------------------------------------------
export interface Obst {
  kind: 'c' | 'b'; x: number; z: number; r: number; hx: number; hz: number; cos: number; sin: number;
  top: number; bottom: number; alive: boolean; barrierId?: string;
}
export class Colliders {
  cell = 64;
  grid = new Map<number, Obst[]>();
  all: Obst[] = [];
  private key(cx: number, cz: number) { return cx * 73856093 ^ cz * 19349663; }
  private insert(o: Obst, rad: number) {
    const c0 = Math.floor((o.x - rad) / this.cell); const c1 = Math.floor((o.x + rad) / this.cell);
    const d0 = Math.floor((o.z - rad) / this.cell); const d1 = Math.floor((o.z + rad) / this.cell);
    for (let i = c0; i <= c1; i++) for (let j = d0; j <= d1; j++) {
      const k = this.key(i, j); const a = this.grid.get(k); if (a) a.push(o); else this.grid.set(k, [o]);
    }
    this.all.push(o);
  }
  circle(x: number, z: number, r: number, bottom: number, top: number, barrierId?: string) {
    const o: Obst = { kind: 'c', x, z, r, hx: r, hz: r, cos: 1, sin: 0, top, bottom, alive: true, barrierId };
    this.insert(o, r); return o;
  }
  box(x: number, z: number, hx: number, hz: number, yaw: number, bottom: number, top: number, barrierId?: string) {
    const o: Obst = { kind: 'b', x, z, r: Math.hypot(hx, hz), hx, hz, cos: Math.cos(yaw), sin: Math.sin(yaw), top, bottom, alive: true, barrierId };
    this.insert(o, o.r); return o;
  }
  hitPoint(x: number, y: number, z: number): Obst | null {
    const a = this.grid.get(this.key(Math.floor(x / this.cell), Math.floor(z / this.cell)));
    if (!a) return null;
    for (const o of a) {
      if (!o.alive || y < o.bottom || y > o.top) continue;
      const dx = x - o.x; const dz = z - o.z;
      if (o.kind === 'c') { if (dx * dx + dz * dz < o.r * o.r) return o; } else {
        const lx = dx * o.cos + dz * o.sin; const lz = -dx * o.sin + dz * o.cos;
        if (Math.abs(lx) < o.hx && Math.abs(lz) < o.hz) return o;
      }
    }
    return null;
  }
  /** Konumu engellerden dışarı iter; ayakta durulabilecek en yüksek yüzeyi döndürür */
  resolve(pos: THREE.Vector3, radius: number, feetY: number, headY: number): { standY: number; hit: boolean } {
    let standY = -1e9; let hit = false;
    const cx = Math.floor(pos.x / this.cell); const cz = Math.floor(pos.z / this.cell);
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) {
      const a = this.grid.get(this.key(i, j)); if (!a) continue;
      for (const o of a) {
        if (!o.alive) continue;
        if (headY < o.bottom || feetY > o.top + 40) continue;
        const dx = pos.x - o.x; const dz = pos.z - o.z;
        if (o.kind === 'c') {
          const d = Math.hypot(dx, dz);
          if (d < o.r) { if (feetY >= o.top - 0.8) standY = Math.max(standY, o.top); }
          if (feetY >= o.top - 0.8) continue;
          if (d < o.r + radius && d > 1e-4) { const k = (o.r + radius) / d; pos.x = o.x + dx * k; pos.z = o.z + dz * k; hit = true; }
        } else {
          const lx = dx * o.cos + dz * o.sin; const lz = -dx * o.sin + dz * o.cos;
          if (Math.abs(lx) < o.hx && Math.abs(lz) < o.hz && feetY >= o.top - 0.8) { standY = Math.max(standY, o.top); continue; }
          if (feetY >= o.top - 0.8) continue;
          const px = o.hx + radius - Math.abs(lx); const pz = o.hz + radius - Math.abs(lz);
          if (px > 0 && pz > 0) {
            let nx = lx; let nz = lz;
            if (px < pz) nx = Math.sign(lx || 1) * (o.hx + radius); else nz = Math.sign(lz || 1) * (o.hz + radius);
            pos.x = o.x + nx * o.cos - nz * o.sin; pos.z = o.z + nx * o.sin + nz * o.cos; hit = true;
          }
        }
      }
    }
    return { standY, hit };
  }
}

// ---------------------------------------------------------------------------
// Dokular
// ---------------------------------------------------------------------------
let detailTex: THREE.CanvasTexture | null = null;
export function getDetailTexture() {
  if (detailTex) return detailTex;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const img = g.createImageData(256, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const n = fbm(x / 16, y / 16, 3, 4) * 0.6 + hash2(x, y, 9) * 0.25 + 0.2;
    const v = Math.floor(Math.max(0, Math.min(1, n)) * 120 + 135);
    const i = (y * 256 + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  g.strokeStyle = 'rgba(0,0,0,0.18)'; g.lineWidth = 1;
  for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(0, i * 43 + 5); g.lineTo(256, i * 43 + 5); g.stroke(); }
  detailTex = new THREE.CanvasTexture(c); detailTex.wrapS = detailTex.wrapT = THREE.RepeatWrapping; detailTex.colorSpace = THREE.SRGBColorSpace; detailTex.anisotropy = 4;
  return detailTex;
}
function gradientTexture(stops: [number, string][]) {
  const c = document.createElement('canvas'); c.width = 4; c.height = 128; const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, 0, 128); stops.forEach(([o, col]) => gr.addColorStop(o, col)); g.fillStyle = gr; g.fillRect(0, 0, 4, 128);
  return new THREE.CanvasTexture(c);
}

// ---------------------------------------------------------------------------
// Örnekli (instanced) prop oluşturucu
// ---------------------------------------------------------------------------
type PK = 'box' | 'cyl' | 'cone' | 'sph' | 'oct' | 'lamp';
const _m = new THREE.Matrix4(); const _qq = new THREE.Quaternion(); const _ee = new THREE.Euler(); const _pp = new THREE.Vector3(); const _ss = new THREE.Vector3();
class Props {
  d: Record<PK, { m: THREE.Matrix4; c: THREE.Color }[]> = { box: [], cyl: [], cone: [], sph: [], oct: [], lamp: [] };
  add(k: PK, x: number, y: number, z: number, sx: number, sy: number, sz: number, color: number, ry = 0, rx = 0, rz = 0) {
    _ee.set(rx, ry, rz); _qq.setFromEuler(_ee); _pp.set(x, y, z); _ss.set(sx, sy, sz);
    this.d[k].push({ m: new THREE.Matrix4().compose(_pp, _qq, _ss), c: new THREE.Color(color) });
  }
  finish(group: THREE.Group, mat: THREE.Material, lampMat: THREE.Material) {
    const geos: Record<PK, THREE.BufferGeometry> = {
      box: new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 10).translate(0, 0.5, 0),
      cone: new THREE.ConeGeometry(0.5, 1, 8).translate(0, 0.5, 0), sph: new THREE.SphereGeometry(0.5, 10, 8), oct: new THREE.OctahedronGeometry(0.5, 0),
      lamp: new THREE.BoxGeometry(1, 1, 1),
    };
    (Object.keys(this.d) as PK[]).forEach((k) => {
      const arr = this.d[k]; if (!arr.length) return;
      const im = new THREE.InstancedMesh(geos[k], k === 'lamp' ? lampMat : mat, arr.length);
      arr.forEach((a, i) => { im.setMatrixAt(i, a.m); im.setColorAt(i, a.c); });
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.frustumCulled = false; group.add(im);
    });
    void _m;
  }
}

// ---------------------------------------------------------------------------
// ADA
// ---------------------------------------------------------------------------
export interface POI { id: string; name: string; pos: THREE.Vector3; r: number }
export interface CacheDef { id: string; pos: THREE.Vector3; mesh: THREE.Object3D; taken: boolean }
export interface Barrier { id: string; pos: THREE.Vector3; mesh: THREE.Object3D; obst: Obst; hidesCache?: string }

export interface WorldIsland {
  def: IslandDef;
  center: THREE.Vector3;
  group: THREE.Group;
  height(x: number, z: number): number;     // dünya koordinatı; ada dışı = -1e9
  walkHeight(x: number, z: number): number;
  bubble: Bubble;
  pois: POI[];
  caches: CacheDef[];
  barriers: Barrier[];
  pad: THREE.Vector3;
  arena: THREE.Vector3;
  update(t: number, dt: number): void;
  lavaY: number | null;
  stormCenter: THREE.Vector3 | null;
  flash: { v: number };
  dispose(): void;
}

function zonesFor(def: IslandDef): [number, number, number, number][] {
  if (def.id === 'capa9') return [[CAPA.pad[0], CAPA.pad[2], 95, 0], [CAPA.arena[0], CAPA.arena[2], 175, 0], [CAPA.landZone[0], CAPA.landZone[2], 70, 0],
    [CAPA.pedestal[0], CAPA.pedestal[2], 60, 0], [CAPA.outpost[0], CAPA.outpost[2], 110, 0], [CAPA.trial[0], CAPA.trial[2], 70, 0]];
  if (def.id === 'neris') return [[0, 0, 110, 10], [300, -260, 150, 10]];
  return [[0, 60, 100, 0], [320, -260, 170, 0]];
}

export function buildIsland(def: IslandDef, center: THREE.Vector3, detail: boolean): WorldIsland {
  const group = new THREE.Group(); group.position.copy(center);
  const R = def.radius; const seed = def.index * 13 + 7;
  const zones = zonesFor(def);
  const terraced = def.id === 'namar' || def.id === 'asterion';
  const baseOff = def.id === 'neris' ? 7 : 0;

  const rawH = (x: number, z: number) => {
    const r = Math.hypot(x, z);
    let n = fbm(x * def.freq, z * def.freq, seed);
    if (terraced) { const k = n * 5; const f = Math.floor(k); n = (f + sstep(0.35, 0.65, k - f)) / 5; }
    let h = (n - 0.5) * 2 * def.amp;
    if (def.id === 'neris') { const lag = sstep(0.5, 0.68, fbm(x * 0.0018 + 11, z * 0.0018, seed + 5, 3)); h -= lag * 24; }
    if (def.id === 'pyr') { const cr = Math.abs(fbm(x * 0.004, z * 0.004, seed + 9, 3) - 0.5); h -= (1 - sstep(0.0, 0.06, cr)) * 34; }
    if (def.id === 'sarn') h += Math.abs(fbm(x * 0.006, z * 0.006, seed + 3, 3) - 0.5) * 40;
    if (def.id === 'kovan') h = Math.floor(h / 6) * 6;
    let f = 1;
    for (const zn of zones) f = Math.min(f, sstep(zn[2], zn[2] * 1.8, Math.hypot(x - zn[0], z - zn[1])));
    let zh = 0; let zw = 0;
    for (const zn of zones) { const w = 1 - sstep(zn[2], zn[2] * 1.8, Math.hypot(x - zn[0], z - zn[1])); zh += zn[3] * w; zw += w; }
    h = h * f + (zw > 0 ? zh / zw : 0) * (1 - f) + baseOff * f;
    const rim = sstep(R * 0.9, R * 0.995, r);
    return h - rim * 26;
  };
  const localH = (x: number, z: number) => rawH(x, z);

  // --- arazi ağı ---
  const NR = detail ? 120 : 26; const NS = detail ? 220 : 56;
  const pos = new Float32Array((NR + 1) * (NS + 1) * 3); const col = new Float32Array((NR + 1) * (NS + 1) * 3); const uv = new Float32Array((NR + 1) * (NS + 1) * 2);
  const gA = new THREE.Color(def.ground[0]); const gB = new THREE.Color(def.ground[1]); const gC = new THREE.Color(def.ground[2]); const rock = new THREE.Color(def.rock);
  const tmp = new THREE.Color(); const concrete = new THREE.Color(0x77777a);
  const industrial = def.id === 'capa9' || def.id === 'kovan' || def.id === 'eidolon';
  let vi = 0;
  for (let i = 0; i <= NR; i++) {
    const u = i / NR; const r = R * 0.9985 * Math.pow(u, 0.92);
    for (let j = 0; j <= NS; j++) {
      const th = (j / NS) * Math.PI * 2; const x = r * Math.cos(th); const z = r * Math.sin(th);
      const y = localH(x, z);
      pos[vi * 3] = x; pos[vi * 3 + 1] = y; pos[vi * 3 + 2] = z; uv[vi * 2] = x / 60; uv[vi * 2 + 1] = z / 60;
      const nA = fbm(x * 0.006, z * 0.006, seed + 30, 3); const nB = fbm(x * 0.02, z * 0.02, seed + 40, 2);
      tmp.copy(gA).lerp(gB, nA); tmp.lerp(gC, sstep(0.45, 0.7, nB) * 0.7);
      const slope = Math.abs(localH(x + 5, z) - y) + Math.abs(localH(x, z + 5) - y);
      tmp.lerp(rock, sstep(3, 9, slope));
      if (industrial) { let zf = 1; for (const zn of zones) zf = Math.min(zf, sstep(zn[2] * 0.9, zn[2] * 1.5, Math.hypot(x - zn[0], z - zn[1]))); tmp.lerp(concrete, (1 - zf) * 0.9); }
      if (def.water !== null && y < def.water + 1.5) tmp.lerp(new THREE.Color(0xb7a98a), 0.7);
      tmp.lerp(rock, sstep(R * 0.93, R * 0.995, r));
      col[vi * 3] = tmp.r; col[vi * 3 + 1] = tmp.g; col[vi * 3 + 2] = tmp.b;
      vi++;
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < NR; i++) for (let j = 0; j < NS; j++) {
    const a = i * (NS + 1) + j; const b = a + 1; const c = a + NS + 1; const d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); tg.setAttribute('color', new THREE.BufferAttribute(col, 3)); tg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  tg.setIndex(idx); tg.computeVertexNormals();
  const topMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: def.id === 'ayna' ? 0.25 : 0.92, metalness: def.id === 'ayna' ? 0.5 : 0.05, map: getDetailTexture() });
  const top = new THREE.Mesh(tg, topMat); group.add(top);

  // alt kaya
  const NU = detail ? 36 : 14;
  const up = new Float32Array((NU + 1) * (NS + 1) * 3); const uc = new Float32Array((NU + 1) * (NS + 1) * 3);
  vi = 0;
  const rimY = localH(R * 0.9985, 0) ;
  for (let i = 0; i <= NU; i++) {
    const t = i / NU;
    for (let j = 0; j <= NS; j++) {
      const th = (j / NS) * Math.PI * 2;
      const nj = fbm(Math.cos(th) * 2.2 + 5, Math.sin(th) * 2.2 + 5, seed + 60 + i, 2);
      const r = R * 0.9985 * Math.pow(1 - t, 0.75) * (0.88 + nj * 0.25);
      const dep = Math.pow(t, 0.85) * R * 0.82 * (0.75 + nj * 0.5) + (hash2(i, j, seed) - 0.5) * 22 * (1 - t * 0.3);
      up[vi * 3] = r * Math.cos(th); up[vi * 3 + 1] = rimY - dep; up[vi * 3 + 2] = r * Math.sin(th);
      tmp.copy(rock).multiplyScalar(0.55 + nj * 0.6 + (1 - t) * 0.2);
      uc[vi * 3] = tmp.r; uc[vi * 3 + 1] = tmp.g; uc[vi * 3 + 2] = tmp.b; vi++;
    }
  }
  const uidx: number[] = [];
  for (let i = 0; i < NU; i++) for (let j = 0; j < NS; j++) {
    const a = i * (NS + 1) + j; const b = a + 1; const c = a + NS + 1; const d = c + 1;
    uidx.push(a, b, c, b, d, c);
  }
  let ug = new THREE.BufferGeometry();
  ug.setAttribute('position', new THREE.BufferAttribute(up, 3)); ug.setAttribute('color', new THREE.BufferAttribute(uc, 3)); ug.setIndex(uidx);
  ug = ug.toNonIndexed(); ug.computeVertexNormals();
  const underMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, flatShading: true });
  group.add(new THREE.Mesh(ug, underMat));

  // atmosfer kalkanı
  const H = 900;
  const domeMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uCol: { value: new THREE.Color(def.skyHorizon) } },
    vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }',
    fragmentShader: 'uniform vec3 uCol; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.-abs(dot(normalize(vN), normalize(vV))), 3.); gl_FragColor = vec4(uCol*(0.15+f*1.2), f*0.5); }',
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
  dome.scale.set(R * 1.15, H, R * 1.15); dome.position.y = rimY * 0.5; group.add(dome);

  // yerçekimi çapaları + ışık sütunları
  const anchorMat = new THREE.MeshStandardMaterial({ color: 0x2a2d35, metalness: 0.8, roughness: 0.4 });
  const beamMat = new THREE.MeshBasicMaterial({ color: def.sun, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false });
  const nA = def.kind === 'planet' ? 0 : 6;
  for (let i = 0; i < nA; i++) {
    const a = (i / nA) * Math.PI * 2 + 0.3; const x = Math.cos(a) * R * 0.93; const z = Math.sin(a) * R * 0.93; const y = localH(x, z);
    const pil = new THREE.Mesh(new THREE.CylinderGeometry(10, 22, 140, 8), anchorMat); pil.position.set(x, y + 60, z); group.add(pil);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(14, 12, 8), new THREE.MeshBasicMaterial({ color: def.sun })); cap.position.set(x, y + 140, z); group.add(cap);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(5, 9, 1600, 8, 1, true), beamMat); beam.position.set(x, y + 900, z); group.add(beam);
  }

  const pois: POI[] = []; const caches: CacheDef[] = []; const barriers: Barrier[] = [];
  const colliders = (detail ? null : null) as Colliders | null; void colliders;
  const flash = { v: 0 };
  const result: WorldIsland = {
    def, center, group, bubble: { x: center.x, y: center.y, z: center.z, r: R, h: H },
    height: (x, z) => {
      const lx = x - center.x; const lz = z - center.z; const r = Math.hypot(lx, lz);
      if (r > R * 0.985) return -1e9;
      const h = localH(lx, lz);
      return center.y + (def.water !== null ? Math.max(h, def.water) : h);
    },
    walkHeight: (x, z) => {
      const lx = x - center.x; const lz = z - center.z; const r = Math.hypot(lx, lz);
      if (r > R * 0.985) return -1e9;
      const h = localH(lx, lz);
      return center.y + (def.water !== null ? Math.max(h, def.water - 2.5) : h);
    },
    pois, caches, barriers, pad: new THREE.Vector3(center.x, center.y, center.z + 60), arena: new THREE.Vector3(center.x + 320, center.y, center.z - 260),
    update: () => { /* detaylı güncelleme addDetail içinde */ }, lavaY: def.id === 'pyr' ? -14 : null, stormCenter: null, flash,
    dispose: () => { group.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); }); },
  };
  return result;
}

// ---------------------------------------------------------------------------
// Ada detayları: yapılar, props, görev nesneleri
// ---------------------------------------------------------------------------
export function addDetail(w: WorldIsland, col: Colliders, withStory: boolean) {
  const def = w.def; const g = w.group; const c = w.center;
  const P = new Props(); const R = def.radius;
  const hAt = (x: number, z: number) => w.height(x + c.x, z + c.z) - c.y;
  const r2 = seeded(def.index * 997 + 5);
  const updaters: ((t: number, dt: number) => void)[] = [];

  const box = (x: number, z: number, sx: number, sy: number, sz: number, color: number, ry = 0, solid = true, yo = 0) => {
    const y = hAt(x, z) + yo; P.add('box', x, y - 0.3, z, sx, sy + 0.3, sz, color, ry);
    if (solid) col.box(c.x + x, c.z + z, sx / 2, sz / 2, -ry, c.y + y - 1, c.y + y + sy);
  };
  const cyl = (x: number, z: number, d: number, hgt: number, color: number, solid = true, yo = 0) => {
    const y = hAt(x, z) + yo; P.add('cyl', x, y - 0.3, z, d, hgt + 0.3, d, color);
    if (solid) col.circle(c.x + x, c.z + z, d / 2, c.y + y - 1, c.y + y + hgt);
  };
  const lamp = (x: number, y: number, z: number, s: number, color: number) => P.add('lamp', x, y, z, s, s, s, color);
  const inside = (x: number, z: number, m = 0.9) => Math.hypot(x, z) < R * m;
  const poi = (id: string, name: string, x: number, z: number, r = 70) => w.pois.push({ id, name, pos: new THREE.Vector3(c.x + x, c.y + hAt(x, z), c.z + z), r });
  const rustCols = [0xa4502e, 0x7a8a96, 0x5a6a80, 0xb08a3a, 0x8a3a2a, 0x4a5a48, 0x8c8c90];

  const container = (x: number, z: number, ry: number, stack: number, color?: number) => {
    for (let s = 0; s < stack; s++) {
      const cc = color ?? rustCols[Math.floor(r2() * rustCols.length)];
      const y = hAt(x, z) + s * 6.6;
      P.add('box', x, y - 0.2, z, 6, 6.6, 15, cc, ry);
      if (s === stack - 1) col.box(c.x + x, c.z + z, 3, 7.5, -ry, c.y + hAt(x, z) - 1, c.y + y + 6.6);
      else col.box(c.x + x, c.z + z, 3, 7.5, -ry, c.y + y - 1, c.y + y + 6.6);
      if (s === 0 && r2() > 0.6) lamp(x, y + 6.2, z, 0.5, 0xffa040);
    }
  };

  const cluster = (cx: number, cz: number, rad: number, n: number, fn: (x: number, z: number) => void) => {
    for (let i = 0; i < n; i++) { const a = r2() * Math.PI * 2; const d = Math.sqrt(r2()) * rad; const x = cx + Math.cos(a) * d; const z = cz + Math.sin(a) * d; if (inside(x, z)) fn(x, z); }
  };

  switch (def.id) {
    case 'capa9': {
      // iniş pisti ve hangar
      const [px, , pz] = CAPA.pad;
      P.add('cyl', px, hAt(px, pz) - 0.1, pz, 70, 0.8, 70, 0x2c2f36);
      for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; lamp(px + Math.cos(a) * 33, hAt(px, pz) + 0.9, pz + Math.sin(a) * 33, 0.9, i % 3 === 0 ? 0xff9a30 : 0x5ae0ff); }
      box(px - 70, pz + 20, 40, 22, 50, 0x4a5568, 0); box(px - 70, pz + 20, 42, 2, 52, 0x2a2f38, 0, false, 22);
      for (let i = 0; i < 6; i++) lamp(px - 70 + (i - 2.5) * 12, hAt(px, pz) + 18, pz - 6, 1.4, 0x6ae8ff);
      box(px + 80, pz - 10, 14, 30, 14, 0x606a78, 0); lamp(px + 80, hAt(px, pz) + 32, pz - 10, 3, 0x6ae8ff);
      poi('hangar', 'Mavi Fener Hangarı', px - 70, pz + 20, 90);
      // hurda meydanı
      const [ax, , az] = CAPA.arena;
      for (let i = 0; i < 26; i++) { const a = r2() * Math.PI * 2; const d = 45 + r2() * 120; container(ax + Math.cos(a) * d, az + Math.sin(a) * d, Math.round(r2() * 2) * Math.PI / 2 + (r2() - 0.5) * 0.2, 1 + Math.floor(r2() * 2.4)); }
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; cyl(ax + Math.cos(a) * 24, az + Math.sin(a) * 24, 5, 9, 0x60646c); }
      poi('arena', 'Hurda Meydanı', ax, az, 190);
      // konteyner sahaları
      for (const [yx, yz] of [[-200, -350], [480, 120], [-520, -400], [150, 520], [-700, 100], [700, -450]] as [number, number][]) {
        cluster(yx, yz, 110, 16, (x, z) => container(x, z, Math.round(r2() * 2) * Math.PI / 2, 1 + Math.floor(r2() * 3)));
      }
      // vinçler
      for (let i = 0; i < 9; i++) {
        const a = r2() * Math.PI * 2; const d = 300 + r2() * 900; const x = Math.cos(a) * d; const z = Math.sin(a) * d; if (!inside(x, z, 0.85)) continue;
        const hh = 70 + r2() * 50;
        for (const sx of [-6, 6]) for (const sz of [-6, 6]) cyl(x + sx, z + sz, 2, hh, 0xc08a2a, sx === -6 && sz === -6);
        P.add('box', x, hAt(x, z) + hh, z, 20, 4, 70, 0xc08a2a, a); lamp(x, hAt(x, z) + hh + 5, z, 2.5, 0xff3a2a);
      }
      // tersane kalıntısı (kenar)
      for (let k = 0; k < 14; k++) {
        const a = -0.9 + k * 0.13; const rr = R * 0.9; const x = Math.cos(a) * rr; const z = Math.sin(a) * rr; const y = hAt(x, z);
        P.add('box', x, y, z, 6, 160 + Math.sin(k * 1.7) * 60, 6, 0x4a5058, 0, 0, Math.sin(k) * 0.05);
        if (k < 13) P.add('box', x, y + 140, z, 6, 5, 140, 0x4a5058, -a + Math.PI / 2);
        if (k % 3 === 0) lamp(x, y + 170, z, 3, 0xff3a2a);
      }
      // kulelerde lambalar
      for (let i = 0; i < 40; i++) { const x = (r2() - 0.5) * 2 * R * 0.8; const z = (r2() - 0.5) * 2 * R * 0.8; if (!inside(x, z, 0.8)) continue; const hh = 8 + r2() * 14; cyl(x, z, 1.2, hh, 0x555a64); lamp(x, hAt(x, z) + hh + 0.5, z, 1.4, r2() > 0.5 ? 0xffb040 : 0x60e0ff); }
      // hurda yığınları
      for (let i = 0; i < 140; i++) { const x = (r2() - 0.5) * 2 * R * 0.9; const z = (r2() - 0.5) * 2 * R * 0.9; if (!inside(x, z, 0.92)) continue; const s = 3 + r2() * 8; P.add('cone', x, hAt(x, z) - 0.5, z, s, s * 0.8, s, rustCols[Math.floor(r2() * 7)], r2() * 3); }
      // çekirdek kaidesi
      const [kx, , kz] = CAPA.pedestal;
      cyl(kx, kz, 14, 3, 0x30343c); cyl(kx, kz, 8, 6, 0x464c58);
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.78; cyl(kx + Math.cos(a) * 20, kz + Math.sin(a) * 20, 3, 22, 0x4a5058); lamp(kx + Math.cos(a) * 20, hAt(kx, kz) + 23, kz + Math.sin(a) * 20, 2.5, 0x5ae0ff); }
      poi('pedestal', 'Çapa Çekirdeği Sığınağı', kx, kz, 90);
      // karakol
      const [ox, , oz] = CAPA.outpost;
      for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; if (i % 4 === 0) continue; box(ox + Math.cos(a) * 70, oz + Math.sin(a) * 70, 5, 9, 26, 0x5a3a36, a + Math.PI / 2); }
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.78; cyl(ox + Math.cos(a) * 75, oz + Math.sin(a) * 75, 8, 24, 0x4a2a2a); lamp(ox + Math.cos(a) * 75, hAt(ox, oz) + 25, oz + Math.sin(a) * 75, 3, 0xff3a2a); }
      poi('outpost', 'Kül Hattı Karakolu', ox, oz, 130);
      // zaman denemesi kapısı
      poi('trial', 'Halka Zaman Denemesi', CAPA.trial[0], CAPA.trial[2], 90);
      for (const sgn of [-1, 1]) { cyl(CAPA.trial[0] + sgn * 24, CAPA.trial[2], 3, 40, 0x2a2f38, false); lamp(CAPA.trial[0] + sgn * 24, hAt(CAPA.trial[0], CAPA.trial[2]) + 41, CAPA.trial[2], 3, 0xffa030); }
      poi('rim', 'Eski Tersane Kıyısı', R * 0.9 * Math.cos(-0.3), R * 0.9 * Math.sin(-0.3), 200);
      poi('anchor3', 'Yerçekimi Çapası-3', Math.cos(0.3 + 2.1) * R * 0.93, Math.sin(0.3 + 2.1) * R * 0.93, 120);
      poi('crane', 'Terk Edilmiş Vinç Alanı', 600, -100, 150);
      // gizli depolar ve kırılabilir duvarlar
      const cachePos: [number, number][] = [[-200, -420], [560, 190], [-760, 40], [180, 600], [-90, 150], [760, -380]];
      cachePos.forEach(([x, z], i) => makeCache(w, `capa_c${i}`, x, z, hAt));
      // kırılabilir duvarlı depo (Çekiç ve Volkan ile)
      for (const [bx, bz, id] of [[-520, -380, 'capa_b0'], [420, 400, 'capa_b1']] as [number, number, string][]) {
        const cid = `capa_cb${id.slice(-1)}`;
        makeCache(w, cid, bx, bz, hAt, true);
        const wall = new THREE.Mesh(new THREE.BoxGeometry(14, 9, 3), new THREE.MeshStandardMaterial({ color: 0x8a7a68, roughness: 1, emissive: 0x331a08, emissiveIntensity: 0.4 }));
        const y = hAt(bx, bz - 8); wall.position.set(bx, y + 4.5, bz - 8); g.add(wall);
        const ob = col.box(c.x + bx, c.z + bz - 8, 7, 1.5, 0, c.y + y - 1, c.y + y + 9, id);
        w.barriers.push({ id, pos: new THREE.Vector3(c.x + bx, c.y + y + 4, c.z + bz - 8), mesh: wall, obst: ob, hidesCache: cid });
        for (const sx of [-1, 1]) box(bx + sx * 9, bz - 4, 4, 9, 16, 0x5a5048, 0);
      }
      void withStory;
      break;
    }
    case 'neris': {
      // araştırma platformları
      box(0, 0, 70, 0.8, 70, 0x3a4a58, 0, false); P.add('cyl', 0, hAt(0, 0) + 0.7, 0, 62, 0.4, 62, 0x2a323c);
      for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2; lamp(Math.cos(a) * 28, hAt(0, 0) + 3.7, Math.sin(a) * 28, 1, i % 2 ? 0x5ae0ff : 0xffffff); }
      for (const [sx, sz] of [[-30, -30], [30, -30], [-30, 30], [30, 30]]) cyl(sx, sz, 4, 30, 0x4a5a6a, true);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(18, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x9adcf0, transparent: true, opacity: 0.35, roughness: 0.1, metalness: 0.5, emissive: 0x1a6a8a, emissiveIntensity: 0.4 }));
      dome.position.set(55, hAt(55, 40) + 1, 40); g.add(dome); box(55, 40, 26, 4, 26, 0x3a4a58, 0, false);
      poi('platA', 'Araştırma Platformu Alfa', 0, 0, 100);
      for (const [px, pz, n] of [[300, -260, 'Batık Platform Beta'], [-500, 200, 'Resif Rıhtımı'], [420, 380, 'Fırtına Gözlemevi']] as [number, number, string][]) {
        box(px, pz, 40, 3, 40, 0x3a4a58); for (const s of [[-15, -15], [15, 15], [-15, 15], [15, -15]]) cyl(px + s[0], pz + s[1], 3, 22, 0x4a5a6a); lamp(px, hAt(px, pz) + 6, pz, 2, 0x5ae0ff);
        poi('p' + n.length, n, px, pz, 100);
      }
      for (let i = 0; i < 160; i++) { const x = (r2() - 0.5) * 2 * R * 0.9; const z = (r2() - 0.5) * 2 * R * 0.9; if (!inside(x, z, 0.92)) continue; const s = 4 + r2() * 14; P.add('cone', x, hAt(x, z) - 2, z, s, s * (1 + r2()), s, r2() > 0.5 ? 0x4a6a6a : 0x6a8a7a, r2() * 3); }
      for (let i = 0; i < 40; i++) { const x = (r2() - 0.5) * 2 * R * 0.85; const z = (r2() - 0.5) * 2 * R * 0.85; if (!inside(x, z, 0.85)) continue; const s = 3 + r2() * 5; P.add('sph', x, hAt(x, z) + s * 0.2, z, s, s * 0.7, s, [0xff7a9a, 0xffb05a, 0x7affc0][i % 3]); }
      // su
      const water = new THREE.Mesh(new THREE.CircleGeometry(R * 0.985, 64), new THREE.MeshStandardMaterial({ color: def.waterColor, transparent: true, opacity: 0.82, roughness: 0.08, metalness: 0.4, emissive: 0x08202a, emissiveIntensity: 0.4 }));
      water.rotation.x = -Math.PI / 2; water.position.y = (def.water ?? 0); g.add(water);
      // şelaleler
      const wf = new THREE.MeshBasicMaterial({ map: gradientTexture([[0, 'rgba(210,240,255,0.0)'], [0.15, 'rgba(210,240,255,0.55)'], [1, 'rgba(210,240,255,0.0)']]), transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
      for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2 + r2() * 0.2; const m = new THREE.Mesh(new THREE.PlaneGeometry(22 + r2() * 20, 420), wf); m.position.set(Math.cos(a) * R * 0.975, (def.water ?? 0) - 190, Math.sin(a) * R * 0.975); m.rotation.y = -a + Math.PI / 2; g.add(m); }
      // fırtına bulutları
      const cm = new THREE.MeshStandardMaterial({ color: 0x4a5866, roughness: 1, transparent: true, opacity: 0.88 });
      const clouds = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), cm, 70); const mm = new THREE.Matrix4();
      for (let i = 0; i < 70; i++) {
        const a = r2() * Math.PI * 2; const d = Math.sqrt(r2()) * R * 0.95; const s = 80 + r2() * 180;
        mm.compose(new THREE.Vector3(Math.cos(a) * d, 200 + r2() * 260, Math.sin(a) * d), new THREE.Quaternion(), new THREE.Vector3(s * 1.5, s * 0.38, s * 1.5)); clouds.setMatrixAt(i, mm);
      }
      clouds.frustumCulled = false; g.add(clouds);
      w.stormCenter = new THREE.Vector3(c.x, c.y + 330, c.z);
      const flashLight = new THREE.PointLight(0xaad0ff, 0, 3000); flashLight.position.set(0, 300, 0); g.add(flashLight);
      let nextFlash = 3;
      updaters.push((t, dt) => {
        nextFlash -= dt; if (nextFlash < 0) { w.flash.v = 1; nextFlash = 3 + Math.random() * 6; }
        w.flash.v = Math.max(0, w.flash.v - dt * 3); flashLight.intensity = w.flash.v * 600; void t;
      });
      cachePositions(w, 'neris', [[260, 200], [-380, -250], [520, -60]], hAt);
      break;
    }
    case 'namar':
      for (let i = 0; i < 40; i++) { const x = (r2() - 0.5) * 2 * R * 0.85; const z = (r2() - 0.5) * 2 * R * 0.85; if (!inside(x, z, 0.88) || Math.hypot(x, z) < 160) continue; const d = 30 + r2() * 70; cyl(x, z, d, 40 + r2() * 70, 0xa84a28, true, -20); }
      for (let i = 0; i < 18; i++) { const x = (r2() - 0.5) * 1600; const z = (r2() - 0.5) * 1600; if (!inside(x, z, 0.85)) continue; container(x, z, r2() * 3, 1, 0x7a6a50); box(x + 20, z, 8, 5, 14, 0x3a3a40, 0.3); lamp(x, hAt(x, z) + 8, z, 1, 0xff9a30); }
      for (let i = 0; i < 6; i++) { const x = (r2() - 0.5) * 1400; const z = (r2() - 0.5) * 1400; if (!inside(x, z, 0.8)) continue; for (const s of [-8, 8]) cyl(x + s, z, 2.5, 40, 0x6a5040); P.add('box', x, hAt(x, z) + 40, z, 22, 3, 5, 0x6a5040); }
      break;
    case 'veyra':
      for (let i = 0; i < 160; i++) { const x = (r2() - 0.5) * 2 * R * 0.9; const z = (r2() - 0.5) * 2 * R * 0.9; if (!inside(x, z, 0.9) || Math.hypot(x, z) < 140) continue; const hh = 40 + r2() * 110; const tr = 3 + r2() * 5; cyl(x, z, tr, hh, 0x3a2a20, true); P.add('sph', x, hAt(x, z) + hh, z, tr * 7, tr * 3.5, tr * 7, [0x2aa070, 0x30c0a0, 0x4a60d0][i % 3]); if (i % 3 === 0) lamp(x, hAt(x, z) + hh + 2, z, 3, [0x40ffc0, 0x80a0ff][i % 2]); }
      for (let i = 0; i < 260; i++) { const x = (r2() - 0.5) * 2 * R * 0.9; const z = (r2() - 0.5) * 2 * R * 0.9; if (!inside(x, z, 0.9)) continue; const s = 1 + r2() * 3; P.add('cone', x, hAt(x, z), z, s, s * 3, s, 0x2a5a4a); lamp(x, hAt(x, z) + s * 3, z, s * 0.6, [0x40ffc0, 0xff60d0, 0x60a0ff][i % 3]); }
      for (let i = 0; i < 10; i++) { const x = (r2() - 0.5) * 1500; const z = (r2() - 0.5) * 1500; if (!inside(x, z, 0.85)) continue; for (let k = 0; k < 4; k++) box(x + (k - 1.5) * 9, z, 3, 10 + r2() * 14, 3, 0x4a5a50, 0); P.add('box', x, hAt(x, z) + 18, z, 36, 2, 5, 0x4a5a50); }
      break;
    case 'sarn':
      for (let i = 0; i < 120; i++) { const x = (r2() - 0.5) * 2 * R * 0.9; const z = (r2() - 0.5) * 2 * R * 0.9; if (!inside(x, z, 0.9) || Math.hypot(x, z) < 140) continue; const s = 5 + r2() * 18; P.add('cone', x, hAt(x, z) - 1, z, s, s * (2 + r2() * 3), s, [0xbfe4f4, 0x9acce4, 0xe8f4ff][i % 3]); if (s > 14) col.circle(c.x + x, c.z + z, s * 0.3, c.y + hAt(x, z) - 1, c.y + hAt(x, z) + s * 2); }
      for (let i = 0; i < 8; i++) { const x = (r2() - 0.5) * 1400; const z = (r2() - 0.5) * 1400; if (!inside(x, z, 0.8)) continue; box(x, z, 36, 14, 30, 0x6a7a8a, r2()); lamp(x, hAt(x, z) + 16, z, 2, 0x70e0ff); }
      break;
    case 'kovan':
      for (let i = 0; i < 70; i++) { const x = (r2() - 0.5) * 2 * R * 0.88; const z = (r2() - 0.5) * 2 * R * 0.88; if (!inside(x, z, 0.9) || Math.hypot(x, z) < 130) continue; const hh = 20 + r2() * 90; const bw = 30 + r2() * 50; box(x, z, bw, hh, bw * (0.6 + r2() * 0.8), [0x4a4e5a, 0x3a3e4a, 0x5a5048][i % 3], Math.round(r2() * 2) * Math.PI / 2); for (let k = 0; k < 4; k++) lamp(x + (r2() - 0.5) * bw, hAt(x, z) + hh * (0.3 + r2() * 0.6), z + bw * 0.3, 1.6, r2() > 0.5 ? 0xffb040 : 0x70d0ff); if (i % 4 === 0) cyl(x + bw, z, 6, hh * 1.5, 0x6a6a72, false); }
      break;
    case 'pyr': {
      for (let i = 0; i < 120; i++) { const x = (r2() - 0.5) * 2 * R * 0.9; const z = (r2() - 0.5) * 2 * R * 0.9; if (!inside(x, z, 0.9) || Math.hypot(x, z) < 130) continue; const d = 6 + r2() * 14; cyl(x, z, d, 12 + r2() * 50, 0x2a2624, true); if (r2() > 0.8) lamp(x, hAt(x, z) + 3, z, 2, 0xff6a20); }
      const lava = new THREE.Mesh(new THREE.CircleGeometry(R * 0.98, 48), new THREE.MeshBasicMaterial({ color: 0xff5a14 })); lava.rotation.x = -Math.PI / 2; lava.position.y = -14; g.add(lava);
      for (let i = 0; i < 6; i++) { const x = (r2() - 0.5) * 1200; const z = (r2() - 0.5) * 1200; if (!inside(x, z, 0.8)) continue; box(x, z, 20, 10, 20, 0x5a4a42); lamp(x, hAt(x, z) + 11, z, 2, 0xff8a30); }
      break; }
    case 'ayna':
      for (let i = 0; i < 100; i++) { const x = (r2() - 0.5) * 2 * R * 0.9; const z = (r2() - 0.5) * 2 * R * 0.9; if (!inside(x, z, 0.9) || Math.hypot(x, z) < 130) continue; const s = 8 + r2() * 30; P.add('oct', x, hAt(x, z) + s * 0.5, z, s * 0.7, s * 2.2, s * 0.7, [0xa090ff, 0xc0a0ff, 0x80e0ff][i % 3], r2() * 3, 0, (r2() - 0.5) * 0.4); if (s > 22) col.circle(c.x + x, c.z + z, s * 0.35, c.y + hAt(x, z) - 1, c.y + hAt(x, z) + s * 2); if (i % 5 === 0) lamp(x, hAt(x, z) + s * 2.2, z, 2.5, 0xe0c0ff); }
      for (let i = 0; i < 40; i++) { const x = (r2() - 0.5) * 2 * R; const z = (r2() - 0.5) * 2 * R; P.add('oct', x, 80 + r2() * 300, z, 10 + r2() * 24, 22 + r2() * 40, 10 + r2() * 24, 0xb0a0ff, r2() * 3); }
      break;
    case 'eidolon':
      for (let i = 0; i < 40; i++) { const x = (r2() - 0.5) * 2 * R * 0.95; const z = (r2() - 0.5) * 2 * R * 0.95; const s = 30 + r2() * 90; P.add('box', x, hAt(x, z) + (inside(x, z, 0.9) ? 0 : 60 + r2() * 200) - 4, z, s, s * 0.3 + 8, s * 2.2, 0x3a3a40, r2() * 3, (r2() - 0.5) * 0.4, (r2() - 0.5) * 0.4); if (r2() > 0.6) lamp(x, hAt(x, z) + s * 0.4, z, 3, 0xff3a2a); }
      for (let i = 0; i < 24; i++) { const x = (r2() - 0.5) * 1800; const z = (r2() - 0.5) * 1800; if (!inside(x, z, 0.8) || Math.hypot(x, z) < 140) continue; box(x, z, 18, 16 + r2() * 40, 18, 0x4a4a52, r2() * 3); lamp(x, hAt(x, z) + 18, z, 2, 0xff3a2a); }
      break;
    case 'asterion':
      for (let i = 0; i < 60; i++) { const x = (r2() - 0.5) * 2 * R * 0.8; const z = (r2() - 0.5) * 2 * R * 0.8; if (!inside(x, z, 0.85) || Math.hypot(x, z) < 160) continue; const s = 12 + r2() * 30; P.add('box', x, hAt(x, z) - 4, z, s, s * (1 + r2() * 2), s, 0x8a6244, r2() * 3); }
      for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; const x = Math.cos(a) * 160; const z = Math.sin(a) * 160; cyl(x, z, 8, 60, 0x7a6a5a); lamp(x, hAt(x, z) + 62, z, 4, 0x70e0ff); }
      P.add('cyl', 0, hAt(0, 0), 0, 220, 1.4, 220, 0x2a2420);
      break;
  }

  // zemin lambaları — ortak havuz
  const stdMat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: def.id === 'ayna' ? 0.7 : 0.35, map: getDetailTexture() });
  const lampMat = new THREE.MeshBasicMaterial({});
  P.finish(g, stdMat, lampMat);

  // lavlar için çatlak ışıkları
  w.update = (t, dt) => { updaters.forEach((u) => u(t, dt)); w.caches.forEach((ch) => { if (!ch.taken) { ch.mesh.rotation.y += dt; ch.mesh.position.y += Math.sin(t * 2 + ch.pos.x) * dt * 0.4; } }); };
}

function makeCache(w: WorldIsland, id: string, x: number, z: number, hAt: (x: number, z: number) => number, hidden = false) {
  const m = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(4, 3, 4), new THREE.MeshStandardMaterial({ color: 0x2a3038, metalness: 0.8, roughness: 0.3, emissive: 0xffb030, emissiveIntensity: 0.6 }));
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(1.3), new THREE.MeshBasicMaterial({ color: 0xffd060 }));
  core.position.y = 3; m.add(box, core);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 60, 6, 1, true), new THREE.MeshBasicMaterial({ color: 0xffc040, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
  beam.position.y = 30; m.add(beam);
  const y = hAt(x, z); m.position.set(x, y + 2, z);
  w.group.add(m);
  w.caches.push({ id, pos: new THREE.Vector3(w.center.x + x, w.center.y + y + 2, w.center.z + z), mesh: m, taken: false });
  void hidden;
}
function cachePositions(w: WorldIsland, prefix: string, list: [number, number][], hAt: (x: number, z: number) => number) {
  list.forEach(([x, z], i) => makeCache(w, `${prefix}_c${i}`, x, z, hAt));
}

// ---------------------------------------------------------------------------
// GÖKYÜZÜ, YILDIZLAR, SOLVAR, ASTERION
// ---------------------------------------------------------------------------
export interface SkyUniforms {
  uAtm: { value: number }; uTop: { value: THREE.Color }; uHor: { value: THREE.Color }; uSunDir: { value: THREE.Vector3 };
  uSunCol: { value: THREE.Color }; uTime: { value: number }; uAurora: { value: number }; uFlash: { value: number }; uDark: { value: number };
}

export function buildSky(): { mesh: THREE.Mesh; u: SkyUniforms } {
  const u: SkyUniforms = {
    uAtm: { value: 1 }, uTop: { value: new THREE.Color(0x2060a0) }, uHor: { value: new THREE.Color(0xe0a070) }, uSunDir: { value: new THREE.Vector3(0.5, 0.35, -0.8).normalize() },
    uSunCol: { value: new THREE.Color(0xffd0a0) }, uTime: { value: 0 }, uAurora: { value: 0 }, uFlash: { value: 0 }, uDark: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: u as unknown as Record<string, THREE.IUniform>, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position = p.xyww; }',
    fragmentShader: `
      uniform float uAtm; uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uSunDir; uniform vec3 uSunCol; uniform float uTime; uniform float uAurora; uniform float uFlash; uniform float uDark;
      varying vec3 vD;
      float h3(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
      float n3(vec3 p){ vec3 i=floor(p); vec3 f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
                   mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
      float fbm(vec3 p){ float a=.5; float s=0.; for(int i=0;i<5;i++){ s+=a*n3(p); p*=2.03; a*=.5; } return s; }
      void main(){
        vec3 d = normalize(vD);
        // uzay: nebula + yıldızlar
        float nb = fbm(d*2.6+vec3(3.,1.,7.)); float nb2 = fbm(d*5.+vec3(9.,2.,1.)+nb);
        vec3 neb = mix(vec3(0.02,0.015,0.05), vec3(0.35,0.12,0.4), smoothstep(0.35,0.8,nb)) + vec3(0.05,0.25,0.35)*smoothstep(0.5,0.9,nb2)*0.6;
        neb *= 0.9;
        vec3 sp = d*260.; vec3 ip = floor(sp); vec3 fp = fract(sp)-.5; float hh = h3(ip);
        float star = step(0.975,hh)*smoothstep(0.5,0.0,length(fp))*(0.5+hh*1.5);
        vec3 spaceCol = neb + vec3(star)*vec3(0.9,0.95,1.1);
        // solvar
        float sd = max(dot(d, normalize(uSunDir)),0.);
        float disc = smoothstep(0.9982,0.9992,sd);
        float glow = pow(sd,48.)*0.7 + pow(sd,6.)*0.12;
        vec3 sun = uSunCol*(disc*3.0+glow);
        // atmosfer
        float t = clamp(d.y*1.4+0.12,0.,1.);
        vec3 atm = mix(uHor, uTop, pow(t,0.7));
        atm = mix(atm*0.6, atm, smoothstep(-0.4,0.1,d.y));
        atm *= (1.0-uDark*0.55);
        atm += uSunCol*pow(sd,8.)*0.35;
        atm += vec3(0.6,0.7,1.0)*uFlash;
        vec3 col = mix(spaceCol, atm, uAtm) + sun*(1.0-uAtm*0.4);
        if(uAurora>0.01 && d.y>0.05){
          float bands = sin(d.x*6.+fbm(d*3.+uTime*0.05)*6.+uTime*0.3)*0.5+0.5;
          float a = smoothstep(0.5,1.0,bands)*smoothstep(0.05,0.35,d.y)*smoothstep(0.9,0.4,d.y);
          col += mix(vec3(0.1,1.0,0.5), vec3(0.6,0.2,1.0), d.y*1.6)*a*uAurora*0.9;
        }
        gl_FragColor = vec4(col,1.);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 24), mat);
  mesh.frustumCulled = false; mesh.renderOrder = -10;
  return { mesh, u };
}

export function buildPlanet(def: IslandDef, center: THREE.Vector3): THREE.Group {
  const g = new THREE.Group(); g.position.copy(center);
  const Rp = 9000;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uSun: { value: new THREE.Vector3(0.5, 0.35, -0.8).normalize() } },
    vertexShader: 'varying vec3 vP; varying vec3 vN; varying vec3 vV; void main(){ vP = normalize(position); vN = normalize(mat3(modelMatrix)*normal); vec4 wp = modelMatrix*vec4(position,1.); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix*viewMatrix*wp; }',
    fragmentShader: `uniform vec3 uSun; varying vec3 vP; varying vec3 vN; varying vec3 vV;
      float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,37.719)))*43758.5453); }
      float n(vec3 p){ vec3 i=floor(p); vec3 f=fract(p); f=f*f*(3.-2.*f);
        return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
      void main(){
        float a = n(vP*5.)*.5 + n(vP*14.)*.3 + n(vP*40.)*.2;
        float canyon = smoothstep(0.46,0.5,abs(n(vP*9.)-0.5)*2.0);
        vec3 c = mix(vec3(0.55,0.36,0.24), vec3(0.8,0.6,0.42), a);
        c = mix(c*0.45, c, canyon);
        float l = clamp(dot(normalize(vN), uSun)*0.9+0.12, 0.04, 1.0);
        float fr = pow(1.-max(dot(normalize(vN), vV),0.), 2.5);
        vec3 col = c*l + vec3(0.45,0.7,1.0)*fr*0.8*clamp(l+0.3,0.,1.);
        gl_FragColor = vec4(col,1.); }`,
  });
  g.add(new THREE.Mesh(new THREE.SphereGeometry(Rp, 64, 48), mat));
  // kırık yörünge halkası
  const ringMat = new THREE.MeshStandardMaterial({ color: 0x8a8f98, metalness: 0.8, roughness: 0.4, emissive: 0x20303a, emissiveIntensity: 0.5 });
  const rg = new THREE.Group(); rg.rotation.set(1.2, 0.3, 0.2);
  const segs: [number, number][] = [[0, 1.5], [1.9, 2.8], [3.2, 4.6], [5.0, 5.6]];
  segs.forEach(([a0, a1]) => { const t = new THREE.Mesh(new THREE.TorusGeometry(Rp * 1.45, 90, 8, 80, a1 - a0), ringMat); t.rotation.z = a0; rg.add(t); });
  const rnd2 = seeded(77);
  for (let i = 0; i < 90; i++) { const a = rnd2() * Math.PI * 2; const d = Rp * (1.38 + rnd2() * 0.14); const m = new THREE.Mesh(new THREE.BoxGeometry(100 + rnd2() * 300, 60 + rnd2() * 120, 100 + rnd2() * 300), ringMat); m.position.set(Math.cos(a) * d, Math.sin(a) * d, (rnd2() - 0.5) * 200); m.rotation.set(rnd2() * 3, rnd2() * 3, rnd2() * 3); rg.add(m); }
  g.add(rg);
  void def;
  return g;
}

// ---------------------------------------------------------------------------
// EN: ROTA — Çapa-9 → Neris uçuş koridoru
// ---------------------------------------------------------------------------
export interface RouteWorld {
  group: THREE.Group;
  debris: { pos: THREE.Vector3; r: number; alive: boolean; idx: number }[];
  debrisMesh: THREE.InstancedMesh;
  hideDebris(i: number): void;
  slipstream: { z0: number; z1: number };
  gate: THREE.Object3D;
  update(t: number): void;
}

export function buildRoute(): RouteWorld {
  const g = new THREE.Group(); const r = seeded(4242);
  const mat = new THREE.MeshBasicMaterial({});
  const lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(3.2, 8, 6), mat, 120); const mm = new THREE.Matrix4();
  // koridor ışıkları ve işaret halkaları
  const pathPts: [number, number, number][] = [[0, 380, -1900], [60, 420, -2800], [-80, 380, -3700], [0, 380, -4500], [0, 400, -5000], [0, 330, -7050]];
  const pathAt = (z: number): [number, number] => {
    for (let i = 0; i < pathPts.length - 1; i++) { const a = pathPts[i]; const b = pathPts[i + 1]; if (z <= a[2] && z >= b[2]) { const t = (a[2] - z) / (a[2] - b[2]); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; } }
    return [0, 380];
  };
  let li = 0;
  for (let z = -1700; z > -7100; z -= 140) {
    const [x, y] = pathAt(z);
    for (const s of [-1, 1]) { if (li >= 120) break; mm.makeTranslation(x + s * 75, y, z); lamps.setMatrixAt(li, mm); lamps.setColorAt(li, new THREE.Color(s < 0 ? 0xff7a40 : 0x50e0ff)); li++; }
  }
  lamps.count = li; lamps.instanceMatrix.needsUpdate = true; if (lamps.instanceColor) lamps.instanceColor.needsUpdate = true; lamps.frustumCulled = false; g.add(lamps);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x60e8ff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false });
  for (let z = -2200; z > -7000; z -= 620) { const [x, y] = pathAt(z); const t = new THREE.Mesh(new THREE.TorusGeometry(90, 2.6, 6, 40), ringMat); t.position.set(x, y, z); g.add(t); }

  // enkaz kuşağı
  const N = 150; const rockGeo = new THREE.IcosahedronGeometry(1, 0);
  const dm = new THREE.InstancedMesh(rockGeo, new THREE.MeshStandardMaterial({ color: 0x6a625a, roughness: 1, flatShading: true }), N);
  const debris: RouteWorld['debris'] = []; const basis = new THREE.Matrix4();
  for (let i = 0; i < N; i++) {
    const z = -2200 - r() * 1800; const [px, py] = pathAt(z);
    const x = px + (r() - 0.5) * 420; const y = py + (r() - 0.5) * 240; const rad = 5 + r() * 24;
    // koridor merkezini bir miktar boş bırak
    const cx = Math.abs(x - px) < 45 && Math.abs(y - py) < 40; const xx = cx ? x + 90 * Math.sign(x - px || 1) : x;
    const pos = new THREE.Vector3(xx, y, z);
    basis.compose(pos, new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 3, r() * 3, r() * 3)), new THREE.Vector3(rad, rad * (0.6 + r() * 0.6), rad * (0.8 + r() * 0.5)));
    dm.setMatrixAt(i, basis); debris.push({ pos, r: rad * 0.9, alive: true, idx: i });
  }
  dm.frustumCulled = false; g.add(dm);

  // kıvrım hattı
  const z0 = -5000; const z1 = -6750;
  const lines: number[] = [];
  for (let i = 0; i < 520; i++) { const a = r() * Math.PI * 2; const d = 40 + r() * 140; const zz = z0 - r() * (z1 - z0) * -1; const len = 60 + r() * 220; lines.push(Math.cos(a) * d, 400 + Math.sin(a) * d, zz, Math.cos(a) * d, 400 + Math.sin(a) * d, zz - len); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  const sl = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x80d8ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
  sl.frustumCulled = false; g.add(sl);
  const gate = new THREE.Group();
  const gm = new THREE.MeshBasicMaterial({ color: 0xffb040, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const big = new THREE.Mesh(new THREE.TorusGeometry(130, 6, 8, 60), gm); gate.add(big);
  const small = new THREE.Mesh(new THREE.TorusGeometry(100, 3, 8, 60), ringMat); gate.add(small);
  gate.position.set(0, 400, -5000); g.add(gate);
  const exit = new THREE.Mesh(new THREE.TorusGeometry(130, 5, 8, 60), ringMat); exit.position.set(0, 400, -6750); g.add(exit);
  return {
    group: g, debris, debrisMesh: dm, slipstream: { z0, z1 },
    hideDebris(i: number) { debris[i].alive = false; basis.makeScale(0, 0, 0); dm.setMatrixAt(i, basis); dm.instanceMatrix.needsUpdate = true; },
    gate, update(t: number) { big.rotation.z = t * 0.6; small.rotation.z = -t * 0.9; },
  };
}

export const ALL_ISLANDS = ISLANDS;
export { rnd };
