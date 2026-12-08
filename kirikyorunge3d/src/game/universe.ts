import * as THREE from 'three';
import { ISLANDS, ISLAND_BY_ID, NERIS_POS } from '../data/world';
import { atmosphereAt, Bubble } from './flight';
import { addDetail, buildIsland, buildPlanet, buildRoute, buildSky, Colliders, RouteWorld, SkyUniforms, WorldIsland } from './worldgen';

export const SUN_DIR = new THREE.Vector3(0.5, 0.35, -0.8).normalize();

/** Tüm dünya: aktif ada(lar), uzak adalar, gezegen, rota ve gökyüzü */
export class Universe {
  root = new THREE.Group();
  col = new Colliders();
  islands: WorldIsland[] = [];
  decor: WorldIsland[] = [];
  main!: WorldIsland;
  route: RouteWorld | null = null;
  skyU: SkyUniforms;
  sky: THREE.Mesh;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  bubbles: Bubble[] = [];
  atm = 1;
  envIsland: WorldIsland;
  storm = 0;
  tmpColA = new THREE.Color(); tmpColB = new THREE.Color();
  planet: THREE.Group | null = null;

  constructor(mainId: string, story: boolean) {
    const mainDef = ISLAND_BY_ID[mainId];
    const o = new THREE.Vector3(...mainDef.mapPos).multiplyScalar(-1);
    const sky = buildSky(); this.sky = sky.mesh; this.skyU = sky.u; this.root.add(this.sky);
    this.sun = new THREE.DirectionalLight(0xffe0b0, 2.4); this.sun.position.copy(SUN_DIR).multiplyScalar(1000); this.root.add(this.sun);
    this.hemi = new THREE.HemisphereLight(0x88aaff, 0x443322, 0.9); this.root.add(this.hemi);

    // aktif adalar
    const active: string[] = [mainId];
    if (story && mainId === 'capa9') active.push('neris');
    for (const id of active) {
      const def = ISLAND_BY_ID[id];
      const c = id === 'neris' && story ? new THREE.Vector3(...NERIS_POS) : new THREE.Vector3(...def.mapPos).add(o);
      const w = buildIsland(def, c, true); addDetail(w, this.col, story);
      this.root.add(w.group); this.islands.push(w);
    }
    this.main = this.islands[0]; this.envIsland = this.main;
    // uzak adalar ve gezegen
    for (const def of ISLANDS) {
      if (active.includes(def.id)) continue;
      const c = new THREE.Vector3(...def.mapPos).add(o);
      if (def.kind === 'planet') { this.planet = buildPlanet(def, c); this.root.add(this.planet); continue; }
      const w = buildIsland(def, c, false); this.root.add(w.group); this.decor.push(w);
    }
    this.bubbles = this.islands.map((i) => i.bubble);
    if (story && mainId === 'capa9') { this.route = buildRoute(); this.root.add(this.route.group); }
  }

  groundAt = (x: number, z: number): number => {
    let h = -1e9;
    for (const i of this.islands) { const v = i.height(x, z); if (v > h) h = v; }
    return h;
  };
  walkAt = (x: number, z: number): number => {
    let h = -1e9;
    for (const i of this.islands) { const v = i.walkHeight(x, z); if (v > h) h = v; }
    return h;
  };
  atmAt(p: THREE.Vector3) { return atmosphereAt(p, this.bubbles); }

  islandAt(p: THREE.Vector3): WorldIsland | null {
    let best: WorldIsland | null = null; let bv = 0;
    for (const i of this.islands) {
      const b = i.bubble; const hd = Math.hypot(p.x - b.x, p.z - b.z) / (b.r * 1.15); const vy = (p.y - b.y) / b.h;
      const e = Math.sqrt(hd * hd + (vy > 0 ? vy * vy : (vy / 0.35) * (vy / 0.35)));
      const a = 1 - e; if (a > bv) { bv = a; best = i; }
    }
    return best;
  }

  update(dt: number, t: number, camPos: THREE.Vector3, playerPos: THREE.Vector3) {
    this.atm = this.atmAt(playerPos);
    const near = this.islandAt(playerPos); if (near) this.envIsland = near;
    const d = this.envIsland.def; const a = this.atm;
    const u = this.skyU;
    // fırtına
    let storm = 0;
    for (const i of this.islands) if (i.stormCenter) {
      const dx = playerPos.x - i.stormCenter.x; const dz = playerPos.z - i.stormCenter.z;
      const hd = Math.hypot(dx, dz) / (i.def.radius * 0.95);
      const vy = playerPos.y - i.stormCenter.y;
      storm = Math.max(storm, (1 - Math.min(1, hd)) * (1 - Math.min(1, Math.abs(vy) / 380)));
    }
    this.storm += (storm - this.storm) * Math.min(1, dt * 2);
    u.uAtm.value = a; u.uTop.value.setHex(d.skyTop); u.uHor.value.setHex(d.skyHorizon); u.uSunCol.value.setHex(d.sun);
    u.uTime.value = t; u.uAurora.value = d.id === 'sarn' ? a : 0;
    const flash = this.islands.reduce((m, i) => Math.max(m, i.flash.v), 0);
    u.uFlash.value = flash * 0.5 * this.storm; u.uDark.value = this.storm;
    this.sky.position.copy(camPos);
    // sis
    const fog = this.root.parent ? (this.root.parent as THREE.Scene).fog as THREE.FogExp2 | null : null;
    if (fog) {
      this.tmpColA.setHex(0x02040a); this.tmpColB.setHex(d.fog);
      fog.color.copy(this.tmpColA).lerp(this.tmpColB, a).lerp(this.tmpColA.setHex(0x20282e), this.storm * 0.6);
      fog.density = (d.fogDensity * a) * (1 + this.storm * 3.5) + (1 - a) * 0.000004;
    }
    this.sun.color.setHex(d.sun); this.sun.intensity = 1.8 + (1 - a) * 1.0 - this.storm * 0.9;
    this.hemi.color.setHex(d.skyTop).lerp(this.tmpColA.setHex(0x334466), 1 - a); this.hemi.groundColor.setHex(d.ground[0]).multiplyScalar(0.55);
    this.hemi.intensity = 0.5 + a * 0.55;
    for (const i of this.islands) i.update(t, dt);
    if (this.route) this.route.update(t);
  }

  dispose() { this.islands.forEach((i) => i.dispose()); this.decor.forEach((i) => i.dispose()); }
}
