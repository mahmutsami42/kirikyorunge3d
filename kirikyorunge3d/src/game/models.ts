import * as THREE from 'three';
import type { EnemyDef, RobotDef } from '../data/types';

// ---------------------------------------------------------------------------
// Prosedürel, eklemli robot modelleri: her robotun kendine ait uçak ve robot formu,
// parça parça dönüşüm (kademeli) animasyonu vardır.
// ---------------------------------------------------------------------------
type V3 = [number, number, number];
const BOX = new THREE.BoxGeometry(1, 1, 1);
const CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 14);
const CONE = new THREE.ConeGeometry(0.5, 1, 12);
const SPH = new THREE.SphereGeometry(0.5, 16, 12);
const TORUS = new THREE.TorusGeometry(0.5, 0.06, 8, 32);
export const GEO = { BOX, CYL, CONE, SPH, TORUS };

interface Pose { p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3 }
interface Part { mesh: THREE.Mesh; v: Pose; r: Pose; delay: number; name: string }

const mkPose = (p: V3, r: V3, s: V3): Pose => ({
  p: new THREE.Vector3(...p), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], r[1], r[2])), s: new THREE.Vector3(...s),
});
const easeBack = (x: number) => { const c1 = 0.9; const c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export interface RobotModel {
  group: THREE.Group;
  halfH: number;
  mats: THREE.MeshStandardMaterial[];
  flames: THREE.Mesh[];
  setForm(t: number): void;
  walk(phase: number, amount: number): void;
  spin(dt: number): void;
  setFlame(power: number, show: boolean): void;
  setCloak(a: number): void;
  engineAnchors: THREE.Vector3[];
  muzzleRobot: THREE.Object3D;
  muzzleVeh: THREE.Object3D;
  footL: THREE.Mesh | null; footR: THREE.Mesh | null;
  dispose(): void;
}

export function buildRobot(def: RobotDef, ghost = false): RobotModel {
  const sp = def.model;
  const group = new THREE.Group();
  const mk = (color: number, metal: number, rough: number, emissive = 0, ei = 0) => {
    const m = new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough, emissive, emissiveIntensity: ei });
    return m;
  };
  const M = {
    main: mk(def.color, 0.55, 0.35),
    sec: mk(new THREE.Color(def.color).multiplyScalar(0.55).getHex(), 0.6, 0.45),
    acc: mk(def.accent, 0.4, 0.4),
    dark: mk(0x16181e, 0.8, 0.4),
    glow: mk(def.glow, 0.1, 0.4, def.glow, 2.4),
    glass: mk(0x0a1018, 0.9, 0.1, def.glow, 0.5),
  };
  const mats = Object.values(M);
  const parts: Part[] = [];
  const spinners: { obj: THREE.Object3D; axis: 'x' | 'y' | 'z'; speed: number }[] = [];
  const hs = sp.h; const bk = sp.bulk;
  const L = sp.len; const Wd = sp.wid; const Ht = sp.hei;
  const wg = sp.wing;
  const rp = (x: number, y: number, z: number): V3 => [x * bk * hs, y * hs, z * bk * hs];
  const rs = (x: number, y: number, z: number): V3 => [x * bk * hs, y * hs, z * bk * hs];
  const Z: V3 = [0, 0, 0];

  const add = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material, vp: V3, vr: V3, vs: V3, rpos: V3, rr: V3, rsc: V3, delay = 0) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = false;
    group.add(mesh);
    parts.push({ mesh, name, v: mkPose(vp, vr, vs), r: mkPose(rpos, rr, rsc), delay });
    return mesh;
  };

  const nl = sp.nose === 'long' ? L * 0.5 : sp.nose === 'blunt' ? L * 0.14 : L * 0.34;
  // gövde
  add('torso', BOX, M.main, [0, 0, 0], Z, [Wd, Ht, L], rp(0, 1.2, 0), Z, rs(2.2, 2.2, 1.5), 0.1);
  add('back', BOX, M.sec, [0, Ht * 0.55, L * 0.2], Z, [Wd * 0.55, Ht * 0.35, L * 0.45], rp(0, 1.45, 0.95), Z, rs(1.6, 2.0, 0.7), 0.15);
  add('nose', CONE, M.acc, [0, 0, -L / 2 - nl / 2], [-Math.PI / 2, 0, 0], [Wd * (sp.nose === 'blunt' ? 1.0 : 0.92), nl, Ht * 0.92], rp(0, 1.0, -0.85), [-Math.PI / 2, 0, 0], rs(1.1, 0.9, 1.1), 0.05);
  // kafa/kanopi
  const headGeo = sp.head === 'helm' ? BOX : SPH;
  add('head', headGeo, M.glass, [0, Ht * 0.5 + 0.1, -L * 0.12], Z, [Wd * 0.6, Ht * 0.55, L * 0.28], rp(0, 3.05, -0.05), Z, rs(0.95, 0.85, 0.95), 0.0);
  add('eye', BOX, M.glow, [0, Ht * 0.5 + 0.18, -L * 0.24], Z, [Wd * 0.4, 0.1, 0.2], rp(0, 3.08, -0.5), Z, rs(0.8, 0.18, 0.1), 0.0);
  switch (sp.head) {
    case 'crest': add('hd', BOX, M.acc, [0, Ht * 0.5 + 0.55, L * 0.08], Z, [0.15, 0.7, L * 0.3], rp(0, 3.6, 0.1), Z, rs(0.14, 0.55, 0.95)); break;
    case 'horn': add('hd', CONE, M.acc, [0, Ht * 0.5 + 0.4, -L * 0.1], [-1.2, 0, 0], [0.4, 1.4, 0.4], rp(0, 3.85, -0.1), Z, rs(0.3, 1.0, 0.3)); break;
    case 'antenna': add('hd', CYL, M.acc, [0.55, Ht * 0.5 + 0.5, L * 0.05], Z, [0.07, 1.3, 0.07], rp(0.4, 3.9, 0.1), Z, rs(0.06, 0.9, 0.06)); break;
    case 'helm': add('hd', BOX, M.sec, [0, Ht * 0.5 + 0.42, -L * 0.1], Z, [Wd * 0.7, 0.2, L * 0.3], rp(0, 3.45, 0), Z, rs(1.15, 0.3, 1.1)); break;
    default: add('hd', BOX, M.dark, [0, Ht * 0.5 + 0.3, -L * 0.2], Z, [Wd * 0.5, 0.12, 0.3], rp(0, 3.4, -0.45), Z, rs(0.9, 0.12, 0.2)); break;
  }
  add('pelvis', BOX, M.dark, [0, -Ht * 0.15, L * 0.3], Z, [Wd * 0.8, Ht * 0.6, L * 0.35], rp(0, -0.35, 0), Z, rs(1.6, 0.7, 1.2), 0.2);

  const engines: V3[] = [];
  for (const sgn of [-1, 1]) {
    // kanatlar
    add('wing' + sgn, BOX, M.main, [sgn * (Wd / 2 + wg.span / 4), wg.y, wg.z], [0, -sgn * wg.sweep, 0], [wg.span / 2, wg.thick, wg.chord],
      rp(sgn * 1.15, 2.25, 0.95), [0, -sgn * 0.3, sgn * 1.05], [wg.span * 0.26 * hs, wg.thick * 1.3, wg.chord * 0.6 * hs], 0.05);
    add('wtip' + sgn, BOX, M.acc, [sgn * (Wd / 2 + wg.span / 2 - 0.1), wg.y, wg.z + Math.sin(wg.sweep) * wg.span * 0.35], [0, -sgn * wg.sweep, 0], [wg.span * 0.1, wg.thick * 1.3, wg.chord * 0.7],
      rp(sgn * 1.9, 3.8, 1.2), [0, -sgn * 0.3, sgn * 1.05], [wg.span * 0.07 * hs, wg.thick * 1.5, wg.chord * 0.4 * hs], 0.12);
    // kuyruklar → omuz zırhı
    const sh = sp.shoulders;
    const shR = [rp(sgn * 1.95, 2.15, 0), [0, 0, -sgn * 0.25] as V3, rs(0.95 * sh, 0.85 * sh, 1.2 * sh)] as const;
    const finH = Ht * 1.2 + 1.2;
    if (sp.tail === 'twin') add('tail' + sgn, BOX, M.sec, [sgn * Wd * 0.55, Ht * 0.5 + finH * 0.4, L * 0.38], [0, 0, -sgn * 0.22], [0.22, finH, L * 0.2], shR[0], shR[1], shR[2], 0.2);
    else if (sp.tail === 'v') add('tail' + sgn, BOX, M.sec, [sgn * Wd * 0.6, Ht * 0.5 + finH * 0.3, L * 0.4], [0, 0, -sgn * 0.7], [0.2, finH, L * 0.2], shR[0], shR[1], shR[2], 0.2);
    else if (sp.tail === 'single') {
      if (sgn < 0) add('tail' + sgn, BOX, M.sec, [0, Ht * 0.5 + finH * 0.45, L * 0.4], Z, [0.25, finH * 1.2, L * 0.25], shR[0], shR[1], shR[2], 0.2);
      else add('tail' + sgn, BOX, M.sec, [0, 0.2, L * 0.46], Z, [Wd + wg.span * 0.4, 0.2, L * 0.14], shR[0], shR[1], shR[2], 0.2);
    } else if (sp.tail === 'boom') add('tail' + sgn, CYL, M.sec, [sgn * (Wd / 2 + wg.span * 0.2), wg.y + 0.3, wg.z * 0.4], [Math.PI / 2, 0, 0], [0.55, L * 0.95, 0.55], shR[0], shR[1], shR[2], 0.2);
    else add('tail' + sgn, BOX, M.sec, [sgn * Wd * 0.35, 0, L * 0.3], Z, [0.3, 0.3, 0.3], shR[0], shR[1], shR[2], 0.2);

    // kollar
    add('uarm' + sgn, BOX, M.main, [sgn * Wd * 0.5, -Ht * 0.1, -L * 0.12], Z, [0.55, 0.55, L * 0.45], rp(sgn * 1.75, 1.2, 0), Z, rs(0.75, 1.5, 0.75), 0.25);
    add('farm' + sgn, BOX, M.sec, [sgn * Wd * 0.35, -Ht * 0.5 - 0.1, -L * 0.2], Z, [0.45, 0.45, L * 0.5], rp(sgn * 1.78, -0.35, -0.05), Z, rs(0.85 * sp.fist, 1.3, 0.85 * sp.fist), 0.3);
    // bacaklar
    const e4 = sp.engines === 4;
    add('thigh' + sgn, e4 ? CYL : BOX, e4 ? M.dark : M.main,
      e4 ? [sgn * (Wd / 2 + wg.span * 0.2), wg.y, wg.z + wg.chord * 0.2] : [sgn * Wd * 0.3, -Ht * 0.15, L * 0.28], e4 ? [Math.PI / 2, 0, 0] : Z, e4 ? [1.1, L * 0.3, 1.1] : [0.6, 0.6, L * 0.3],
      rp(sgn * 0.62, -1.3, 0), Z, rs(0.85, 1.5, 0.95), 0.35);
    if (e4) engines.push([sgn * (Wd / 2 + wg.span * 0.2), wg.y, wg.z + wg.chord * 0.2 + L * 0.15 + 0.6]);
    const ex = sp.engines === 1 ? sgn * Wd * 0.18 : sgn * Wd * 0.32;
    add('shin' + sgn, CYL, M.dark, [ex, 0, L / 2 + 0.5], [Math.PI / 2, 0, 0], [Wd * 0.4, 1.8, Wd * 0.4], rp(sgn * 0.62, -2.55, 0), Z, rs(0.9, 1.7, 1.0), 0.4);
    engines.push([ex, 0, L / 2 + 1.4]);
    add('foot' + sgn, BOX, M.acc, [sgn * Wd * 0.3, -Ht * 0.5 - 0.1, L * 0.15], Z, [0.4, 0.15, L * 0.4], rp(sgn * 0.62, -3.35, -0.25), Z, rs(1.0, 0.35, 1.7), 0.45);
  }
  // silah (sağ elde)
  add('gun', BOX, M.dark, [0, -Ht * 0.45, -L * 0.42], Z, [0.35, 0.35, L * 0.32], rp(1.8, -0.35, -1.3), Z, rs(0.4, 0.4, 2.0), 0.5);
  add('gun2', BOX, M.dark, [0.3, -Ht * 0.45, -L * 0.42], Z, [def.weapon.barrels > 1 ? 0.25 : 0.001, 0.25, L * 0.3], rp(2.1, -0.2, -1.3), Z, rs(def.weapon.barrels > 1 ? 0.25 : 0.001, 0.25, 1.9), 0.5);
  add('muz', BOX, M.glow, [0, -Ht * 0.45, -L * 0.58], Z, [0.2, 0.2, 0.2], rp(1.8, -0.35, -2.35), Z, rs(0.22, 0.22, 0.22), 0.5);

  // --- Robota özgü ekler ---
  const wy = wg.y; const wz = wg.z; const span = wg.span;
  for (const ex of sp.extras) {
    switch (ex) {
      case 'shield':
        for (const sgn of [-1, 1]) add('x_sh' + sgn, BOX, M.sec, [sgn * (Wd / 2 + 0.55), 0, -L * 0.2], Z, [0.28, Ht * 1.1, L * 0.5], rp(sgn * 2.5, 1.7, -0.2), [0, 0, -sgn * 0.12], rs(0.3, 2.6, 1.7), 0.3);
        break;
      case 'pods':
        for (const sgn of [-1, 1]) add('x_pd' + sgn, CYL, M.dark, [sgn * (Wd / 2 + span * 0.35), wy - 0.5, -1], [Math.PI / 2, 0, 0], [0.9, 3.8, 0.9], rp(sgn * 2.3, -0.2, -1.2), [Math.PI / 2, 0, 0], rs(0.9, 3.2, 0.9), 0.4);
        break;
      case 'sensor':
        add('x_sn', CYL, M.acc, [0, 0, -L / 2 - nl - 1.4], [Math.PI / 2, 0, 0], [0.14, 3.6, 0.14], rp(0, 4.5, -0.2), Z, rs(0.08, 1.2, 0.08), 0.1);
        break;
      case 'bombbay':
        add('x_bb', BOX, M.dark, [0, -Ht * 0.65, 0], Z, [Wd * 0.8, Ht * 0.7, L * 0.45], rp(0, 0.9, 1.4), Z, rs(1.8, 2.0, 0.9), 0.3);
        for (const sgn of [-1, 1]) add('x_mp' + sgn, CYL, M.sec, [sgn * (Wd / 2 + span * 0.3), wy - 0.7, wz - 1], [Math.PI / 2, 0, 0], [0.95, 3.4, 0.95], rp(sgn * 2.1, 2.7, 0.4), [Math.PI / 2, 0, 0], rs(0.8, 2.6, 0.8), 0.35);
        break;
      case 'rotors':
        for (const sgn of [-1, 1]) {
          const fan = add('x_rt' + sgn, CYL, M.dark, [sgn * (Wd / 2 + span / 2 + 0.6), wy + 0.8, wz - 0.5], Z, [3, 0.5, 3], rp(sgn * 1.7, 2.9, 1.3), [0, 0, sgn * 0.45], rs(2.3, 0.4, 2.3), 0.15);
          const g = new THREE.Group(); const b1 = new THREE.Mesh(BOX, M.glow); b1.scale.set(0.95, 0.6, 0.07);
          const b2 = b1.clone(); b2.rotation.y = Math.PI / 2; g.add(b1, b2); g.position.y = 0.6; fan.add(g);
          spinners.push({ obj: g, axis: 'y', speed: 40 });
        }
        break;
      case 'horseshoe':
        for (const sgn of [-1, 1]) add('x_hs' + sgn, BOX, sgn < 0 ? M.acc : M.glow, [sgn * 1.2, 0, -L / 2 - 1.4], Z, [0.6, 0.6, 3], rp(sgn * 1.05, 3.8, 0.1), Z, rs(0.6, 2.2, 0.6), 0.1);
        break;
      case 'drill':
        add('x_dr', CONE, M.acc, [0, 0, -L / 2 - nl - 1.6], [-Math.PI / 2, 0, 0], [Wd * 0.95, 5.2, Ht * 0.95], rp(1.9, -0.7, -2.4), [-Math.PI / 2, 0, 0], rs(1.4, 3.6, 1.4), 0.2);
        break;
      case 'bays':
        for (const sgn of [-1, 1]) add('x_by' + sgn, BOX, M.dark, [sgn * (Wd / 2 + span * 0.22), wy - 0.55, wz - 0.5], Z, [1.1, 0.9, 3.4], rp(sgn * 1.15, 2.1, 1.3), Z, rs(0.9, 1.8, 0.9), 0.3);
        break;
      case 'cross':
        add('x_c1', BOX, M.acc, [0, Ht * 0.5 + 0.15, 0.8], Z, [2.0, 0.12, 0.6], rp(0, 1.45, -0.8), Z, rs(1.2, 0.38, 0.1), 0.2);
        add('x_c2', BOX, M.acc, [0, Ht * 0.5 + 0.16, 0.8], Z, [0.6, 0.12, 2.0], rp(0, 1.45, -0.81), Z, rs(0.38, 1.2, 0.1), 0.2);
        break;
      case 'rail':
        add('x_rl', BOX, M.dark, [0, -0.15, -L / 2 - nl - 2], Z, [0.32, 0.32, 8.5], rp(1.4, 0.7, -3.6), Z, rs(0.34, 0.34, 7.8), 0.3);
        add('x_rg', BOX, M.glow, [0, -0.15, -L / 2 - nl - 5], Z, [0.4, 0.4, 0.5], rp(1.4, 0.7, -7.2), Z, rs(0.4, 0.4, 0.5), 0.3);
        break;
      case 'coils':
        for (const sgn of [-1, 1]) for (const k of [0.3, 0.55]) add('x_cl' + sgn + k, CONE, M.glow, [sgn * (Wd / 2 + span * k), wy + 0.5, wz], [0, 0, 0], [0.45, 2.2, 0.45], rp(sgn * (0.5 + k), 3.6, 1.0), [0, 0, -sgn * 0.2], rs(0.32, 2.4, 0.32), 0.3);
        break;
      case 'ring': {
        const ring = add('x_ring', TORUS, M.glow, [0, 0, 0.5], Z, [Wd * 2.4, Wd * 2.4, Wd * 2.4], rp(0, 2.3, 1.3), Z, rs(5, 5, 5), 0.25);
        const inner = new THREE.Mesh(TORUS, M.acc); inner.scale.setScalar(0.8); ring.add(inner);
        spinners.push({ obj: inner, axis: 'z', speed: 3 });
        break;
      }
      case 'dish':
        add('x_ds', CYL, M.acc, [0, Ht * 0.5 + 1.0, L * 0.12], [-0.5, 0, 0], [2.8, 0.25, 2.8], rp(0.9, 3.4, 1.1), [0.2, 0, -0.5], rs(2.1, 0.25, 2.1), 0.2);
        break;
      case 'modules': {
        const spec: [number, V3, V3][] = [
          [-1, [-(Wd / 2 + 1), 0.3, -L * 0.1], rp(-2.6, 1.0, 0)], [1, [Wd / 2 + 1, 0.3, -L * 0.1], rp(2.6, 1.0, 0)],
          [-1, [-(Wd / 2 + 1), 0.3, L * 0.2], rp(-0.9, -1.4, -0.75)], [1, [Wd / 2 + 1, 0.3, L * 0.2], rp(0.9, -1.4, -0.75)],
        ];
        spec.forEach((s, i) => add('x_md' + i, BOX, i % 2 ? M.glow : M.acc, s[1], Z, [1.3, 1.3, 1.8], s[2], Z, rs(1.1, 1.1, 1.1), 0.3));
        break;
      }
    }
  }

  // anchor'lar
  const muzzleRobot = new THREE.Object3D(); muzzleRobot.position.set(...rp(1.8, -0.35, -2.5)); group.add(muzzleRobot);
  const muzzleVeh = new THREE.Object3D(); muzzleVeh.position.set(0, -Ht * 0.3, -L / 2 - nl); group.add(muzzleVeh);
  const engineAnchors = engines.map((e) => new THREE.Vector3(...e));

  // alev meshleri
  const flameMat = new THREE.MeshBasicMaterial({ color: def.glow, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  const flameMat2 = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const flames: THREE.Mesh[] = [];
  engineAnchors.forEach((a) => {
    const f = new THREE.Mesh(CONE, flameMat); f.rotation.x = Math.PI / 2; f.position.copy(a); f.visible = false;
    const core = new THREE.Mesh(CONE, flameMat2); core.scale.set(0.55, 0.7, 0.55); core.position.y = -0.1; f.add(core);
    group.add(f); flames.push(f);
  });

  const _q = new THREE.Quaternion();
  const find = (n: string) => parts.find((p) => p.name === n)!;
  const thighL = find('thigh-1'); const thighR = find('thigh1'); const shinL = find('shin-1'); const shinR = find('shin1');
  const armL = find('uarm-1'); const armR = find('uarm1');
  let curT = 0;

  const model: RobotModel = {
    group, halfH: 3.5 * hs, mats, flames, engineAnchors, muzzleRobot, muzzleVeh,
    footL: find('foot-1').mesh, footR: find('foot1').mesh,
    setForm(t: number) {
      curT = t;
      for (const p of parts) {
        const x = clamp((t - p.delay * 0.7) / 0.7, 0, 1);
        const e = x <= 0 ? 0 : x >= 1 ? 1 : easeBack(x);
        p.mesh.position.lerpVectors(p.v.p, p.r.p, e);
        p.mesh.quaternion.slerpQuaternions(p.v.q, p.r.q, clamp(e, 0, 1.0));
        p.mesh.scale.lerpVectors(p.v.s, p.r.s, e);
        p.mesh.scale.x = Math.max(0.001, p.mesh.scale.x); p.mesh.scale.y = Math.max(0.001, p.mesh.scale.y); p.mesh.scale.z = Math.max(0.001, p.mesh.scale.z);
      }
    },
    walk(phase: number, amount: number) {
      if (curT < 0.99) return;
      const s = Math.sin(phase) * 0.7 * amount;
      const sw = (p: Part, a: number) => { _q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), a); p.mesh.quaternion.premultiply(_q); };
      sw(thighL, s); sw(thighR, -s); sw(shinL, Math.max(0, -s) * 0.6); sw(shinR, Math.max(0, s) * 0.6);
      sw(armL, -s * 0.6); sw(armR, s * 0.25);
      group.position.y += Math.abs(Math.cos(phase)) * 0.18 * amount;
    },
    spin(dt: number) { for (const s of spinners) s.obj.rotation[s.axis] += s.speed * dt; },
    setFlame(power: number, show: boolean) {
      for (const f of flames) {
        f.visible = show && power > 0.02;
        if (f.visible) {
          const len = 1.5 + power * 4.5 + Math.random() * 0.6; const w = 0.9 + power * 0.4;
          f.scale.set(w, len, w); f.position.z = engineAnchors[flames.indexOf(f)].z + len * 0.45;
        }
      }
    },
    setCloak(a: number) {
      for (const m of mats) { m.transparent = a < 1; m.opacity = a; m.depthWrite = a >= 0.99; }
    },
    dispose() { mats.forEach((m) => m.dispose()); flameMat.dispose(); flameMat2.dispose(); },
  };
  if (ghost) model.setCloak(1);
  model.setForm(0);
  return model;
}

// ---------------------------------------------------------------------------
// DÜŞMAN MODELLERİ
// ---------------------------------------------------------------------------
export interface EnemyModel {
  group: THREE.Group;
  bodyMat: THREE.MeshStandardMaterial;
  glowMat: THREE.MeshStandardMaterial;
  legs: THREE.Object3D[];
  arms: THREE.Object3D[];
  head: THREE.Object3D | null;
  spinners: THREE.Object3D[];
  weak: THREE.Mesh;
  shieldPlate: THREE.Mesh | null;
  turretHead: THREE.Object3D | null;
  dispose(): void;
}

const ENEMY_DARK = new THREE.MeshStandardMaterial({ color: 0x1b1d22, metalness: 0.8, roughness: 0.45 });
const ENEMY_STEEL = new THREE.MeshStandardMaterial({ color: 0x4a4f58, metalness: 0.7, roughness: 0.45 });

export function buildEnemy(def: EnemyDef): EnemyModel {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: def.color, metalness: 0.6, roughness: 0.45, emissive: 0x000000 });
  const glowCol = def.id === 'repair' ? 0x40ff90 : def.id === 'elite' ? 0xffd040 : def.id === 'shield' ? 0x60b0ff : 0xff3a22;
  const glowMat = new THREE.MeshStandardMaterial({ color: glowCol, emissive: glowCol, emissiveIntensity: 2.6, metalness: 0, roughness: 0.4 });
  const legs: THREE.Object3D[] = []; const arms: THREE.Object3D[] = []; const spinners: THREE.Object3D[] = [];
  let head: THREE.Object3D | null = null; let shieldPlate: THREE.Mesh | null = null; let turretHead: THREE.Object3D | null = null;
  const box = (w: number, h: number, l: number, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = g, geo: THREE.BufferGeometry = BOX) => {
    const mesh = new THREE.Mesh(geo, m); mesh.scale.set(w, h, l); mesh.position.set(x, y, z); parent.add(mesh); return mesh;
  };
  const pivot = (x: number, y: number, z: number, parent: THREE.Object3D = g) => { const o = new THREE.Object3D(); o.position.set(x, y, z); parent.add(o); return o; };
  const H = def.height;
  const humanoid = (sc: number, wide: number) => {
    const hipY = H * 0.42;
    for (const sgn of [-1, 1]) {
      const lp = pivot(sgn * 0.7 * wide * sc, hipY, 0); box(0.8 * sc * wide, hipY, 0.9 * sc, bodyMat, 0, -hipY / 2, 0, lp); box(1.0 * sc * wide, 0.3, 1.5 * sc, ENEMY_DARK, 0, -hipY, -0.2, lp); legs.push(lp);
    }
    box(2.6 * sc * wide, H * 0.34, 1.7 * sc, bodyMat, 0, hipY + H * 0.17, 0);
    box(2.0 * sc * wide, H * 0.2, 1.3 * sc, ENEMY_STEEL, 0, hipY + H * 0.4, 0);
    box(1.0 * sc, 0.25 * sc, 0.12, glowMat, 0, hipY + H * 0.22, -0.9 * sc);
    head = pivot(0, hipY + H * 0.56, 0); box(1.1 * sc, 0.9 * sc, 1.1 * sc, ENEMY_DARK, 0, 0, 0, head); box(0.85 * sc, 0.16 * sc, 0.1, glowMat, 0, 0.05, -0.56 * sc, head);
    for (const sgn of [-1, 1]) {
      const ap = pivot(sgn * 1.65 * sc * wide, hipY + H * 0.38, 0); box(0.7 * sc, H * 0.3, 0.7 * sc, ENEMY_STEEL, 0, -H * 0.12, 0, ap); arms.push(ap);
      if (sgn > 0) { box(0.5 * sc, 0.5 * sc, 2.2 * sc, ENEMY_DARK, 0, -H * 0.26, -1.0 * sc, ap); box(0.3, 0.3, 0.3, glowMat, 0, -H * 0.26, -2.2 * sc, ap); }
    }
  };
  switch (def.id) {
    case 'rusher':
      box(2.0, 1.5, 3.0, bodyMat, 0, 2.0, 0); box(1.1, 1.0, 1.2, ENEMY_DARK, 0, 2.4, -1.8); box(0.8, 0.15, 0.1, glowMat, 0, 2.5, -2.4);
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const lp = pivot(x, 1.6, z); box(0.5, 1.6, 0.5, ENEMY_STEEL, 0, -0.8, 0, lp); legs.push(lp); }
      for (const sgn of [-1, 1]) { const ap = pivot(sgn * 1.2, 2.2, -1.6); box(0.25, 0.25, 2.0, glowMat, 0, 0, -0.9, ap); arms.push(ap); }
      break;
    case 'kamikaze': {
      box(2.6, 2.6, 2.6, bodyMat, 0, 2.0, 0, g, SPH); box(1.4, 1.4, 1.4, glowMat, 0, 2.0, 0, g, SPH);
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; const s = box(0.4, 0.9, 0.4, ENEMY_DARK, Math.cos(a) * 1.3, 2.0, Math.sin(a) * 1.3, g, CONE); s.rotation.z = -Math.cos(a) * 1.3; s.rotation.x = Math.sin(a) * 1.3; }
      for (const [x, z] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) { const lp = pivot(x, 1.0, z); box(0.3, 1.0, 0.3, ENEMY_STEEL, 0, -0.5, 0, lp); legs.push(lp); }
      break; }
    case 'trooper': humanoid(1, 1); break;
    case 'suppressor': humanoid(1.15, 1.3); box(1.6, 2.2, 1.2, ENEMY_STEEL, 0, H * 0.75, 1.0); break;
    case 'shield':
      humanoid(1, 1);
      shieldPlate = box(5, 5.6, 0.45, new THREE.MeshStandardMaterial({ color: 0x4aa0ff, emissive: 0x2060c0, emissiveIntensity: 1.2, transparent: true, opacity: 0.55, metalness: 0.3, roughness: 0.2 }), 0, 3.2, -2.3);
      break;
    case 'elite':
      humanoid(1.2, 1.15); box(3.4, 0.5, 1.8, glowMat, 0, H * 0.8, 0.6);
      for (const sgn of [-1, 1]) { box(1.4, 1.1, 1.8, bodyMat, sgn * 2.6, H * 0.8, 0); box(0.12, 3.2, 0.12, glowMat, sgn * 0.7, H * 1.0, 0.8); }
      break;
    case 'repair':
      humanoid(0.85, 0.8);
      { const halo = box(3.6, 0.2, 3.6, glowMat, 0, H * 1.0, 0, g, CYL); spinners.push(halo); box(0.8, 2.4, 0.9, glowMat, 0, H * 0.6, 0.9); box(2.4, 0.8, 0.9, glowMat, 0, H * 0.6, 0.91); }
      break;
    case 'drone': {
      box(2.6, 0.9, 2.6, bodyMat, 0, 1.6, 0, g, SPH); box(0.9, 0.9, 0.2, glowMat, 0, 1.6, -1.2, g, SPH);
      for (const [x, z] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) { box(0.2, 0.2, 2.0, ENEMY_DARK, x * 0.5, 1.6, z * 0.5); const r = box(2.0, 0.08, 0.35, ENEMY_STEEL, x, 1.9, z); spinners.push(r); }
      break; }
    case 'turret':
      box(4.4, 1.4, 4.4, ENEMY_DARK, 0, 0.7, 0, g, CYL);
      turretHead = pivot(0, 2.4, 0); box(2.6, 2.0, 3.0, bodyMat, 0, 0, 0, turretHead); box(0.5, 0.5, 4.0, ENEMY_DARK, -0.7, 0.2, -3, turretHead); box(0.5, 0.5, 4.0, ENEMY_DARK, 0.7, 0.2, -3, turretHead); box(1.2, 0.3, 0.1, glowMat, 0, 0.4, -1.55, turretHead);
      break;
    case 'fighter':
      box(2.2, 1.4, 8, bodyMat, 0, 0, 0); box(0.9, 0.9, 3, ENEMY_DARK, 0, 0, -5, g, CONE).rotation.x = -Math.PI / 2;
      for (const sgn of [-1, 1]) { const w = box(5.5, 0.25, 3.2, ENEMY_STEEL, sgn * 3.4, 0, 1.2); w.rotation.y = -sgn * 0.5; box(0.2, 1.6, 1.8, bodyMat, sgn * 0.9, 1.0, 3.2); box(0.8, 0.8, 1.6, glowMat, sgn * 0.7, 0, 4.4); }
      box(1.0, 0.5, 1.4, glowMat, 0, 0.8, -1.2);
      break;
    case 'bomber':
      box(4.5, 3, 16, bodyMat, 0, 0, 0); box(3, 2.4, 5, ENEMY_DARK, 0, 0, -9.5, g, CONE).rotation.x = -Math.PI / 2;
      for (const sgn of [-1, 1]) { box(11, 0.5, 5, ENEMY_STEEL, sgn * 7.5, 0, 1.5); box(1.8, 1.8, 4.5, ENEMY_DARK, sgn * 5.5, -1, 1.5); box(1.2, 1.2, 1.0, glowMat, sgn * 5.5, -1, 4.0); box(0.3, 3.2, 2.5, bodyMat, sgn * 1.4, 2.2, 7); }
      box(1.8, 0.8, 2.4, glowMat, 0, 1.7, -2);
      break;
    case 'boss': {
      const hip = 9;
      for (const sgn of [-1, 1]) { const lp = pivot(sgn * 4.2, hip, 0); box(3.4, hip, 3.6, bodyMat, 0, -hip / 2, 0, lp); box(4.4, 1.2, 6.5, ENEMY_DARK, 0, -hip, -1, lp); legs.push(lp); }
      box(11, 8, 7, bodyMat, 0, hip + 4, 0); box(8.6, 3.5, 5.4, ENEMY_STEEL, 0, hip + 9, 0);
      box(4.2, 1.0, 0.4, glowMat, 0, hip + 4, -3.6);
      head = pivot(0, hip + 12, -0.5); box(3.6, 3, 3.6, ENEMY_DARK, 0, 0, 0, head); box(2.8, 0.55, 0.3, glowMat, 0, 0.2, -1.85, head); box(0.5, 2.2, 0.5, glowMat, 1.2, 2.4, 0, head, CONE);
      for (const sgn of [-1, 1]) {
        const ap = pivot(sgn * 8, hip + 9, 0); box(3.6, 9.5, 3.8, bodyMat, 0, -4.5, 0, ap); box(5, 4.5, 5, ENEMY_DARK, 0, -10, 0, ap); arms.push(ap);
        box(4, 2.5, 4.5, ENEMY_STEEL, sgn * 7.4, hip + 11.5, 0); const pods = box(2.4, 2.4, 2.4, glowMat, sgn * 7.4, hip + 13, -0.5, g, CYL); pods.rotation.x = Math.PI / 2;
      }
      box(5, 5, 1.2, ENEMY_DARK, 0, hip + 6, 4.2);
      break; }
    case 'generator':
      box(10, 2, 10, ENEMY_DARK, 0, 1, 0, g, CYL); box(6, 8, 6, bodyMat, 0, 6, 0, g, CYL); box(4, 4, 4, glowMat, 0, 8.5, 0, g, SPH);
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; box(0.6, 7, 0.6, ENEMY_STEEL, Math.cos(a) * 4.2, 4.5, Math.sin(a) * 4.2); }
      break;
    default: // dummy
      box(3.2, 5, 2, bodyMat, 0, 3.5, 0); box(1.6, 1.6, 1.6, bodyMat, 0, 6.6, 0, g, SPH); box(0.6, 1.0, 0.6, ENEMY_STEEL, 0, 0.5, 0, g, CYL);
  }
  // zayıf nokta
  const weak = new THREE.Mesh(SPH, new THREE.MeshBasicMaterial({ color: 0xffe060, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
  weak.visible = false; g.add(weak);
  return {
    group: g, bodyMat, glowMat, legs, arms, head, spinners, weak, shieldPlate, turretHead,
    dispose() { bodyMat.dispose(); glowMat.dispose(); (weak.material as THREE.Material).dispose(); },
  };
}

// ---------------------------------------------------------------------------
// Birinci şahıs sahnesi: kokpit çerçevesi ve silah görünümü
// ---------------------------------------------------------------------------
export function buildCockpit(def: RobotDef): THREE.Group {
  const g = new THREE.Group();
  const dark = new THREE.MeshStandardMaterial({ color: 0x0d0f14, metalness: 0.85, roughness: 0.4 });
  const trim = new THREE.MeshStandardMaterial({ color: def.color, metalness: 0.6, roughness: 0.4, emissive: def.color, emissiveIntensity: 0.1 });
  const glow = new THREE.MeshBasicMaterial({ color: def.glow });
  const b = (w: number, h: number, l: number, x: number, y: number, z: number, m: THREE.Material, rz = 0, rx = 0) => {
    const mesh = new THREE.Mesh(BOX, m); mesh.scale.set(w, h, l); mesh.position.set(x, y, z); mesh.rotation.z = rz; mesh.rotation.x = rx; g.add(mesh); return mesh;
  };
  b(2.8, 0.22, 0.8, 0, -0.78, -1.0, dark, 0, -0.35);          // gösterge paneli
  b(2.0, 0.02, 0.3, 0, -0.66, -1.2, glow, 0, -0.35);
  b(0.14, 0.1, 0.2, -0.7, -0.62, -1.2, trim, 0, -0.35); b(0.14, 0.1, 0.2, 0.7, -0.62, -1.2, trim, 0, -0.35);
  b(0.05, 2.4, 0.05, -1.75, 0.1, -1.1, dark, -0.25); b(0.05, 2.4, 0.05, 1.75, 0.1, -1.1, dark, 0.25);   // yan direkler
  b(3.6, 0.06, 0.06, 0, 0.9, -1.15, dark);                    // üst kiriş
    b(0.4, 0.03, 0.03, -1.5, 0.6, -1.1, glow, 0.4); b(0.4, 0.03, 0.03, 1.5, 0.6, -1.1, glow, -0.4);
  return g;
}

export function buildViewmodel(def: RobotDef): THREE.Group {
  const g = new THREE.Group();
  const w = def.weapon;
  const dark = new THREE.MeshStandardMaterial({ color: 0x15171c, metalness: 0.85, roughness: 0.35 });
  const main = new THREE.MeshStandardMaterial({ color: def.color, metalness: 0.6, roughness: 0.35 });
  const acc = new THREE.MeshStandardMaterial({ color: def.accent, metalness: 0.5, roughness: 0.4 });
  const glow = new THREE.MeshBasicMaterial({ color: w.color });
  const b = (sx: number, sy: number, sz: number, x: number, y: number, z: number, m: THREE.Material, geo: THREE.BufferGeometry = BOX) => {
    const mesh = new THREE.Mesh(geo, m); mesh.scale.set(sx, sy, sz); mesh.position.set(x, y, z); g.add(mesh); return mesh;
  };
  const long = w.kind === 'charge' || w.kind === 'hitscan' ? 1.7 : 1.0;
  b(0.18, 0.2, 0.9 * long, 0, 0, -0.1, main);
  b(0.14, 0.16, 0.4, 0, 0.12, 0.2, dark);
  b(0.1, 0.3, 0.14, 0, -0.2, 0.12, dark);
  b(0.2, 0.05, 0.5, 0, 0.12, -0.2, acc);
  if (w.kind === 'drill') { const c = b(0.34, 0.9, 0.34, 0, 0, -0.9, acc, CONE); c.rotation.x = -Math.PI / 2; }
  else if (w.kind === 'cone') { const c = b(0.34, 0.5, 0.34, 0, 0, -0.65, dark, CONE); c.rotation.x = Math.PI / 2; b(0.2, 0.2, 0.06, 0, 0, -0.78, glow); }
  else {
    const n = Math.max(1, Math.min(3, w.barrels));
    for (let i = 0; i < n; i++) {
      const ox = n === 1 ? 0 : (i - (n - 1) / 2) * 0.12;
      const c = b(0.07, 0.8 * long, 0.07, ox, 0.0, -0.75 * long, dark, CYL); c.rotation.x = Math.PI / 2;
      b(0.08, 0.08, 0.05, ox, 0, -1.15 * long, glow);
    }
  }
  b(0.04, 0.04, 0.5, -0.12, 0, -0.1, glow);
  return g;
}
