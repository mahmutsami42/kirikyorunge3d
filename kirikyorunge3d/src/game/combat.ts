import * as THREE from 'three';
import { ENEMIES } from '../data/world';
import type { EnemyDef, RobotDef, SpawnGroup } from '../data/types';
import type { Game } from './engine';
import { buildEnemy, buildRobot, EnemyModel, RobotModel } from './models';
import { audio, spatial, SfxName } from './audio';
import { settings, say } from './store';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const rand = (a: number, b: number) => a + Math.random() * (b - a);

export interface Enemy {
  id: number; def: EnemyDef; model: EnemyModel; pos: THREE.Vector3; vel: THREE.Vector3; yaw: number;
  hp: number; maxHp: number; shieldHp: number; alive: boolean; tag: string;
  state: string; st: number; atk: number; tele: number;
  stun: number; slow: number; marked: number; revealed: number; hacked: number; pullTo: THREE.Vector3 | null; pullT: number; lift: number;
  flash: number; spawnT: number; strafe: number; hasWeak: boolean; weakLocal: THREE.Vector3; weakR: number;
  phase: number; aux: number; burst: number; hasToken: boolean; dir: THREE.Vector3; half: number; anchor: THREE.Vector3;
  aimPoint: THREE.Vector3; dummyHome: THREE.Vector3 | null; summoned: number; lockWarn: boolean; hitFlag: number; lungeDir: THREE.Vector3; bank: number;
}

export type ProjKind = 'bolt' | 'missile' | 'orb' | 'mine';
export interface Proj {
  kind: ProjKind; owner: 'p' | 'e'; mesh: THREE.Object3D; pos: THREE.Vector3; vel: THREE.Vector3; life: number; dmg: number; splash: number;
  effect: string; homing: number; target: Enemy | null; grav: number; color: number; rad: number; stuck: boolean; arm: number; hp: number; active: boolean; speed: number; sound: boolean; chain: number;
}

interface Zone { kind: 'shield' | 'team' | 'well' | 'heal'; pos: THREE.Vector3; yaw: number; t: number; dur: number; r: number; hp: number; mesh: THREE.Object3D; }
interface Ally { def: RobotDef; model: RobotModel; pos: THREE.Vector3; vel: THREE.Vector3; yaw: number; hp: number; maxHp: number; down: number; fireCd: number; abCd: number; target: Enemy | null; slot: number; form: number; quat: THREE.Quaternion; }
interface Debris { mesh: THREE.Mesh; vel: THREE.Vector3; ang: THREE.Vector3; life: number }
interface Pickup { mesh: THREE.Mesh; pos: THREE.Vector3; kind: 'hp' | 'scrap'; life: number; amount: number }
interface Pending { t: number; type: string; pos: THREE.Vector3; tag: string }

const boltGeo = new THREE.BoxGeometry(1, 1, 1);
const sphGeo = new THREE.SphereGeometry(1, 10, 8);
const coneGeo = new THREE.ConeGeometry(0.5, 1, 8);
const matCache = new Map<number, THREE.MeshBasicMaterial>();
const basicMat = (c: number) => { let m = matCache.get(c); if (!m) { m = new THREE.MeshBasicMaterial({ color: c, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }); matCache.set(c, m); } return m; };

export class Combat {
  g: Game;
  enemies: Enemy[] = [];
  projs: Proj[] = [];
  zones: Zone[] = [];
  allies: Ally[] = [];
  debris: Debris[] = [];
  pickups: Pickup[] = [];
  pending: Pending[] = [];
  pool = new Map<string, EnemyModel[]>();
  projPool: Proj[] = [];
  nextId = 1;
  tokensUsed = 0;
  boss: Enemy | null = null;
  soft: Enemy | null = null;
  lead = V();
  command: 'follow' | 'defend' | 'focus' = 'follow';
  defendPos = V();
  focus: Enemy | null = null;
  drones: THREE.Mesh[] = [];
  telegraphRings: { mesh: THREE.Mesh; t: number; dur: number }[] = [];
  groundRingGeo = new THREE.RingGeometry(0.92, 1, 64);
  killsRun = 0;
  onKill: ((e: Enemy) => void) | null = null;
  warnLock = 0; warnMissile = 0;
  tmp = V(); tmp2 = V(); tmp3 = V();
  scrapAcc = 0; scrapT = 0;
  hitStop = 0;

  constructor(g: Game) {
    this.g = g;
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(this.groundRingGeo, new THREE.MeshBasicMaterial({ color: 0xff3a2a, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.visible = false; g.scene.add(m); this.telegraphRings.push({ mesh: m, t: 1, dur: 1 });
    }
    for (let i = 0; i < 3; i++) {
      const d = new THREE.Mesh(sphGeo, basicMat(0x66ffcc)); d.scale.setScalar(0.9); d.visible = false; g.scene.add(d); this.drones.push(d);
    }
  }

  get diffDmg() { const d = settings.difficulty; return (d === 'kolay' ? 0.65 : d === 'zor' ? 1.35 : 1) * this.g.practice.dmgMul; }
  get diffHp() { const d = settings.difficulty; return (d === 'kolay' ? 0.85 : d === 'zor' ? 1.25 : 1) * this.g.practice.hpMul; }
  get tokenCap() { const d = settings.difficulty; return (d === 'kolay' ? 2 : d === 'zor' ? 4 : 3) + Math.floor(this.enemies.length / 10); }

  // ---------------------------------------------------------------- spawn
  private acquireModel(def: EnemyDef): EnemyModel {
    const arr = this.pool.get(def.id);
    if (arr && arr.length) { const m = arr.pop()!; m.group.visible = true; return m; }
    const m = buildEnemy(def); this.g.scene.add(m.group); return m;
  }

  spawn(type: string, pos: THREE.Vector3, tag = 'wild', opts: { dummy?: boolean; instant?: boolean } = {}): Enemy {
    const def = ENEMIES[type];
    const model = this.acquireModel(def);
    const half = def.flying ? 0 : def.height * 0.5;
    const e: Enemy = {
      id: this.nextId++, def, model, pos: pos.clone(), vel: V(), yaw: Math.random() * 6, hp: def.hp * this.diffHp, maxHp: def.hp * this.diffHp,
      shieldHp: def.id === 'shield' ? 220 : 0, alive: true, tag, state: 'move', st: rand(0.2, 1.2), atk: rand(0.8, 2.4), tele: 0, stun: 0, slow: 0, marked: 0, revealed: 0, hacked: 0,
      pullTo: null, pullT: 0, lift: 0, flash: 0, spawnT: opts.instant ? 1 : 0, strafe: Math.random() > 0.5 ? 1 : -1, hasWeak: ['boss', 'elite', 'shield', 'suppressor', 'turret', 'bomber', 'generator'].includes(def.id),
      weakLocal: V(0, def.height * 0.15, def.radius * 0.9), weakR: Math.max(2.2, def.radius * 0.7), phase: 1, aux: 0, burst: 0, hasToken: false, dir: V(0, 0, -1), half, anchor: pos.clone(),
      aimPoint: V(), dummyHome: opts.dummy ? pos.clone() : null, summoned: 0, lockWarn: false, hitFlag: 0, lungeDir: V(), bank: 0,
    };
    if (def.id === 'boss') { e.weakLocal.set(0, 16, 5.5); e.weakR = 5.2; this.boss = e; e.aux = 3; }
    if (def.id === 'generator') { e.weakR = 8; }
    if (def.flying) { e.dir.set(Math.random() - 0.5, 0, Math.random() - 0.5).normalize(); }
    e.model.weak.visible = e.hasWeak; e.model.weak.scale.setScalar(e.weakR * 0.5);
    e.model.group.scale.setScalar(opts.instant ? 1 : 0.01);
    this.enemies.push(e);
    this.g.fx.ring(pos.clone().setY(pos.y - half + 0.5), 0xff5a30, def.radius * 5, 0.5);
    this.g.fx.spark(pos, 8, 0xff8a40, 18, 0.5);
    return e;
  }

  spawnGroup(groups: SpawnGroup[], center: THREE.Vector3, tag: string) {
    const g = this.g;
    for (const grp of groups) {
      const c = grp.at ? V(grp.at[0], grp.at[1], grp.at[2]) : center.clone();
      const def = ENEMIES[grp.type];
      for (let i = 0; i < grp.count; i++) {
        const a = Math.random() * Math.PI * 2; const d = def.flying ? rand(60, 220) : rand(grp.spread ?? 60, (grp.spread ?? 60) + 80);
        const p = V(c.x + Math.cos(a) * d, 0, c.z + Math.sin(a) * d);
        if (def.flying) p.y = c.y + rand(-30, 70);
        else { const gy = g.uni.walkAt(p.x, p.z); p.y = (gy < -1e8 ? c.y : gy) + def.height * 0.5; }
        this.pending.push({ t: (grp.delay ?? 0) + i * 0.25 + Math.random() * 0.4, type: grp.type, pos: p, tag });
      }
    }
  }

  aliveTag(tag: string) { return this.enemies.filter((e) => e.alive && e.tag === tag).length + this.pending.filter((p) => p.tag === tag).length; }

  clearAll() {
    for (const e of this.enemies) this.releaseModel(e);
    this.enemies = []; this.pending = []; this.boss = null; this.tokensUsed = 0;
    this.projs.forEach((p) => this.recycleProj(p)); this.projs = [];
    this.zones.forEach((z) => this.g.scene.remove(z.mesh)); this.zones = [];
    this.pickups.forEach((p) => this.g.scene.remove(p.mesh)); this.pickups = [];
    this.focus = null; this.soft = null; this.g.p.lock = null;
  }

  private releaseModel(e: Enemy) {
    e.model.group.visible = false;
    const arr = this.pool.get(e.def.id) ?? []; arr.push(e.model); this.pool.set(e.def.id, arr);
  }

  // ---------------------------------------------------------------- projeler
  spawnProj(o: Partial<Proj> & { kind: ProjKind; owner: 'p' | 'e'; pos: THREE.Vector3; vel: THREE.Vector3; dmg: number; color: number }): Proj {
    let p = this.projPool.pop();
    const size = o.kind === 'bolt' ? (o.owner === 'e' ? 0.9 : 0.5) : o.kind === 'missile' ? 1.2 : o.kind === 'mine' ? 1.2 : (o.rad ?? 1.6);
    if (!p) {
      const mesh = new THREE.Group(); this.g.scene.add(mesh);
      p = { kind: o.kind, owner: o.owner, mesh, pos: V(), vel: V(), life: 3, dmg: 1, splash: 0, effect: 'none', homing: 0, target: null, grav: 0, color: o.color, rad: 1, stuck: false, arm: 0, hp: 0, active: true, speed: 0, sound: false, chain: 0 };
    }
    const grp = p.mesh as THREE.Group;
    while (grp.children.length) grp.remove(grp.children[0]);
    const mat = basicMat(o.color);
    if (o.kind === 'bolt') { const m = new THREE.Mesh(boltGeo, mat); m.scale.set(size, size, o.owner === 'e' ? 5 : 4.5); grp.add(m); const m2 = new THREE.Mesh(boltGeo, basicMat(0xffffff)); m2.scale.set(size * 0.4, size * 0.4, (o.owner === 'e' ? 5 : 4.5) * 0.8); grp.add(m2); }
    else if (o.kind === 'missile') { const m = new THREE.Mesh(coneGeo, mat); m.scale.set(size, 3.4, size); m.rotation.x = -Math.PI / 2; grp.add(m); const c = new THREE.Mesh(boltGeo, basicMat(0xffffff)); c.scale.set(0.5, 0.5, 2.4); grp.add(c); }
    else if (o.kind === 'orb') { const m = new THREE.Mesh(sphGeo, mat); m.scale.setScalar(size); grp.add(m); const c = new THREE.Mesh(sphGeo, basicMat(0xffffff)); c.scale.setScalar(size * 0.5); grp.add(c); }
    else { const m = new THREE.Mesh(sphGeo, new THREE.MeshBasicMaterial({ color: o.color })); m.scale.setScalar(size); grp.add(m); }
    grp.visible = true;
    p.kind = o.kind; p.owner = o.owner; p.pos.copy(o.pos); p.vel.copy(o.vel); p.life = o.life ?? 3; p.dmg = o.dmg; p.splash = o.splash ?? 0; p.effect = o.effect ?? 'none';
    p.homing = o.homing ?? 0; p.target = o.target ?? null; p.grav = o.grav ?? 0; p.color = o.color; p.rad = o.rad ?? (o.kind === 'bolt' ? 1.2 : 1.8);
    p.stuck = false; p.arm = o.arm ?? 0; p.hp = o.hp ?? 0; p.active = true; p.speed = o.vel.length(); p.chain = o.chain ?? 0;
    grp.position.copy(p.pos);
    this.projs.push(p);
    return p;
  }
  private recycleProj(p: Proj) { p.active = false; p.mesh.visible = false; this.projPool.push(p); }

  enemyShot(e: Enemy, from: THREE.Vector3, target: THREE.Vector3, speed: number, dmg: number, color = 0xff5a2a, spread = 0.02, lead = 0.5) {
    const g = this.g; const dir = this.tmp.copy(target);
    const tv = g.p.form === 'vehicle' ? g.p.fs.vel : g.p.rv;
    const dist = from.distanceTo(target);
    dir.addScaledVector(tv, (dist / speed) * lead);
    dir.sub(from).normalize();
    dir.x += (Math.random() - 0.5) * spread * 2; dir.y += (Math.random() - 0.5) * spread * 2; dir.z += (Math.random() - 0.5) * spread * 2; dir.normalize();
    this.spawnProj({ kind: 'bolt', owner: 'e', pos: from.clone(), vel: dir.clone().multiplyScalar(speed), dmg: dmg * this.diffDmg, color, life: Math.max(1.5, 900 / speed) });
    this.sfx('enemyShot', from, 300);
    void e;
  }

  sfx(name: SfxName, pos: THREE.Vector3, maxDist = 400, gain = 1) {
    const cam = this.g.cam; const f = this.tmp3.set(0, 0, -1).applyQuaternion(cam.quaternion);
    const r = this.tmp2.set(f.z, 0, -f.x).normalize();
    const s = spatial(pos.x - cam.position.x, pos.y - cam.position.y, pos.z - cam.position.z, r.x, r.z, maxDist);
    audio.play(name, s.vol * gain, s.pan);
  }

  // ---------------------------------------------------------------- hasar
  /** Düşmana hasar uygular. Kalkan/zayıf nokta çarpanlarını hesaplar. */
  damageEnemy(e: Enemy, dmg: number, o: { from?: THREE.Vector3; point?: THREE.Vector3; effect?: string; ignoreShield?: boolean; noMark?: boolean; force?: number } = {}) {
    if (!e.alive || e.spawnT < 0.6) return false;
    const g = this.g;
    let d = dmg;
    let crit = false;
    if (e.hasWeak && o.point) {
      const wp = this.weakWorld(e, this.tmp2);
      if (wp.distanceTo(o.point) < e.weakR + 1.2) { d *= e.def.id === 'boss' ? (e.state === 'stumble' ? 3 : 2) : 1.8; crit = true; }
    }
    if (e.def.id === 'boss' && !crit) d *= 0.75;
    if (e.marked > 0) d *= 2;
    if (e.def.id === 'boss' && e.phase === 2 && e.summoned > 0 && this.enemies.some((x) => x.alive && x.tag === 'bossAdd')) d *= 0.35;
    // kalkan
    if (e.shieldHp > 0 && !o.ignoreShield) {
      const from = o.from ?? o.point;
      if (from) {
        const fwd = this.tmp3.set(-Math.sin(e.yaw), 0, -Math.cos(e.yaw));
        const to = this.tmp2.subVectors(from, e.pos).setY(0).normalize();
        if (fwd.dot(to) > 0.25) {
          e.shieldHp -= d; e.flash = 0.12;
          g.fx.spark(o.point ?? e.pos, 4, 0x70b0ff, 14, 0.25);
          if (e.shieldHp <= 0) { e.shieldHp = 0; if (e.model.shieldPlate) e.model.shieldPlate.visible = false; g.fx.explosion(e.model.group.localToWorld(V(0, 3, -2)), 0.6, 0x60a0ff); this.sfx('explode', e.pos); }
          g.hud.hitMarker(false, false, true);
          return false;
        }
      }
    }
    e.hp -= d; e.flash = 0.1; e.hitFlag = 1;
    if (o.effect === 'stun') { e.stun = Math.max(e.stun, 1.4); }
    if (o.effect === 'slow') e.slow = Math.max(e.slow, 2);
    if (o.effect === 'push' && o.from && !e.def.flying && e.def.id !== 'boss') { const p = this.tmp2.subVectors(e.pos, o.from).setY(0).normalize(); e.vel.addScaledVector(p, (o.force ?? 14)); }
    if (o.effect === 'pull' && o.from && e.def.id !== 'boss' && e.def.speed > 0) { e.pullTo = o.from.clone(); e.pullT = 0.35; }
    if (o.effect === 'gravity' && o.point) { e.slow = Math.max(e.slow, 2.5); e.pullTo = o.point.clone(); e.pullT = 0.6; }
    if (o.effect === 'heal') g.healPlayerNear(2.5);
    g.fx.spark(o.point ?? e.pos, crit ? 8 : 4, crit ? 0xffe060 : 0xffa050, crit ? 26 : 16, 0.3);
    audio.play(crit ? 'crit' : 'hit', 0.7);
    g.hud.hitMarker(false, crit, false);
    if (e.hp <= 0) this.killEnemy(e);
    return true;
  }

  weakWorld(e: Enemy, out: THREE.Vector3) {
    const s = Math.sin(e.yaw); const c = Math.cos(e.yaw); const l = e.weakLocal;
    out.set(e.pos.x + l.x * c + l.z * s, e.pos.y - e.half + l.y, e.pos.z - l.x * s + l.z * c);
    if (e.def.flying) out.set(e.pos.x, e.pos.y + 1, e.pos.z);
    return out;
  }

  killEnemy(e: Enemy) {
    if (!e.alive) return;
    const g = this.g;
    e.alive = false;
    if (e.hasToken) { this.tokensUsed = Math.max(0, this.tokensUsed - 1); e.hasToken = false; }
    const sc = Math.max(0.7, e.def.radius / 2.6);
    const big = e.def.id === 'boss' || e.def.id === 'generator';
    g.fx.explosion(e.pos.clone(), big ? 4.5 : sc * 1.1, e.def.id === 'repair' ? 0x60ff90 : 0xff8a30);
    this.sfx(big ? 'bigExplode' : 'explode', e.pos, 700);
    const n = big ? 12 : e.def.flying ? 3 : 4;
    for (let i = 0; i < n; i++) this.spawnDebris(e, big ? 2.5 : 1);
    if (e.def.id === 'kamikaze' && e.state !== 'dead') this.aoe(e.pos, 9, 22, 'e');
    g.hud.hitMarker(true, false, false);
    if (e.def.id !== 'dummy') {
      g.stats.kills++; g.progressKills();
      this.scrapAcc += e.def.scrap; this.scrapT = 1.2;
      g.addScrap(Math.round(e.def.scrap * (0.8 + Math.random() * 0.4)));
      if (Math.random() < (e.def.id === 'elite' ? 1 : 0.12)) this.spawnPickup(e.pos, 'hp', 0.2);
    }
    if (e.def.id === 'dummy' && e.dummyHome) { const home = e.dummyHome.clone(); this.pending.push({ t: 2.5, type: 'dummy', pos: home, tag: e.tag }); }
    if (e.def.id === 'boss') { this.boss = null; g.shake(2.2); g.slowmo(0.9); }
    if (this.onKill) this.onKill(e);
    if (this.focus === e) this.focus = null;
    if (g.p.lock === e) g.p.lock = null;
    this.releaseModel(e);
  }

  private spawnDebris(e: Enemy, s: number) {
    const m = new THREE.Mesh(boltGeo, new THREE.MeshStandardMaterial({ color: Math.random() > 0.5 ? e.def.color : 0x2a2a30, metalness: 0.7, roughness: 0.5 }));
    m.scale.set(rand(0.5, 1.6) * s, rand(0.5, 1.4) * s, rand(0.5, 1.6) * s);
    m.position.copy(e.pos).add(V(rand(-1, 1), rand(0, 2), rand(-1, 1)));
    this.g.scene.add(m);
    this.debris.push({ mesh: m, vel: V(rand(-12, 12) * s, rand(8, 22) * s, rand(-12, 12) * s), ang: V(rand(-8, 8), rand(-8, 8), rand(-8, 8)), life: rand(1.6, 2.6) });
  }

  spawnPickup(pos: THREE.Vector3, kind: 'hp' | 'scrap', amount: number) {
    const m = new THREE.Mesh(sphGeo, basicMat(kind === 'hp' ? 0x60ff90 : 0xffd060)); m.scale.setScalar(1.3); m.position.copy(pos); this.g.scene.add(m);
    this.pickups.push({ mesh: m, pos: pos.clone(), kind, life: 20, amount });
  }

  /** Alan hasarı: owner 'p' düşmanlara, 'e' oyuncuya ve dostlara */
  aoe(pos: THREE.Vector3, r: number, dmg: number, owner: 'p' | 'e', effect = 'none', from?: THREE.Vector3) {
    const g = this.g;
    if (owner === 'p') {
      for (const e of this.enemies.slice()) {
        if (!e.alive) continue;
        const d = e.pos.distanceTo(pos) - e.def.radius;
        if (d < r) this.damageEnemy(e, dmg * (1 - clamp(d / r, 0, 1) * 0.6), { effect, from: from ?? pos, point: e.pos, ignoreShield: true, force: 22 });
      }
      for (const b of g.world.barriers) {
        if (b.obst.alive && b.pos.distanceTo(pos) < r + 8 && dmg >= 60) g.breakBarrier(b.id);
      }
    } else {
      const pp = g.p.fs.pos; const d = pp.distanceTo(pos);
      if (d < r + 3) g.damagePlayer(dmg * (1 - clamp(d / (r + 3), 0, 1) * 0.5), pos);
    }
  }

  telegraphRing(pos: THREE.Vector3, r: number, dur: number) {
    const t = this.telegraphRings.find((x) => x.t >= 1); if (!t) return;
    t.t = 0; t.dur = dur; t.mesh.visible = true; t.mesh.position.set(pos.x, pos.y + 0.8, pos.z); t.mesh.scale.setScalar(r);
  }

  // ---------------------------------------------------------------- bölgeler
  addZone(kind: Zone['kind'], pos: THREE.Vector3, yaw: number, dur: number, r: number, hp: number) {
    let mesh: THREE.Object3D;
    if (kind === 'shield') { const m = new THREE.Mesh(boltGeo, new THREE.MeshBasicMaterial({ color: 0x40d0ff, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); m.scale.set(18, 12, 0.6); mesh = m; }
    else if (kind === 'team') { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 16), new THREE.MeshBasicMaterial({ color: 0x70a0ff, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); m.scale.setScalar(r); mesh = m; }
    else if (kind === 'well') { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), new THREE.MeshBasicMaterial({ color: 0x8a60ff, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false })); m.scale.setScalar(4); mesh = m; }
    else { const m = new THREE.Mesh(this.groundRingGeo, new THREE.MeshBasicMaterial({ color: 0x60ff90, transparent: true, opacity: 0.4, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.scale.setScalar(r); mesh = m; }
    mesh.position.copy(pos); if (kind === 'shield') { mesh.rotation.y = yaw; mesh.position.y += 5; }
    this.g.scene.add(mesh);
    this.zones.push({ kind, pos: pos.clone(), yaw, t: 0, dur, r, hp, mesh });
  }
  teamBarrierAt(p: THREE.Vector3) { return this.zones.some((z) => z.kind === 'team' && z.pos.distanceTo(p) < z.r); }

  // ---------------------------------------------------------------- güncelleme
  update(dt: number) {
    // bekleyen spawn
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const p = this.pending[i]; p.t -= dt;
      if (p.t <= 0) {
        this.pending.splice(i, 1);
        if (this.enemies.filter((e) => e.alive).length < 60) this.spawn(p.type, p.pos, p.tag, { dummy: p.type === 'dummy' });
      }
    }
    this.tokensUsed = this.enemies.filter((e) => e.alive && e.hasToken).length;
    this.warnLock = Math.max(0, this.warnLock - dt); this.warnMissile = Math.max(0, this.warnMissile - dt);
    let anyLock = false;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      e.spawnT = Math.min(1, e.spawnT + dt * 2);
      const sc = e.spawnT < 1 ? Math.max(0.01, e.spawnT) : 1; e.model.group.scale.setScalar(sc);
      this.updateEnemy(e, dt);
      if (e.lockWarn) anyLock = true;
    }
    if (anyLock) { this.warnLock = 0.15; }
    // temizlik
    this.enemies = this.enemies.filter((e) => e.alive);
    this.updateProjs(dt);
    this.updateZones(dt);
    this.updateAllies(dt);
    this.updateMisc(dt);
    this.updateTargeting();
    if (this.scrapT > 0) { this.scrapT -= dt; if (this.scrapT <= 0 && this.scrapAcc > 0) { this.scrapAcc = 0; } }
  }

  private updateMisc(dt: number) {
    const g = this.g;
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i]; d.life -= dt; d.vel.y -= 35 * dt;
      d.mesh.position.addScaledVector(d.vel, dt); d.mesh.rotation.x += d.ang.x * dt; d.mesh.rotation.y += d.ang.y * dt; d.mesh.rotation.z += d.ang.z * dt;
      const gy = g.uni.walkAt(d.mesh.position.x, d.mesh.position.z);
      if (d.mesh.position.y < gy + 0.4 && gy > -1e8) { d.mesh.position.y = gy + 0.4; d.vel.y *= -0.3; d.vel.x *= 0.6; d.vel.z *= 0.6; if (Math.random() < 0.3) g.fx.puff(d.mesh.position, 1, 2, 0x444444, 3); }
      if (d.life <= 0) { g.scene.remove(d.mesh); (d.mesh.material as THREE.Material).dispose(); this.debris.splice(i, 1); }
    }
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i]; p.life -= dt;
      const pp = g.p.fs.pos; const d = p.pos.distanceTo(pp);
      if (d < 30) p.pos.lerp(pp, Math.min(1, dt * (6 + (30 - d) * 0.3)));
      p.mesh.position.copy(p.pos); p.mesh.position.y += Math.sin(g.time * 4 + i) * 0.4; p.mesh.scale.setScalar(1.1 + Math.sin(g.time * 6) * 0.2);
      if (d < 5) { if (p.kind === 'hp') { g.healPlayer(g.p.maxHp * p.amount); g.toast('Onarım küresi: zırh yenilendi', 'good'); } audio.play('pickup', 0.6); g.scene.remove(p.mesh); this.pickups.splice(i, 1); continue; }
      if (p.life <= 0) { g.scene.remove(p.mesh); this.pickups.splice(i, 1); }
    }
    for (const t of this.telegraphRings) {
      if (t.t >= 1) { t.mesh.visible = false; continue; }
      t.t = Math.min(1, t.t + dt / t.dur); (t.mesh.material as THREE.MeshBasicMaterial).opacity = 0.25 + 0.6 * t.t * (Math.sin(t.t * 30) * 0.2 + 0.8);
    }
    // mikro dronlar ve onarım dronları
    const p = g.p;
    const showDr = p.droneT > 0 || p.repairT > 0;
    this.drones.forEach((d, i) => {
      d.visible = showDr;
      if (showDr) {
        const a = g.time * 2.4 + i * 2.094; d.position.set(p.fs.pos.x + Math.cos(a) * 6, p.fs.pos.y + 3 + Math.sin(g.time * 3 + i) * 1.2, p.fs.pos.z + Math.sin(a) * 6);
        (d.material as THREE.MeshBasicMaterial).color.setHex(p.repairT > 0 ? 0x60ff90 : 0x66ffcc);
      }
    });
    if (p.droneT > 0 && p.fs && Math.floor(g.time * 2) !== Math.floor((g.time - dt) * 2)) {
      const tgt = this.nearest(p.fs.pos, 130, (e) => !e.def.flying || true);
      if (tgt) {
        const d = this.drones[Math.floor(Math.random() * 3)]; const dir = this.tmp.subVectors(tgt.pos, d.position).normalize();
        this.spawnProj({ kind: 'bolt', owner: 'p', pos: d.position.clone(), vel: dir.clone().multiplyScalar(260), dmg: 14 * p.mult.dmg, color: 0x66ffcc, life: 1.2 });
        audio.play('zap', 0.4);
      }
    }
    if (p.repairT > 0) {
      g.healPlayer(p.maxHp * 0.06 * dt);
      for (const a of this.allies) if (a.down <= 0 && a.pos.distanceTo(p.fs.pos) < 45) a.hp = Math.min(a.maxHp, a.hp + a.maxHp * 0.06 * dt);
    }
  }

  nearest(from: THREE.Vector3, range: number, filter?: (e: Enemy) => boolean) {
    let best: Enemy | null = null; let bd = range;
    for (const e of this.enemies) {
      if (!e.alive || e.hacked > 0 || e.spawnT < 0.5 || (filter && !filter(e))) continue;
      const d = e.pos.distanceTo(from); if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  private updateZones(dt: number) {
    const g = this.g;
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i]; z.t += dt;
      const k = 1 - z.t / z.dur;
      if (z.kind === 'shield') { z.mesh.position.set(z.pos.x, z.pos.y + 5, z.pos.z); (z.mesh as THREE.Mesh).scale.set(18, 12, 0.6); ((z.mesh as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.15 + 0.2 * Math.min(1, k * 4) + Math.sin(g.time * 20) * 0.03; }
      if (z.kind === 'team') ((z.mesh as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.08 + 0.1 * Math.min(1, k * 3);
      if (z.kind === 'heal') { if (g.p.fs.pos.distanceTo(z.pos) < z.r) g.healPlayer(g.p.maxHp * 0.05 * dt); }
      if (z.kind === 'well') {
        z.mesh.scale.setScalar(4 + Math.sin(g.time * 8) * 0.6); z.mesh.rotation.y += dt * 3;
        for (const e of this.enemies) {
          if (!e.alive || e.def.id === 'boss' || e.def.speed === 0) continue;
          const to = this.tmp.subVectors(z.pos, e.pos); const d = to.length();
          if (d < z.r) { e.slow = 0.5; to.normalize(); e.pos.addScaledVector(to, 24 * dt * (1 - d / (z.r * 1.4))); if (!e.def.flying) e.lift = Math.min(10, e.lift + dt * 14); }
        }
        if (Math.random() < 0.6) g.fx.add.emit(z.pos.x + rand(-z.r, z.r), z.pos.y + rand(0, 8), z.pos.z + rand(-z.r, z.r), 0, 0, 0, 0.5, 1.4, 0.6, 0.4, 1, 0.8, 0, 0, 0);
      }
      if (z.t >= z.dur || z.hp <= 0) { g.scene.remove(z.mesh); this.zones.splice(i, 1); if (z.kind === 'shield' && z.hp <= 0) g.fx.spark(z.pos, 14, 0x40d0ff, 30, 0.5); }
    }
  }

  // ---------------------------------------------------------------- mermiler
  private updateProjs(dt: number) {
    const g = this.g; const p = g.p;
    for (let i = this.projs.length - 1; i >= 0; i--) {
      const pr = this.projs[i];
      if (!pr.active) { this.projs.splice(i, 1); continue; }
      pr.life -= dt;
      if (pr.life <= 0) { if (pr.kind === 'mine' || pr.splash > 0) this.projExplode(pr); this.removeProj(i); continue; }
      if (pr.stuck) {
        // mayın: yakında düşman varsa patla
        pr.arm -= dt;
        (pr.mesh.children[0] as THREE.Mesh).scale.setScalar(1.2 + Math.sin(g.time * 10) * 0.25);
        if (pr.arm <= 0) { const e = this.nearest(pr.pos, 12); if (e) { this.projExplode(pr); this.removeProj(i); } }
        continue;
      }
      // güdüm
      if (pr.homing > 0) {
        let tp: THREE.Vector3 | null = null;
        if (pr.owner === 'p') { if (pr.target && pr.target.alive) tp = pr.target.pos; else { const t = this.nearest(pr.pos, 500); if (t) { pr.target = t; tp = t.pos; } } }
        else tp = p.fs.pos;
        if (tp) {
          const dir = this.tmp.copy(pr.vel).normalize(); const td = this.tmp2.subVectors(tp, pr.pos).normalize();
          dir.lerp(td, Math.min(1, pr.homing * dt * 3)).normalize(); pr.vel.copy(dir).multiplyScalar(pr.speed);
        }
      }
      if (pr.grav) pr.vel.y -= pr.grav * dt;
      pr.pos.addScaledVector(pr.vel, dt);
      pr.mesh.position.copy(pr.pos);
      if (pr.kind !== 'orb' && pr.vel.lengthSq() > 0.01) pr.mesh.lookAt(this.tmp.copy(pr.pos).add(pr.vel));
      if (pr.kind === 'missile') { g.fx.smoke.emit(pr.pos.x, pr.pos.y, pr.pos.z, 0, 0, 0, 0.7, 2.4, 0.7, 0.7, 0.7, 0.35, 0.5, 0, 1); g.fx.add.emit(pr.pos.x, pr.pos.y, pr.pos.z, 0, 0, 0, 0.18, 2, 1, 0.6, 0.2, 0.9, 0, 0, 0); }
      if (pr.kind === 'orb' && Math.random() < 0.5) g.fx.add.emit(pr.pos.x, pr.pos.y, pr.pos.z, rand(-3, 3), rand(-3, 3), rand(-3, 3), 0.3, 0.8, ((pr.color >> 16) & 255) / 255, ((pr.color >> 8) & 255) / 255, (pr.color & 255) / 255, 0.8, 0, 0, 0);
      // dünya
      const gy = g.uni.groundAt(pr.pos.x, pr.pos.z);
      if (pr.pos.y < gy && gy > -1e8) {
        if (pr.kind === 'mine') { pr.stuck = true; pr.arm = 0.8; pr.pos.y = gy + 0.8; pr.mesh.position.copy(pr.pos); pr.vel.set(0, 0, 0); continue; }
        this.projExplode(pr); g.fx.puff(pr.pos, 2, 3, 0x6a6258, 5); this.removeProj(i); continue;
      }
      const ob = g.uni.col.hitPoint(pr.pos.x, pr.pos.y, pr.pos.z);
      if (ob) { this.projExplode(pr); this.removeProj(i); continue; }
      if (pr.owner === 'p') {
        let hit: Enemy | null = null;
        for (const e of this.enemies) {
          if (!e.alive || e.spawnT < 0.6) continue;
          const cy = e.def.flying ? 0 : 0; void cy;
          const rr = e.def.radius + pr.rad + (e.def.flying ? 1.5 : 0.6) + (e.def.id === 'boss' ? 2 : 0);
          const dy = e.def.flying ? pr.pos.y - e.pos.y : (pr.pos.y - (e.pos.y)) * 0.55;
          const dx = pr.pos.x - e.pos.x; const dz = pr.pos.z - e.pos.z;
          if (dx * dx + dy * dy + dz * dz < rr * rr && Math.abs(pr.pos.y - e.pos.y) < e.def.height * 0.6 + 3) { hit = e; break; }
        }
        if (hit) {
          if (pr.kind === 'mine') continue;
          this.damageEnemy(hit, pr.dmg, { from: pr.pos, point: pr.pos, effect: pr.effect });
          if (pr.chain > 0) this.chainFrom(hit, pr.dmg * 0.6, pr.chain, 0xfff070);
          if (pr.splash > 0) this.projExplode(pr, hit);
          else g.fx.spark(pr.pos, 3, pr.color, 14, 0.25);
          this.removeProj(i); continue;
        }
        // düşman füzelerini vurma
        let shot = false;
        for (const q of this.projs) { if (q.active && q.owner === 'e' && q.hp > 0 && q.kind === 'missile' && q.pos.distanceToSquared(pr.pos) < 25) { q.hp -= 1; if (q.hp <= 0) { g.fx.explosion(q.pos.clone(), 0.8); q.life = 0; q.splash = 0; audio.play('explode', 0.5); } shot = true; break; } }
        if (shot) { this.removeProj(i); continue; }
      } else {
        // bölgeler (kalkan / bariyer)
        let blocked = false;
        for (const z of this.zones) {
          if (z.kind === 'shield') {
            const dx = pr.pos.x - z.pos.x; const dz = pr.pos.z - z.pos.z; const c = Math.cos(z.yaw); const s = Math.sin(z.yaw);
            const lx = dx * c - dz * s; const lz = dx * s + dz * c; const ly = pr.pos.y - (z.pos.y + 5);
            if (Math.abs(lx) < 9.5 && Math.abs(ly) < 6.5 && Math.abs(lz) < 1.6) { z.hp -= pr.dmg; blocked = true; g.fx.spark(pr.pos, 4, 0x40d0ff, 16, 0.3); audio.play('shield', 0.3); break; }
          } else if (z.kind === 'team') { if (z.pos.distanceTo(pr.pos) < z.r && z.pos.distanceTo(pr.pos) > z.r - 6) { z.hp -= pr.dmg; blocked = true; g.fx.spark(pr.pos, 4, 0x70a0ff, 16, 0.3); break; } }
        }
        if (blocked) { this.removeProj(i); continue; }
        // oyuncu
        const pp = p.fs.pos; const pr2 = (p.form === 'robot' ? 3.6 : 5.2) + pr.rad;
        if (pp.distanceToSquared(pr.pos) < pr2 * pr2) {
          if (p.invuln <= 0) { g.damagePlayer(pr.dmg, pr.pos); }
          if (pr.splash > 0) this.projExplode(pr); else g.fx.spark(pr.pos, 4, 0xff6a30, 16, 0.3);
          this.removeProj(i); continue;
        }
        for (const a of this.allies) {
          if (a.down > 0) continue;
          if (a.pos.distanceToSquared(pr.pos) < 30) { a.hp -= pr.dmg * 0.6; if (a.hp <= 0) { a.down = 18; g.fx.explosion(a.pos.clone(), 0.8); say(a.def.name, 'Hasar aldım, geri çekiliyorum!'); } g.fx.spark(pr.pos, 3, 0xff6a30, 12, 0.3); this.removeProj(i); break; }
        }
      }
    }
  }

  private removeProj(i: number) { const pr = this.projs[i]; this.recycleProj(pr); this.projs.splice(i, 1); }

  projExplode(pr: Proj, skip?: Enemy) {
    const g = this.g;
    if (pr.splash > 0) {
      g.fx.explosion(pr.pos.clone(), Math.max(0.5, pr.splash / 8), pr.color === 0xff5a2a ? 0xff6a30 : pr.color);
      this.sfx('explode', pr.pos, 500, 0.8);
      if (pr.owner === 'p') {
        for (const e of this.enemies.slice()) {
          if (!e.alive || e === skip) continue;
          const d = e.pos.distanceTo(pr.pos) - e.def.radius;
          if (d < pr.splash) this.damageEnemy(e, pr.dmg * (1 - clamp(d / pr.splash, 0, 1) * 0.5), { from: pr.pos, point: e.pos, effect: pr.effect, ignoreShield: true });
        }
        for (const b of g.world.barriers) if (b.obst.alive && b.pos.distanceTo(pr.pos) < pr.splash + 8 && pr.dmg >= 55) g.breakBarrier(b.id);
        if (pr.effect === 'gravity') { this.addZone('well', pr.pos.clone(), 0, 2.2, pr.splash * 1.4, 0); }
      } else {
        const d = g.p.fs.pos.distanceTo(pr.pos);
        if (d < pr.splash + 3 && !(pr.hp > 0 && false)) g.damagePlayer(pr.dmg * (1 - clamp(d / (pr.splash + 3), 0, 1) * 0.5), pr.pos);
      }
    } else g.fx.spark(pr.pos, 4, pr.color, 14, 0.25);
  }

  chainFrom(src: Enemy, dmg: number, count: number, color: number) {
    const hit = new Set<number>([src.id]); let cur = src;
    for (let i = 0; i < count; i++) {
      let best: Enemy | null = null; let bd = 34;
      for (const e of this.enemies) { if (!e.alive || hit.has(e.id)) continue; const d = e.pos.distanceTo(cur.pos); if (d < bd) { bd = d; best = e; } }
      if (!best) break;
      this.g.fx.beam(cur.pos.clone().setY(cur.pos.y + 2), best.pos.clone().setY(best.pos.y + 2), color, 0.18, 1);
      this.damageEnemy(best, dmg * Math.pow(0.8, i), { from: cur.pos, point: best.pos, effect: 'stun', ignoreShield: true });
      hit.add(best.id); cur = best;
    }
  }

  // ---------------------------------------------------------------- hedefleme
  private updateTargeting() {
    const g = this.g; const p = g.p;
    const lockE = p.lock as Enemy | null;
    if (lockE && (!lockE.alive || lockE.pos.distanceTo(p.fs.pos) > 1800)) p.lock = null;
    const origin = g.aimOrigin(); const dir = g.aimDir();
    let best: Enemy | null = null; let bs = p.form === 'vehicle' ? 0.17 : 0.1;
    for (const e of this.enemies) {
      if (!e.alive || e.hacked > 0 || e.spawnT < 0.5) continue;
      const to = this.tmp.subVectors(e.pos, origin); const d = to.length(); if (d > 1600 || d < 2) continue;
      const ang = Math.acos(clamp(to.normalize().dot(dir), -1, 1));
      if (ang < bs) { bs = ang; best = e; }
    }
    this.soft = best;
    const tgt = (p.lock as Enemy | null) ?? best;
    if (tgt) {
      const w = g.curWeaponSpeed();
      const d0 = tgt.pos.distanceTo(origin); let t = d0 / w;
      this.lead.copy(tgt.pos).addScaledVector(tgt.vel, t);
      t = this.lead.distanceTo(origin) / w; this.lead.copy(tgt.pos).addScaledVector(tgt.vel, t);
    }
  }

  // ---------------------------------------------------------------- Düşman YZ
  private updateEnemy(e: Enemy, dt: number) {
    const g = this.g; const p = g.p; const def = e.def;
    if (e.flash > 0) e.flash -= dt;
    if (e.marked > 0) e.marked -= dt;
    if (e.revealed > 0) e.revealed -= dt;
    const mdl = e.model;
    mdl.bodyMat.emissive.setRGB(e.flash > 0 ? 0.9 : e.tele * 0.55, e.flash > 0 ? 0.9 : e.tele * 0.12, e.flash > 0 ? 0.9 : e.tele * 0.05);
    mdl.glowMat.emissiveIntensity = 2.2 + e.tele * 7 + (e.stun > 0 ? Math.sin(g.time * 40) * 2 : 0);
    mdl.weak.visible = e.hasWeak || e.revealed > 0 || e.marked > 0;
    if (mdl.weak.visible) { this.weakWorld(e, mdl.weak.position); mdl.weak.scale.setScalar(e.weakR * (1 + Math.sin(g.time * 8) * 0.12)); mdl.group.worldToLocal(mdl.weak.position); mdl.weak.position.multiplyScalar(1); }
    if (e.hacked > 0) { e.hacked -= dt; }
    if (e.stun > 0) {
      e.stun -= dt; e.tele = 0; if (Math.random() < 0.3) g.fx.spark(e.pos, 1, 0x80c0ff, 10, 0.3);
      this.place(e, dt, 0, 0, 0); this.pose(e, dt); return;
    }
    const slowK = e.slow > 0 ? 0.4 : 1; if (e.slow > 0) e.slow -= dt;
    if (e.pullT > 0 && e.pullTo) {
      e.pullT -= dt; const to = this.tmp.subVectors(e.pullTo, e.pos); const d = to.length();
      if (d > 8) { to.normalize(); e.pos.addScaledVector(to, Math.min(d - 8, 70 * dt)); }
    }
    e.atk -= dt; e.st -= dt;
    const pp = p.fs.pos;
    const hacked = e.hacked > 0;
    const targetE = hacked ? this.nearest(e.pos, 250, (x) => x !== e) : null;
    const tp = hacked ? (targetE ? targetE.pos : e.pos) : pp;
    const dx = tp.x - e.pos.x; const dz = tp.z - e.pos.z; const dist = Math.hypot(dx, dz); const dist3 = e.pos.distanceTo(tp);
    const cloaked = p.cloak > 0 && !hacked;
    const sx = dist > 0.001 ? dx / dist : 0; const sz = dist > 0.001 ? dz / dist : 0;
    const wantYaw = Math.atan2(-dx, -dz);
    const faceRate = 6 * slowK;
    const turn = (rate: number) => { let d = wantYaw - e.yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; e.yaw += clamp(d, -rate * dt, rate * dt); };
    const muzzle = this.tmp3.set(e.pos.x - Math.sin(e.yaw) * def.radius, e.pos.y + def.height * 0.15, e.pos.z - Math.cos(e.yaw) * def.radius);
    const aimAt = (out: THREE.Vector3) => (hacked ? out.copy(tp) : out.copy(pp));
    const needToken = () => { if (e.hasToken) return true; if (this.tokensUsed < this.tokenCap) { e.hasToken = true; this.tokensUsed++; return true; } return false; };
    const releaseToken = () => { if (e.hasToken) { e.hasToken = false; this.tokensUsed = Math.max(0, this.tokensUsed - 1); } };
    const agg = this.g.practice.agg;
    let mvx = 0; let mvz = 0; let spd = def.speed * slowK;

    const orbit = (want: number, near: number) => {
      if (cloaked) return;
      if (e.st <= 0) { e.strafe = -e.strafe; e.st = rand(1.5, 3.5); }
      if (dist > want) { mvx = sx; mvz = sz; } else if (dist < near) { mvx = -sx; mvz = -sz; } else { mvx = -sz * e.strafe; mvz = sx * e.strafe; }
    };

    switch (def.id) {
      case 'rusher': {
        if (e.state === 'move') {
          turn(faceRate); if (!cloaked) { mvx = sx + -sz * Math.sin(g.time * 3 + e.id) * 0.4; mvz = sz + sx * Math.sin(g.time * 3 + e.id) * 0.4; }
          if (dist < 15 && e.atk <= 0 && !cloaked) { e.state = 'wind'; e.st = def.telegraph; e.tele = 0; this.sfx('telegraph', e.pos, 200); }
        } else if (e.state === 'wind') {
          turn(10); spd = 0; e.tele = 1 - e.st / def.telegraph;
          if (e.st <= 0) { e.state = 'lunge'; e.st = 0.45; e.lungeDir.set(sx, 0, sz); e.tele = 0; }
        } else if (e.state === 'lunge') {
          mvx = e.lungeDir.x; mvz = e.lungeDir.z; spd = 55; e.tele = 0.4;
          if (!hacked && e.pos.distanceTo(pp) < def.radius + (p.form === 'robot' ? 3.8 : 5) + 1.5 && e.hitFlag >= 0) { g.damagePlayer(def.damage * this.diffDmg, e.pos); e.hitFlag = -1; p.rv.addScaledVector(e.lungeDir, 14); }
          if (targetE && e.pos.distanceTo(targetE.pos) < 5) { this.damageEnemy(targetE, 30, { from: e.pos, point: targetE.pos }); }
          if (e.st <= 0) { e.state = 'recover'; e.st = 0.9; e.atk = rand(1.2, 2.2) / agg; e.hitFlag = 0; e.tele = 0; }
        } else { spd = 0; turn(2); if (e.st <= 0) e.state = 'move'; }
        break;
      }
      case 'kamikaze': {
        if (e.state === 'move') {
          turn(faceRate); if (!cloaked) { mvx = sx; mvz = sz; spd *= 1 + Math.sin(g.time * 7 + e.id) * 0.2; }
          if (dist < 13 && !cloaked) { e.state = 'arm'; e.st = def.telegraph; this.sfx('telegraph', e.pos, 250); }
        } else if (e.state === 'arm') {
          spd = 4; mvx = sx; mvz = sz; e.tele = 0.5 + 0.5 * Math.sin(g.time * 30); e.model.group.scale.setScalar(1 + (1 - e.st / def.telegraph) * 0.25);
          if (e.st <= 0) { e.state = 'dead'; g.fx.explosion(e.pos.clone(), 2.2, 0xff4020); this.sfx('bigExplode', e.pos, 600); if (hacked) this.aoe(e.pos, 14, 120, 'p'); else this.aoe(e.pos, 14, def.damage, 'e'); e.hp = 0; e.alive = false; this.finishDead(e); return; }
        }
        break;
      }
      case 'trooper': case 'suppressor': case 'elite': case 'shield': {
        const isSup = def.id === 'suppressor'; const isElite = def.id === 'elite'; const isShield = def.id === 'shield';
        const want = isSup ? 85 : isShield ? 38 : isElite ? 60 : 70; const near = isShield ? 9 : 26;
        if (e.state === 'move') {
          turn(faceRate); orbit(want, near);
          if (isShield && dist < 10 && e.atk <= 0 && !cloaked) { e.state = 'bash'; e.st = 0.55; this.sfx('telegraph', e.pos, 200); }
          else if (isElite && e.aux <= 0 && dist < 28 && e.atk <= 0 && !cloaked) { e.state = 'slam'; e.st = 1.1; e.aux = rand(6, 9); this.telegraphRing(e.pos.clone().setY(e.pos.y - e.half), 15, 1.1); this.sfx('telegraph', e.pos, 300); }
          else if (e.atk <= 0 && dist < def.range && !cloaked && needToken()) { e.state = 'aim'; e.st = def.telegraph; this.sfx('telegraph', e.pos, 250); }
          if (isElite) e.aux -= dt;
        } else if (e.state === 'aim') {
          turn(8); spd = 0; e.tele = 1 - e.st / def.telegraph;
          if (!hacked) { const a = aimAt(this.tmp2); e.aimPoint.copy(a); g.fx.beam(muzzle.clone(), a.clone(), 0xff2a2a, 0.04); }
          if (e.st <= 0) { e.state = 'burst'; e.burst = isSup ? 14 : isElite ? 5 : isShield ? 2 : 3; e.st = 0; e.tele = 0; }
        } else if (e.state === 'burst') {
          turn(4); spd = isSup ? 0 : spd * 0.3;
          if (e.st <= 0 && e.burst > 0) {
            e.burst--; e.st = isSup ? 0.085 : 0.16;
            const a = aimAt(this.tmp2);
            if (isElite) { for (const o of [-0.09, 0, 0.09]) { const aa = a.clone(); aa.x += Math.cos(e.yaw) * o * dist3; aa.z -= Math.sin(e.yaw) * o * dist3; this.enemyShot(e, muzzle.clone(), aa, 135, def.damage, 0xffc040, 0.01, 0.4); } }
            else this.enemyShot(e, muzzle.clone(), a, isSup ? 125 : 140, def.damage, isShield ? 0x70b0ff : 0xff5a2a, isSup ? 0.07 : 0.025, 0.45);
            if (hacked && targetE) this.damageEnemy(targetE, 8, { from: e.pos, point: targetE.pos });
          }
          if (e.burst <= 0) { e.state = 'move'; e.atk = (isSup ? rand(2.5, 3.5) : rand(1.5, 3)) / agg; releaseToken(); e.st = rand(1, 2); }
        } else if (e.state === 'bash') {
          turn(10); spd = 0; e.tele = 1 - e.st / 0.55;
          if (e.st <= 0) { e.state = 'move'; e.atk = 2.2; e.tele = 0; this.aoe(e.pos, 9, 16, 'e'); g.fx.ring(e.pos.clone().setY(e.pos.y - e.half + 0.6), 0x70b0ff, 9, 0.35); this.sfx('slam', e.pos, 200); }
        } else if (e.state === 'slam') {
          spd = 0; e.tele = 1 - e.st / 1.1;
          if (e.st <= 0) { e.state = 'move'; e.atk = 1.5; e.tele = 0; const gp = e.pos.clone().setY(e.pos.y - e.half); g.fx.ring(gp, 0xffc040, 15, 0.45); g.fx.puff(gp, 6, 6); this.sfx('slam', e.pos, 400); if (g.p.fs.pos.distanceTo(e.pos) < 16 && (p.form === 'vehicle' || p.fs.pos.y - g.groundUnder(pp) < 6)) g.damagePlayer(30 * this.diffDmg, e.pos); }
        }
        break;
      }
      case 'repair': {
        turn(faceRate);
        const wounded = this.enemies.filter((x) => x.alive && x !== e && x.hp < x.maxHp && x.def.id !== 'boss' && x.pos.distanceTo(e.pos) < 40).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
        if (dist < 32) { mvx = -sx; mvz = -sz; } else if (wounded && wounded.pos.distanceTo(e.pos) > 18) { const to = this.tmp.subVectors(wounded.pos, e.pos).setY(0).normalize(); mvx = to.x; mvz = to.z; }
        else if (dist > 90) { mvx = sx; mvz = sz; }
        if (wounded && e.stun <= 0) { wounded.hp = Math.min(wounded.maxHp, wounded.hp + 16 * dt); e.tele = 0.35; if (Math.random() < 0.12) g.fx.beam(e.pos.clone().setY(e.pos.y + 3), wounded.pos.clone().setY(wounded.pos.y + 2), 0x40ff90, 0.12); } else e.tele = 0;
        break;
      }
      case 'drone': {
        if (e.state === 'move') {
          const base = hacked ? tp : pp; const a = g.time * 0.6 + e.id * 1.7;
          const want = this.tmp.set(base.x + Math.cos(a) * 38, base.y + 16 + Math.sin(g.time + e.id) * 5, base.z + Math.sin(a) * 38);
          if (cloaked) want.copy(e.anchor);
          const to = this.tmp2.subVectors(want, e.pos); const d = to.length(); to.normalize();
          e.vel.lerp(to.multiplyScalar(Math.min(def.speed * slowK, d * 1.5)), Math.min(1, dt * 3));
          e.pos.addScaledVector(e.vel, dt);
          const gy = g.uni.walkAt(e.pos.x, e.pos.z); if (gy > -1e8 && e.pos.y < gy + 6) e.pos.y = gy + 6;
          turn(5);
          if (e.atk <= 0 && dist3 < def.range && !cloaked && needToken()) { e.state = 'aim'; e.st = def.telegraph; }
        } else if (e.state === 'aim') {
          turn(8); e.tele = 1 - e.st / def.telegraph; e.vel.multiplyScalar(0.9); e.pos.addScaledVector(e.vel, dt);
          if (e.st <= 0) { this.enemyShot(e, e.pos.clone(), aimAt(this.tmp2), 150, def.damage, 0xff5a2a, 0.02, 0.5); if (hacked && targetE) this.damageEnemy(targetE, 10, { from: e.pos, point: targetE.pos }); e.state = 'move'; e.atk = rand(1, 2.2) / agg; e.tele = 0; releaseToken(); }
        }
        e.model.group.position.copy(e.pos); e.model.group.rotation.set(0, e.yaw, 0);
        this.animate(e, dt, 0); e.model.spinners.forEach((s) => (s.rotation.y += dt * 40));
        return;
      }
      case 'turret': case 'dummy': case 'generator': {
        if (def.id === 'turret') {
          const th = mdl.turretHead!;
          let d = wantYaw - e.yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; e.yaw += clamp(d, -2.2 * dt * slowK, 2.2 * dt * slowK);
          th.rotation.y = e.yaw; mdl.group.rotation.y = 0;
          if (e.state === 'move') { if (e.atk <= 0 && dist3 < def.range && !cloaked && needToken()) { e.state = 'aim'; e.st = def.telegraph; this.sfx('telegraph', e.pos, 300); } }
          else if (e.state === 'aim') {
            e.tele = 1 - e.st / def.telegraph; if (!hacked) g.fx.beam(muzzle.clone().setY(e.pos.y + 1), aimAt(this.tmp2).clone(), 0xff2a2a, 0.04);
            if (e.st <= 0) { e.state = 'burst'; e.burst = 2; e.st = 0; e.tele = 0; }
          } else if (e.state === 'burst') {
            if (e.st <= 0 && e.burst > 0) { e.burst--; e.st = 0.2; const o = e.pos.clone(); o.y += 1.5; o.x -= Math.sin(e.yaw) * 4; o.z -= Math.cos(e.yaw) * 4; this.enemyShot(e, o, aimAt(this.tmp2), 170, def.damage, 0xff5a2a, 0.012, 0.6); if (hacked && targetE) this.damageEnemy(targetE, 18, { from: e.pos, point: targetE.pos }); }
            if (e.burst <= 0) { e.state = 'move'; e.atk = rand(1.5, 2.6) / agg; releaseToken(); }
          }
          if (e.hacked > 0) mdl.glowMat.color.setHex(0x40ffa0); else mdl.glowMat.color.setHex(0xff3a22);
        }
        if (def.id === 'generator') { mdl.glowMat.emissiveIntensity = 3 + Math.sin(g.time * 4) * 1.5; }
        e.model.group.position.set(e.pos.x, e.pos.y - e.half, e.pos.z);
        return;
      }
      case 'fighter': case 'bomber': { this.updateAir(e, dt, slowK, cloaked); return; }
      case 'boss': { this.updateBoss(e, dt, dist, sx, sz, wantYaw, slowK); return; }
    }
    this.place(e, dt, mvx, mvz, spd);
    this.pose(e, dt);
  }

  private finishDead(e: Enemy) {
    // kamikaze kendi patlamasıyla
    if (e.hasToken) { this.tokensUsed = Math.max(0, this.tokensUsed - 1); e.hasToken = false; }
    this.g.fx.spark(e.pos, 10, 0xff8a30, 30, 0.6);
    if (this.onKill) this.onKill(e);
    this.releaseModel(e);
  }

  /** Yer hareketi: ivme, çarpışma, ayrışma, zemine yapışma */
  place(e: Enemy, dt: number, mvx: number, mvz: number, spd: number) {
    const g = this.g; const def = e.def;
    if (def.speed === 0) return;
    const k = Math.min(1, 9 * dt);
    e.vel.x += (mvx * spd - e.vel.x) * k; e.vel.z += (mvz * spd - e.vel.z) * k;
    const ox = e.pos.x; const oz = e.pos.z;
    e.pos.x += e.vel.x * dt; e.pos.z += e.vel.z * dt;
    // ayrışma
    for (const o of this.enemies) {
      if (o === e || !o.alive || o.def.flying || o.def.speed === 0) continue;
      const dx = e.pos.x - o.pos.x; const dz = e.pos.z - o.pos.z; const r = (e.def.radius + o.def.radius) * 0.95; const d2 = dx * dx + dz * dz;
      if (d2 < r * r && d2 > 1e-4) { const d = Math.sqrt(d2); const push = (r - d) * 0.5; e.pos.x += (dx / d) * push; e.pos.z += (dz / d) * push; }
    }
    const feet = e.pos.y - e.half;
    g.uni.col.resolve(e.pos, def.radius, feet + 2, feet + def.height);
    const gy = g.uni.walkAt(e.pos.x, e.pos.z);
    if (gy < -1e8) { e.pos.x = ox; e.pos.z = oz; return; }
    e.lift = Math.max(0, e.lift - dt * 6);
    e.pos.y = gy + e.half + e.lift;
    const lava = g.world.lavaY;
    if (lava !== null && gy < lava + 1) { e.hp -= 30 * dt; if (e.hp <= 0) this.killEnemy(e); }
  }

  /** Model yerleştirme ve yürüme animasyonu */
  pose(e: Enemy, dt: number) {
    const m = e.model;
    m.group.position.set(e.pos.x, e.pos.y - e.half, e.pos.z);
    m.group.rotation.y = e.yaw;
    const sp = Math.hypot(e.vel.x, e.vel.z);
    this.animate(e, dt, sp);
  }
  private animate(e: Enemy, dt: number, speed: number) {
    const m = e.model; void dt;
    const ph = this.g.time * (4 + speed * 0.6) + e.id;
    const amp = Math.min(1, speed / 8);
    m.legs.forEach((l, i) => { l.rotation.x = Math.sin(ph + i * Math.PI) * 0.7 * amp; });
    m.arms.forEach((a, i) => { a.rotation.x = e.state === 'wind' ? -1.3 : e.state === 'slam' ? -2.4 + (e.tele * 0.3) : Math.sin(ph + i * Math.PI + 1) * 0.3 * amp; });
    if (m.head && e.def.id !== 'boss') m.head.rotation.y = Math.sin(this.g.time * 2 + e.id) * 0.2;
    if (e.def.id === 'repair' || e.def.id === 'dummy') m.spinners.forEach((s) => (s.rotation.y += dt * 3));
    if (e.def.id === 'rusher') m.group.rotation.x = e.state === 'wind' ? 0.4 : e.state === 'lunge' ? -0.3 : 0;
    if (m.shieldPlate && m.shieldPlate.visible) (m.shieldPlate.material as THREE.MeshStandardMaterial).emissiveIntensity = 1 + e.flash * 8;
  }

  // ---------------------------------------------------------------- Hava düşmanları
  private updateAir(e: Enemy, dt: number, slowK: number, cloaked: boolean) {
    const g = this.g; const p = g.p; const def = e.def; const pp = p.fs.pos;
    const hacked = e.hacked > 0;
    const targetE = hacked ? this.nearest(e.pos, 900, (x) => x !== e) : null;
    const tp = hacked ? (targetE ? targetE.pos : e.pos) : pp;
    const to = this.tmp.subVectors(tp, e.pos); const dist = to.length();
    const speed = def.speed * slowK * (e.state === 'break' ? 1.15 : 1);
    const desired = this.tmp2;
    const fwd = e.dir;
    const needToken = () => { if (e.hasToken) return true; if (this.tokensUsed < this.tokenCap) { e.hasToken = true; this.tokensUsed++; return true; } return false; };
    const releaseToken = () => { if (e.hasToken) { e.hasToken = false; this.tokensUsed = Math.max(0, this.tokensUsed - 1); } };
    const agg = g.practice.agg;
    e.lockWarn = false;
    let turnRate = def.id === 'fighter' ? 1.7 : 0.6;
    if (def.id === 'fighter') {
      if (e.state === 'move') {
        desired.copy(to).addScaledVector(g.p.fs.vel, 0.6).normalize();
        if (cloaked) desired.copy(e.anchor).sub(e.pos).normalize();
        const align = fwd.dot(to.clone().normalize());
        if (dist < 90) { e.state = 'break'; e.st = rand(2, 3.2); }
        else if (e.atk <= 0 && dist < 650 && align > 0.75 && !cloaked && needToken()) { e.state = 'aim'; e.st = def.telegraph; if (!hacked) { audio.play('warn', 0.6); } }
      } else if (e.state === 'aim') {
        desired.copy(to).addScaledVector(g.p.fs.vel, 0.9).normalize(); e.tele = 1 - e.st / def.telegraph; e.lockWarn = !hacked; turnRate = 2.2;
        if (e.st <= 0) { e.state = 'burst'; e.burst = 8; e.st = 0; e.tele = 0; }
      } else if (e.state === 'burst') {
        desired.copy(to).addScaledVector(g.p.fs.vel, 0.9).normalize(); turnRate = 2.0;
        if (e.st <= 0 && e.burst > 0) {
          e.burst--; e.st = 0.1;
          const o = e.pos.clone().addScaledVector(fwd, 7);
          const aimP = this.tmp3.copy(tp); this.enemyShot(e, o, aimP, 430, def.damage, 0xff6a3a, 0.012, 0.9);
          if (hacked && targetE) this.damageEnemy(targetE, 6, { from: e.pos, point: targetE.pos });
        }
        if (e.burst <= 0) { e.state = 'break'; e.st = rand(2.2, 3.5); e.atk = rand(2, 4) / agg; releaseToken(); }
      } else { // break
        desired.copy(to).multiplyScalar(-1).normalize(); desired.y += 0.25 * Math.sin(g.time + e.id); desired.x += Math.sin(g.time * 0.9 + e.id) * 0.5; desired.normalize();
        if (e.st <= 0 || dist > 700) e.state = 'move';
      }
    } else { // bomber
      const a = g.time * 0.12 + e.id; const c = e.anchor;
      desired.set(c.x + Math.cos(a) * 380 - e.pos.x, c.y - e.pos.y, c.z + Math.sin(a) * 380 - e.pos.z).normalize();
      if (e.state === 'move' && e.atk <= 0 && dist < 1100 && !cloaked && !hacked && needToken()) { e.state = 'aim'; e.st = def.telegraph; audio.play('missileWarn', 0.8); }
      else if (e.state === 'aim') {
        e.tele = 1 - e.st / def.telegraph; e.lockWarn = true;
        if (e.st <= 0) {
          e.state = 'move'; e.tele = 0; e.atk = rand(5, 7) / agg; releaseToken();
          const o = e.pos.clone().addScaledVector(fwd, 8).setY(e.pos.y - 3);
          const d0 = this.tmp3.subVectors(pp, o).normalize();
          this.spawnProj({ kind: 'missile', owner: 'e', pos: o, vel: d0.multiplyScalar(165), dmg: def.damage * this.diffDmg, splash: 9, homing: 0.55, color: 0xff5a2a, life: 9, hp: 1 });
          this.warnMissile = 1.5; audio.play('missileWarn', 0.8); this.sfx('missile', o, 900);
        }
      }
    }
    // zemin kaçınma
    const gy = g.uni.groundAt(e.pos.x, e.pos.z);
    if (gy > -1e8 && e.pos.y < gy + 80) desired.y += (80 - (e.pos.y - gy)) / 40;
    desired.normalize();
    fwd.lerp(desired, 1 - Math.exp(-turnRate * dt)).normalize();
    e.vel.copy(fwd).multiplyScalar(speed);
    e.pos.addScaledVector(e.vel, dt);
    const lm = new THREE.Matrix4().lookAt(V(0, 0, 0), fwd, V(0, 1, 0));
    const q = new THREE.Quaternion().setFromRotationMatrix(lm);
    const bank = clamp(fwd.clone().cross(desired).y * 4, -1.0, 1.0); e.bank += (bank - e.bank) * Math.min(1, dt * 4);
    q.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -e.bank));
    // model -Z ileri; lookAt'te -Z hedef değil +Z; düzelt
    q.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI));
    e.model.group.quaternion.copy(q); e.model.group.position.copy(e.pos); e.yaw = Math.atan2(-fwd.x, -fwd.z);
    if (def.id === 'fighter' && Math.random() < 0.5) g.fx.add.emit(e.pos.x + fwd.x * -5, e.pos.y, e.pos.z + fwd.z * -5, 0, 0, 0, 0.25, 1.6, 1, 0.5, 0.2, 0.8, 0, 0, 0);
  }

  // ---------------------------------------------------------------- Patron: Kül Muhafızı
  private updateBoss(e: Enemy, dt: number, dist: number, sx: number, sz: number, wantYaw: number, slowK: number) {
    const g = this.g; const p = g.p; const def = e.def; const pp = p.fs.pos;
    const m = e.model;
    const turn = (rate: number) => { let d = wantYaw - e.yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; e.yaw += clamp(d, -rate * dt, rate * dt); };
    const rate = e.phase === 2 ? 0.7 : 1;
    let mv = 0; let spd = def.speed * slowK;
    if (e.phase === 1 && e.hp < e.maxHp * 0.5) {
      e.phase = 2; e.state = 'summon'; e.st = 2.2; e.tele = 1; say('Selvi — Mavi Fener', 'Muhafız yeni bir mod açtı! Yardımcı birimleri çağırıyor — kalkanı onlar tutuyor, önce onları temizle!');
      this.g.shake(1.5); this.sfx('bigExplode', e.pos, 900);
    }
    switch (e.state) {
      case 'move': {
        turn(1.1); if (dist > 55) { mv = 1; } else if (dist < 28) { mv = -0.6; }
        e.tele = 0;
        if (e.atk <= 0) {
          const r = Math.random();
          if (r < 0.34) { e.state = 'slam'; e.st = def.telegraph; e.aimPoint.copy(pp); this.telegraphRing(V(pp.x, g.groundUnder(pp), pp.z), 30, def.telegraph); this.sfx('telegraph', e.pos, 900); }
          else if (r < 0.68) { e.state = 'missiles'; e.st = 1.3; e.burst = 8; this.sfx('missileWarn', e.pos, 900); }
          else { e.state = 'charge_wind'; e.st = 1.1; this.sfx('telegraph', e.pos, 900); }
        }
        break;
      }
      case 'slam': {
        turn(0.4); e.tele = 1 - e.st / def.telegraph; m.arms[1].rotation.x = -2.6 * Math.min(1, e.tele * 1.4);
        if (e.st <= 0) {
          const gp = V(e.aimPoint.x, g.groundUnder(e.aimPoint), e.aimPoint.z);
          g.fx.ring(gp, 0xff6a30, 30, 0.6); g.fx.explosion(gp.clone().setY(gp.y + 2), 1.8); g.shake(1.4); this.sfx('slam', gp, 900);
          if (pp.distanceTo(V(gp.x, pp.y, gp.z)) < 30 && (p.form === 'vehicle' ? pp.y - gp.y < 18 : pp.y - g.groundUnder(pp) < 5)) g.damagePlayer(55 * this.diffDmg, gp);
          for (const z of this.enemies) { if (z !== e && z.alive && z.def.id !== 'boss' && z.pos.distanceTo(gp) < 14) this.damageEnemy(z, 40, { from: gp, point: z.pos }); }
          e.state = 'move'; e.atk = rand(2.2, 3.2) * rate; e.tele = 0; m.arms[1].rotation.x = 0;
        }
        break;
      }
      case 'missiles': {
        turn(0.8); e.tele = 0.5 + Math.sin(g.time * 24) * 0.3; spd = 0;
        if (e.st <= 0 && e.burst > 0) {
          e.burst--; e.st = 0.2; const side = e.burst % 2 === 0 ? 1 : -1;
          const o = V(e.pos.x + Math.cos(e.yaw) * side * 14, e.pos.y + 13, e.pos.z - Math.sin(e.yaw) * side * 14);
          const dir = V(side * 0.4, 1.2, 0).applyAxisAngle(V(0, 1, 0), e.yaw).normalize();
          this.spawnProj({ kind: 'missile', owner: 'e', pos: o, vel: dir.multiplyScalar(80), dmg: 24 * this.diffDmg, splash: 7, homing: 0.9, color: 0xff6a30, life: 7, hp: 1 });
          this.sfx('missile', o, 900);
        }
        if (e.burst <= 0) { e.state = 'move'; e.atk = rand(2, 3) * rate; e.tele = 0; }
        break;
      }
      case 'charge_wind': {
        turn(2.5); e.tele = 1 - e.st / 1.1; spd = 0;
        if (e.st <= 0) { e.state = 'charge'; e.st = 1.5; e.lungeDir.set(sx, 0, sz); e.tele = 0.3; }
        break;
      }
      case 'charge': {
        mv = 1; spd = 34; e.lungeDir.lerp(V(sx, 0, sz), dt * 1.4).normalize();
        e.vel.x = e.lungeDir.x * spd; e.vel.z = e.lungeDir.z * spd;
        if (e.pos.distanceTo(pp) < def.radius + 7 && e.aux > 0 && e.hitFlag >= 0) { g.damagePlayer(42 * this.diffDmg, e.pos); p.rv.addScaledVector(e.lungeDir, 40); p.rv.y = 14; e.hitFlag = -1; }
        if (e.st <= 0 || dist < 18) { e.state = 'stumble'; e.st = 2.4; e.hitFlag = 0; this.sfx('slam', e.pos, 900); g.shake(0.9); g.fx.puff(e.pos, 8, 10); }
        break;
      }
      case 'stumble': { spd = 0; e.tele = 0; m.head!.rotation.x = 0.3; if (e.st <= 0) { e.state = 'move'; e.atk = rand(1.2, 2) * rate; m.head!.rotation.x = 0; } break; }
      case 'summon': {
        spd = 0; e.tele = 0.6 + Math.sin(g.time * 30) * 0.4;
        if (e.st <= 0) {
          e.state = 'move'; e.atk = 2; e.tele = 0; e.summoned = 5;
          for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; const sp = V(e.pos.x + Math.cos(a) * 35, 0, e.pos.z + Math.sin(a) * 35); sp.y = (g.uni.walkAt(sp.x, sp.z)) + 2.1; this.spawn('rusher', sp, 'bossAdd'); }
          this.spawn('repair', V(e.pos.x - 30, g.uni.walkAt(e.pos.x - 30, e.pos.z) + 3.3, e.pos.z), 'bossAdd');
        }
        break;
      }
    }
    e.atk -= 0; // atk zaten updateEnemy içinde azaltılıyor
    if (e.state !== 'charge') { e.vel.x += (-Math.sin(e.yaw) * mv * spd * (mv < 0 ? 1 : 1) - e.vel.x) * Math.min(1, 4 * dt); e.vel.z += (-Math.cos(e.yaw) * mv * spd - e.vel.z) * Math.min(1, 4 * dt); }
    const ox = e.pos.x; const oz = e.pos.z;
    e.pos.x += e.vel.x * dt; e.pos.z += e.vel.z * dt;
    g.uni.col.resolve(e.pos, def.radius, e.pos.y - e.half + 4, e.pos.y + 20);
    const gy = g.uni.walkAt(e.pos.x, e.pos.z); if (gy < -1e8) { e.pos.x = ox; e.pos.z = oz; } else e.pos.y = gy + e.half;
    // adımlarda sarsıntı
    const sp = Math.hypot(e.vel.x, e.vel.z);
    if (sp > 3 && Math.floor(g.time * 1.6 * sp / 6) !== Math.floor((g.time - dt) * 1.6 * sp / 6)) { g.shake(0.25); this.sfx('land', e.pos, 500); g.fx.puff(V(e.pos.x, e.pos.y - e.half, e.pos.z), 2, 6); }
    m.group.position.set(e.pos.x, e.pos.y - e.half, e.pos.z); m.group.rotation.y = e.yaw;
    this.animate(e, dt, sp);
    if (e.state === 'slam') m.arms[1].rotation.x = -2.6 * Math.min(1, e.tele * 1.4);
  }

  // ---------------------------------------------------------------- Dostlar
  addAlly(def: RobotDef, slot: number) {
    const model = buildRobot(def); this.g.scene.add(model.group);
    const hp = def.ground.hp * 0.5 + def.flight.armor * 1.4;
    const a: Ally = { def, model, pos: this.g.p.fs.pos.clone().add(V(8, 0, 8)), vel: V(), yaw: 0, hp, maxHp: hp, down: 0, fireCd: 0, abCd: rand(6, 10), target: null, slot, form: this.g.p.formT, quat: new THREE.Quaternion() };
    this.allies.push(a);
  }
  clearAllies() { this.allies.forEach((a) => { this.g.scene.remove(a.model.group); a.model.dispose(); }); this.allies = []; }
  cycleCommand() {
    const order: ('follow' | 'defend' | 'focus')[] = ['follow', 'defend', 'focus'];
    this.command = order[(order.indexOf(this.command) + 1) % 3];
    const g = this.g;
    if (this.command === 'defend') this.defendPos.copy(g.p.fs.pos);
    if (this.command === 'focus') {
      const t = (g.p.lock as Enemy | null) ?? this.soft ?? this.nearest(g.p.fs.pos, 400);
      this.focus = t;
      if (!t) { this.command = 'follow'; g.toast('Odak hedefi bulunamadı — Takip Et', 'warn'); return; }
    }
    const names = { follow: 'TAKİP ET', defend: 'ÜSSÜ SAVUN', focus: 'HEDEFE ODAKLAN' };
    g.toast('Takım komutu: ' + names[this.command], 'info');
    if (this.allies.length) say(this.allies[0].def.name, this.command === 'follow' ? 'Peşindeyim.' : this.command === 'defend' ? 'Bölgeyi tutuyorum.' : 'Hedef kilitlendi, odaklanıyorum.');
  }

  private updateAllies(dt: number) {
    const g = this.g; const p = g.p;
    const robot = p.form === 'robot';
    this.allies.forEach((a, idx) => {
      a.model.group.visible = a.down <= 0;
      if (a.down > 0) { a.down -= dt; if (a.down <= 0) { a.hp = a.maxHp; a.pos.copy(p.fs.pos).add(V(10, 6, 10)); } return; }
      a.form += ((robot ? 1 : 0) - a.form) * Math.min(1, dt * 1.6);
      const ft = Math.abs(a.form - (robot ? 1 : 0)) < 0.02 ? (robot ? 1 : 0) : a.form; a.model.setForm(ft);
      // hedef
      const range = this.command === 'defend' ? 130 : 260;
      const origin = this.command === 'defend' ? this.defendPos : p.fs.pos;
      if (this.command === 'focus' && this.focus && this.focus.alive) a.target = this.focus;
      else if (!a.target || !a.target.alive || a.target.pos.distanceTo(a.pos) > range + 80 || Math.random() < 0.01) a.target = this.nearest(origin, range, (e) => robot ? !e.def.flying || e.pos.y - a.pos.y < 60 : true);
      // hareket
      const side = idx === 0 ? -1 : 1;
      let goal = V();
      if (robot) {
        const fx = -Math.sin(p.yaw); const fz = -Math.cos(p.yaw);
        const base = this.command === 'defend' ? this.defendPos : p.fs.pos;
        goal.set(base.x + (-fz * 14 * side * -1) - fx * 12, 0, base.z + (fx * 14 * side * -1) - fz * 12);
        if (a.target && this.command !== 'follow') { const to = V(a.target.pos.x - goal.x, 0, a.target.pos.z - goal.z); const d = to.length(); if (d > 70) { to.normalize(); goal.addScaledVector(to, Math.min(30, d - 70)); } }
        const dx = goal.x - a.pos.x; const dz = goal.z - a.pos.z; const d = Math.hypot(dx, dz);
        const sp = Math.min(a.def.ground.speed * 1.1, d * 3);
        if (d > 3) { a.vel.x += ((dx / d) * sp - a.vel.x) * Math.min(1, dt * 6); a.vel.z += ((dz / d) * sp - a.vel.z) * Math.min(1, dt * 6); } else { a.vel.x *= 0.85; a.vel.z *= 0.85; }
        if (d > 160) { a.pos.x = p.fs.pos.x + 10; a.pos.z = p.fs.pos.z + 10; }
        a.pos.x += a.vel.x * dt; a.pos.z += a.vel.z * dt;
        const gy = g.uni.walkAt(a.pos.x, a.pos.z); const gyy = gy < -1e8 ? p.fs.pos.y : gy;
        g.uni.col.resolve(a.pos, 3, a.pos.y - a.model.halfH + 2, a.pos.y + 4);
        a.pos.y += (gyy + a.model.halfH - a.pos.y) * Math.min(1, dt * 12);
        const faceYaw = a.target ? Math.atan2(-(a.target.pos.x - a.pos.x), -(a.target.pos.z - a.pos.z)) : (Math.hypot(a.vel.x, a.vel.z) > 1 ? Math.atan2(-a.vel.x, -a.vel.z) : p.yaw);
        let dy = faceYaw - a.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2; a.yaw += clamp(dy, -6 * dt, 6 * dt);
        a.model.group.position.copy(a.pos); a.model.group.rotation.set(0, a.yaw, 0);
        a.model.walk(g.time * 8 + idx, Math.min(1, Math.hypot(a.vel.x, a.vel.z) / 10));
        a.model.setFlame(0, false);
      } else {
        const q = p.fs.quat;
        goal.set(side * 40, -6 + idx * 4, 38 + idx * 10).applyQuaternion(q).add(p.fs.pos);
        const to = goal.clone().sub(a.pos); const d = to.length();
        const want = Math.min(p.fs.vel.length() + d * 1.5, a.def.flight.maxSpeed * 1.5);
        a.vel.lerp(d > 0.5 ? to.normalize().multiplyScalar(want) : V(), Math.min(1, dt * 3));
        a.pos.addScaledVector(a.vel, dt);
        const gy = g.uni.groundAt(a.pos.x, a.pos.z); if (gy > -1e8 && a.pos.y < gy + 6) a.pos.y = gy + 6;
        const tq = a.target ? new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(a.pos, a.target.pos, V(0, 1, 0)).multiply(new THREE.Matrix4().makeRotationY(Math.PI))) : q;
        a.quat.slerp(tq, Math.min(1, dt * 2.5));
        a.model.group.position.copy(a.pos); a.model.group.quaternion.copy(a.quat);
        a.model.setFlame(Math.min(1, a.vel.length() / 200), true);
        a.yaw = Math.atan2(-a.vel.x, -a.vel.z);
        if (a.pos.distanceTo(p.fs.pos) > 700) a.pos.copy(goal);
      }
      a.model.spin(dt);
      // ateş
      a.fireCd -= dt;
      if (a.target && a.fireCd <= 0) {
        const dist = a.pos.distanceTo(a.target.pos);
        if (dist < (robot ? 150 : 500)) {
          const w = a.def.weapon; a.fireCd = Math.max(0.12, 1 / Math.min(w.rate, 5)) * (robot ? 1.2 : 1.5);
          const o = a.pos.clone(); o.y += robot ? 1.5 : 0;
          const dir = this.tmp.copy(a.target.pos).addScaledVector(a.target.vel, dist / 300).sub(o).normalize();
          dir.x += rand(-0.02, 0.02); dir.y += rand(-0.02, 0.02); dir.normalize();
          const kind = w.kind === 'lob' ? 'orb' : w.kind === 'projectile' && w.splash > 0 ? 'orb' : 'bolt';
          this.spawnProj({ kind, owner: 'p', pos: o, vel: dir.clone().multiplyScalar(300), dmg: Math.max(8, w.damage * 0.55) * (w.pellets > 1 ? 1 : 1), splash: w.splash > 0 ? w.splash * 0.6 : 0, color: w.color, life: 2, effect: w.effect === 'heal' ? 'none' : w.effect === 'push' ? 'none' : w.effect, rad: 1.5 });
          this.sfx('bolt', o, 300, 0.4);
        }
      }
      // yetenek
      a.abCd -= dt;
      if (a.abCd <= 0) {
        const near = this.enemies.filter((e) => e.alive && e.pos.distanceTo(a.pos) < 60).length;
        const id = a.def.ability.id;
        if (id === 'repairDrones' || id === 'teamBarrier' || id === 'energyShield') {
          if (p.hp < p.maxHp * 0.7 || near >= 3) { g.healPlayer(p.maxHp * 0.2); this.addZone('heal', a.pos.clone().setY(g.groundUnder(a.pos) + 0.5), 0, 4, 24, 0); g.toast(`${a.def.name}: ${a.def.ability.name}`, 'good'); say(a.def.name, 'Onarım ve koruma devrede!'); a.abCd = 16; audio.play('ability', 0.6); }
          else a.abCd = 2;
        } else if (near >= 2) {
          const t = a.target ?? this.nearest(a.pos, 100);
          if (t) { this.aoe(t.pos, 16, 70, 'p', id === 'hack' || id === 'magnetPull' || id === 'gravityWell' ? 'stun' : 'none'); g.fx.ring(t.pos.clone(), a.def.glow, 16, 0.5, false); say(a.def.name, a.def.ability.name + '!'); audio.play('ability', 0.6); }
          a.abCd = rand(12, 16);
        } else a.abCd = 2;
      }
    });
  }
}
