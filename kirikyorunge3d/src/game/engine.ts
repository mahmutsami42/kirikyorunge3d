import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { CAPA, ISLAND_BY_ID, MISSIONS } from '../data/world';
import { ROBOT_BY_ID } from '../data/robots';
import type { RobotDef } from '../data/types';
import { audio } from './audio';
import { Combat } from './combat';
import { Fx } from './fx';
import { Hud } from './hud';
import { Input } from './input';
import { FlightEnv, FlightInput, quatFromYawPitch, yawPitchFromQuat } from './flight';
import { stepFlight } from './flight';
import { Markers } from './markers';
import { MissionDirector } from './missions';
import { createPlayer, currentWeapon, airWeapon, disposePlayer, Player, resetPlayerStats, setUseUpgrades } from './player';
import { LaunchParams, patchUI, progress, say, setScreen, settings, toast as uiToast, ui, writeSave, newProgress, setProgress } from './store';
import { Universe } from './universe';
import { buildCockpit, buildViewmodel } from './models';
import { acquireLock, drillTick, fireMissile, slamImpact, startReload, updatePlayerWeapon, useAbility, useAirAbility } from './weapons';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export let activeGame: Game | null = null;

interface Trial {
  active: boolean; time: number; par: number; reward: number; name: string; markers: Markers; story: boolean;
}

export class Game {
  alive = true; running = false; paused = false;
  mode: 'story' | 'practice';
  launch: LaunchParams;
  renderer: THREE.WebGLRenderer;
  composer!: EffectComposer; bloom!: UnrealBloomPass; fpPass!: RenderPass;
  scene = new THREE.Scene(); fpScene = new THREE.Scene();
  cam = new THREE.PerspectiveCamera(80, 1, 0.4, 160000);
  fpCam = new THREE.PerspectiveCamera(80, 1, 0.05, 50);
  input: Input;
  fx: Fx;
  uni: Universe;
  world: Universe['main'];
  combat: Combat;
  missions: MissionDirector;
  hud: Hud;
  markers: Markers;
  trial!: Trial;
  p!: Player;
  cockpit: THREE.Group | null = null;
  viewmodel: THREE.Group | null = null;
  time = 0;
  camView = 0; camToggles = 0;
  waypoint: THREE.Vector3 | null = null;
  prompt = '';
  hazardMsg = '';
  locationName = '';
  atmNow = 1;
  dmgFlash = 0; fovBlend = 0;
  shakeAmt = 0; recoilKick = 0; vmKick = 0; timeScale = 1; slowT = 0;
  slipActive = false;
  aimHeld = false;
  over = false; deadT = 0;
  stats = { kills: 0, scrap: 0 };
  practice = { dmgMul: 1, hpMul: 1, agg: 1, god: false };
  checkpoint: { pos: THREE.Vector3; form: 'robot' | 'vehicle'; yaw: number } | null = null;
  gfxKey = '';
  camPos = V(); camQ = new THREE.Quaternion(); camInit = false; camBlendT = 0;
  bob = 0; stride = 0;
  private raf = 0; private last = 0; private musicT = 0;
  private cleanup: (() => void)[] = [];
  outpost = { active: false, done: false };
  trialGate: Markers | null = null;
  pendingSwap: string | null = null;
  fps = 60; fpsAcc = 0; fpsN = 0;
  muzzleSide = 1;
  suppressPause = false;
  ringsCourse = false;
  windV = V();

  constructor(canvas: HTMLCanvasElement, hudCanvas: HTMLCanvasElement, launch: LaunchParams) {
    this.launch = launch; this.mode = launch.mode;
    activeGame = this;
    (window as unknown as { __game?: Game }).__game = this;
    if (launch.opts) { this.practice.dmgMul = launch.opts.dmg; this.practice.hpMul = launch.opts.hp; this.practice.agg = launch.opts.agg; }
    setUseUpgrades(this.mode === 'story');
    if (this.mode === 'story') { if (!launch.resume) setProgress(newProgress()); }
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.05;
    this.renderer.autoClear = true;
    this.scene.fog = new THREE.FogExp2(0xc59a78, 0.0003);
    this.scene.background = new THREE.Color(0x000000);
    const island = this.mode === 'story' ? 'capa9' : launch.island;
    this.uni = new Universe(island, this.mode === 'story');
    this.scene.add(this.uni.root);
    this.world = this.uni.main;
    this.fx = new Fx(this.scene);
    this.markers = new Markers(this.scene);
    this.trial = { active: false, time: 0, par: 60, reward: 0, name: '', markers: new Markers(this.scene, 0xffb040), story: false };
    this.input = new Input(canvas);
    this.combat = new Combat(this);
    this.missions = new MissionDirector(this);
    this.hud = new Hud(hudCanvas, this);
    // birinci şahıs sahnesi ışıkları
    this.fpScene.add(new THREE.AmbientLight(0xaabbdd, 1.2)); const dl = new THREE.DirectionalLight(0xffffff, 2.2); dl.position.set(1, 2, 1); this.fpScene.add(dl);
    // oyuncu
    const robotId = this.mode === 'story' ? (progress.unlocked.includes(progress.robot) ? progress.robot : 'kivilcim') : launch.robot;
    this.setupPlayer(ROBOT_BY_ID[robotId]);
    // takım
    const squad = this.mode === 'story' ? progress.squad.filter((s) => progress.unlocked.includes(s)).slice(0, 2) : launch.squad.slice(0, 2);
    squad.forEach((id, i) => { if (ROBOT_BY_ID[id] && id !== robotId) this.combat.addAlly(ROBOT_BY_ID[id], i); });
    this.setupGraphics();
    this.bindEvents(canvas);
    this.startScenario();
    this.running = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  // ------------------------------------------------------------------ kurulum
  setupPlayer(def: RobotDef, keep?: { pos: THREE.Vector3; form: 'robot' | 'vehicle'; yaw: number }) {
    if (this.p) { this.scene.remove(this.p.model.group); disposePlayer(this.p); }
    this.p = createPlayer(def);
    this.scene.add(this.p.model.group);
    if (this.cockpit) this.fpScene.remove(this.cockpit); if (this.viewmodel) this.fpScene.remove(this.viewmodel);
    this.cockpit = buildCockpit(def); this.fpScene.add(this.cockpit);
    this.viewmodel = buildViewmodel(def); this.fpScene.add(this.viewmodel);
    if (keep) this.placePlayer(keep.pos, keep.form, keep.yaw);
  }

  setupGraphics() {
    const c = this.renderer.domElement;
    const w = c.clientWidth || window.innerWidth; const h = c.clientHeight || window.innerHeight;
    const q = settings.quality;
    const base = q === 'dusuk' ? 0.7 : q === 'orta' ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    const pr = Math.max(0.5, base * settings.resScale);
    this.renderer.setPixelRatio(pr); this.renderer.setSize(w, h, false);
    if (this.composer) this.composer.dispose();
    const rt = new THREE.WebGLRenderTarget(w * pr, h * pr, { type: THREE.HalfFloatType, samples: q === 'dusuk' ? 0 : 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.setPixelRatio(pr); this.composer.setSize(w, h);
    this.composer.addPass(new RenderPass(this.scene, this.cam));
    this.fpPass = new RenderPass(this.fpScene, this.fpCam); this.fpPass.clear = false; this.fpPass.clearDepth = true;
    this.composer.addPass(this.fpPass);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.5, 0.65, 0.85);
    this.bloom.enabled = settings.bloom && q !== 'dusuk';
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.fpCam.aspect = w / h; this.fpCam.updateProjectionMatrix();
    this.hud.resize();
    this.fx.setScale(h * pr / pr, this.cam.fov);
    this.gfxKey = `${settings.quality}|${settings.bloom}|${settings.resScale}`;
  }

  bindEvents(canvas: HTMLCanvasElement) {
    const onResize = () => this.setupGraphics();
    window.addEventListener('resize', onResize);
    const onLock = () => {
      const locked = document.pointerLockElement === canvas;
      patchUI({ locked });
      this.input.enabled = true;
      if (!locked && ui.screen === 'game' && !this.suppressPause && this.alive) setScreen('pause');
    };
    document.addEventListener('pointerlockchange', onLock);
    const onKey = (e: KeyboardEvent) => {
      if (ui.screen !== 'game') return;
      if (e.code === 'Tab') { e.preventDefault(); this.openMap(); }
    };
    window.addEventListener('keydown', onKey);
    this.cleanup.push(() => { window.removeEventListener('resize', onResize); document.removeEventListener('pointerlockchange', onLock); window.removeEventListener('keydown', onKey); });
  }

  lock() { try { const r = this.renderer.domElement.requestPointerLock() as unknown; if (r && typeof (r as Promise<void>).catch === 'function') (r as Promise<void>).catch(() => undefined); } catch { /* yoksay */ } }
  unlock() { this.suppressPause = true; try { document.exitPointerLock(); } catch { /* yoksay */ } setTimeout(() => (this.suppressPause = false), 200); }

  openMap() {
    this.unlock(); setScreen(this.mode === 'story' ? 'map' : 'panel');
  }
  openHangar() { this.unlock(); setScreen('hangar'); }

  startScenario() {
    const w = this.world;
    if (this.mode === 'story') {
      audio.setMusic('explore');
      if (progress.sliceDone || progress.mission >= MISSIONS.length) {
        // serbest keşif: son kontrol noktası Neris
        const neris = this.uni.islands[1];
        const pos = neris ? neris.pad.clone() : w.pad.clone();
        const gy = (neris ?? w).height(pos.x, pos.z); pos.y = gy + 3.2;
        this.placePlayer(pos, 'vehicle', 0);
        patchUI({ objective: 'Serbest keşif: isteğe bağlı görevleri tamamla', objectiveHint: 'F ile hangarda robot değiştir; Çapa-9\'a dönüp depoları ve karakolu keşfet.', missionName: 'Serbest Keşif' });
        this.setupActivities();
        return;
      }
      const m = MISSIONS[progress.mission]; const stepIdx = progress.step;
      let cp = m.steps[stepIdx]?.checkpoint; for (let i = stepIdx; i >= 0 && !cp; i--) cp = m.steps[i].checkpoint;
      const pos = cp ? V(...cp.pos) : w.pad.clone();
      this.placePlayer(pos, cp ? cp.form : 'vehicle', cp?.yaw ?? 0);
      this.checkpoint = { pos: pos.clone(), form: cp ? cp.form : 'vehicle', yaw: cp?.yaw ?? 0 };
      this.missions.start(progress.mission, stepIdx);
      this.setupActivities();
    } else {
      const pos = w.pad.clone(); const gy = w.height(pos.x, pos.z); pos.y = gy + 3.2;
      this.placePlayer(pos, 'vehicle', 0);
      patchUI({ objective: 'Serbest Pratik — Tab: pratik paneli (düşman çağır, robot değiştir, halka parkuru)', objectiveHint: 'E dönüşüm · C kamera · Shift takviye/atılım', missionName: ISLAND_BY_ID[this.launch.island].name });
      audio.setMusic('explore');
      this.practiceSpawn('dummies');
    }
  }

  setupActivities() {
    if (this.mode !== 'story') return;
    if (this.world.def.id === 'capa9') {
      this.trialGate = new Markers(this.scene, 0xffb040);
      const g = V(CAPA.trial[0], 70, CAPA.trial[2]); this.trialGate.set([g], 45);
    }
  }

  placePlayer(pos: THREE.Vector3, form: 'robot' | 'vehicle', yaw: number) {
    const p = this.p; const fs = p.fs;
    p.form = form; p.formT = form === 'robot' ? 1 : 0; p.model.setForm(p.formT);
    p.yaw = yaw; p.pitch = 0; p.rv.set(0, 0, 0);
    fs.vel.set(0, 0, 0); fs.slip.set(0, 0, 0); fs.quat.copy(quatFromYawPitch(yaw, 0));
    const gy = this.uni.walkAt(pos.x, pos.z);
    fs.pos.copy(pos);
    if (form === 'robot') { fs.pos.y = (gy > -1e8 ? Math.max(gy, pos.y - 3) : pos.y) + p.model.halfH; p.onGround = true; }
    else { const g2 = this.uni.groundAt(pos.x, pos.z); fs.pos.y = Math.max(pos.y, (g2 > -1e8 ? g2 : -1e9) + 3.1); fs.grounded = pos.y < (g2 > -1e8 ? g2 : -1e9) + 6; fs.throttle = 0.35; p.onGround = true; }
    resetPlayerStats(p); p.invuln = 1.5;
    this.camInit = false;
  }

  // ------------------------------------------------------------------ yardımcılar (diğer modüller için)
  toast(text: string, kind: 'info' | 'good' | 'warn' = 'info') { uiToast(text, kind); }
  shake(a: number) { this.shakeAmt = Math.max(this.shakeAmt, a); }
  slowmo(d: number) { this.slowT = d; }
  recoil(k: number) { this.recoilKick += k * 0.012; this.vmKick = Math.min(1.2, this.vmKick + k); }
  canAct() { return !this.over && this.p.transT < 0.7; }
  robotName(id: string) { return ROBOT_BY_ID[id]?.name ?? id; }
  progressKills() { if (this.mode === 'story') progress.kills++; }
  addScrap(n: number) { if (this.mode === 'story') progress.scrap += n; else this.stats.scrap += n; }
  refreshSave() { if (this.mode === 'story') writeSave('otomatik', 'Otomatik Kayıt'); }
  groundUnder(p: THREE.Vector3) { return this.uni.groundAt(p.x, p.z); }
  curWeaponSpeed() { const w = currentWeapon(this.p); if (w.kind === 'hitscan' || w.kind === 'chain' || w.kind === 'charge') return 3000; return this.p.form === 'vehicle' ? airWeapon(w).speed : w.speed; }
  healPlayer(n: number) { this.p.hp = Math.min(this.p.maxHp, this.p.hp + n); }
  healPlayerNear(n: number) { this.healPlayer(n * 0.5); for (const a of this.combat.allies) if (a.down <= 0) a.hp = Math.min(a.maxHp, a.hp + n * 2); }
  showResult(title: string, lines: string[]) { this.unlock(); patchUI({ result: { title, lines } }); setScreen('result'); }
  openChoice(c: NonNullable<typeof ui.choice>) { this.unlock(); patchUI({ choice: c }); }
  closeChoice() { patchUI({ choice: null }); }
  getAbs() { const m = ISLAND_BY_ID[this.world.def.id].mapPos; return V(m[0], m[1], m[2]).add(this.p.fs.pos); }

  breakBarrier(id: string) {
    const b = this.world.barriers.find((x) => x.id === id); if (!b || !b.obst.alive) return;
    b.obst.alive = false; this.world.group.remove(b.mesh);
    this.fx.explosion(b.pos.clone(), 2.2, 0xc08a50); this.fx.puff(b.pos, 12, 10, 0x8a7a68, 10); this.shake(0.8); audio.play('bigExplode', 0.8);
    this.toast('Zayıf bariyer yıkıldı!', 'good');
  }

  aimOrigin() { return this.p.form === 'vehicle' ? this.p.fs.pos : this.cam.position; }
  private _ad = V();
  aimDir() {
    if (this.p.form === 'vehicle') return this._ad.set(0, 0, -1).applyQuaternion(this.p.fs.quat);
    return this._ad.set(0, 0, -1).applyQuaternion(this.cam.quaternion);
  }
  private _mp = V();
  muzzlePos() {
    const p = this.p; const m = p.model;
    if (p.form === 'vehicle') {
      this.muzzleSide = -this.muzzleSide;
      if (this.camView === 0) return this._mp.set(this.muzzleSide * 1.5, -0.7, -5).applyQuaternion(p.fs.quat).add(p.fs.pos);
      m.group.updateMatrixWorld(true); return m.muzzleVeh.getWorldPosition(this._mp).add(V(this.muzzleSide * 1.2, 0, 0).applyQuaternion(p.fs.quat));
    }
    if (this.camView === 0) {
      const f = this.aimDir(); const r = V(1, 0, 0).applyQuaternion(this.cam.quaternion); const u = V(0, 1, 0).applyQuaternion(this.cam.quaternion);
      return this._mp.copy(this.cam.position).addScaledVector(r, 0.7).addScaledVector(u, -0.45).addScaledVector(f, 1.6);
    }
    m.group.updateMatrixWorld(true); return m.muzzleRobot.getWorldPosition(this._mp);
  }

  // ------------------------------------------------------------------ hasar / ölüm
  damagePlayer(amount: number, from?: THREE.Vector3) {
    const p = this.p;
    if (p.invuln > 0 || this.over || this.practice.god) return;
    let d = amount;
    if (this.combat.teamBarrierAt(p.fs.pos)) d *= 0.5;
    p.lastDamageAt = this.time; p.shieldDelay = 4;
    const s = Math.min(p.shield, d); p.shield -= s; d -= s; p.hp -= d;
    this.dmgFlash = Math.min(1, this.dmgFlash + (d > 0 ? 0.5 : 0.18)); this.shake(Math.min(1, 0.2 + amount * 0.012));
    if (from) this.hud.addIndicator(from);
    audio.play(d > 0 ? 'crash' : 'shield', 0.5); this.input.rumble(clamp(amount / 40, 0.2, 1), 140);
    if (p.hp <= 0) this.die();
  }

  die() {
    if (this.over) return;
    this.over = true; this.deadT = 0; const p = this.p;
    this.fx.explosion(p.fs.pos.clone(), 3, 0xff6a30); audio.play('bigExplode', 1);
    p.model.group.visible = false; this.shake(2);
    if (this.mode === 'story') { setTimeout(() => { if (this.alive) { this.unlock(); setScreen('dead'); } }, 1400); }
    else setTimeout(() => { if (this.alive) this.respawnPractice(); }, 1600);
  }

  respawnPractice() {
    const w = this.world; const pos = w.pad.clone(); pos.y = w.height(pos.x, pos.z) + 3.2;
    this.over = false; this.placePlayer(pos, 'vehicle', 0); this.p.model.group.visible = true; toast0('Yeniden doğdun — pratik devam ediyor');
  }

  respawnStory() {
    this.over = false; this.p.model.group.visible = true;
    const cp = this.checkpoint;
    if (cp) this.placePlayer(cp.pos, cp.form, cp.yaw); else this.placePlayer(this.world.pad.clone(), 'vehicle', 0);
    this.missions.restartFromCheckpoint();
    // robot-adımları için doğru form
    patchUI({ screen: 'game' }); this.lock();
  }

  // ------------------------------------------------------------------ pratik araçları
  practiceSpawn(kind: string) {
    const p = this.p; const fwd = this.aimDir().clone().setY(0).normalize();
    const c = p.fs.pos.clone().addScaledVector(fwd, 110);
    const gy = this.uni.walkAt(c.x, c.z); if (gy > -1e8) c.y = gy; else c.y = p.fs.pos.y;
    const air = V(p.fs.pos.x, p.fs.pos.y + 20, p.fs.pos.z).addScaledVector(this.aimDir(), 500);
    const cm = this.combat;
    const tag = kind === 'dummies' ? 'dummyPrac' : 'practice';
    switch (kind) {
      case 'squad': cm.spawnGroup([{ type: 'rusher', count: 4 }, { type: 'trooper', count: 8 }, { type: 'shield', count: 2 }, { type: 'suppressor', count: 1 }, { type: 'repair', count: 1 }], c, tag); break;
      case 'swarm': cm.spawnGroup([{ type: 'kamikaze', count: 10 }, { type: 'rusher', count: 8 }, { type: 'drone', count: 6 }], c, tag); break;
      case 'elite': cm.spawnGroup([{ type: 'elite', count: 1 }, { type: 'trooper', count: 6 }, { type: 'shield', count: 2 }], c, tag); break;
      case 'boss': cm.spawnGroup([{ type: 'boss', count: 1, spread: 40 }], c, tag); break;
      case 'air': cm.spawnGroup([{ type: 'fighter', count: 6 }, { type: 'bomber', count: 2 }], air, tag); break;
      case 'drones': cm.spawnGroup([{ type: 'drone', count: 8 }], c, tag); break;
      case 'turrets': cm.spawnGroup([{ type: 'turret', count: 3, spread: 30 }, { type: 'trooper', count: 3 }], c, tag); break;
      case 'dummies': for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.35; const pos = p.fs.pos.clone().addScaledVector(fwd.clone().applyAxisAngle(V(0, 1, 0), a), 60 + i * 12); const gy2 = this.uni.walkAt(pos.x, pos.z); pos.y = (gy2 > -1e8 ? gy2 : p.fs.pos.y) + 3; cm.pending.push({ t: 0.1 * i, type: 'dummy', pos, tag: 'dummyPrac' }); } break;
      case 'airdummies': for (let i = 0; i < 6; i++) { const pos = air.clone().add(V((i - 3) * 90, (i % 2) * 60, i * 60)); cm.pending.push({ t: 0.1 * i, type: 'drone', pos, tag: 'dummyAir' }); } break;
    }
    audio.play('ok', 0.6);
  }
  practiceClear() { this.combat.clearAll(); this.trial.active = false; this.trial.markers.clear(); this.toast('Alan temizlendi', 'info'); }
  practiceRings() {
    const p = this.p; const f = this.aimDir().clone(); const pts: THREE.Vector3[] = []; const base = p.fs.pos.clone().addScaledVector(f, 200); base.y = Math.max(base.y, this.groundUnder(base) + 80);
    let dir = f.clone().setY(0).normalize(); const pos = base.clone();
    for (let i = 0; i < 10; i++) { dir.applyAxisAngle(V(0, 1, 0), (Math.random() - 0.5) * 0.9); pos.addScaledVector(dir, 220); const gy = this.groundUnder(pos); pos.y = clamp(pos.y + (Math.random() - 0.5) * 110, (gy > -1e8 ? gy : p.fs.pos.y) + 60, (gy > -1e8 ? gy : p.fs.pos.y) + 300); pts.push(pos.clone()); }
    this.startTrial(pts, 60, 0, 'Halka Parkuru', false);
  }
  startTrial(points: THREE.Vector3[], par: number, reward: number, name: string, story: boolean) {
    const t = this.trial; t.active = true; t.time = 0; t.par = par; t.reward = reward; t.name = name; t.story = story; t.markers.set(points, 42);
    this.toast(`${name} başladı! ${points.length} halka — hedef süre ${par} sn`, 'good'); audio.play('lock', 0.8);
  }

  swapRobot(id: string) {
    const def = ROBOT_BY_ID[id]; if (!def) return;
    if (this.mode === 'story' && !progress.unlocked.includes(id)) return;
    const p = this.p;
    const keep = { pos: p.fs.pos.clone(), form: p.form, yaw: p.form === 'robot' ? p.yaw : yawPitchFromQuat(p.fs.quat).yaw };
    const vel = p.fs.vel.clone();
    this.setupPlayer(def, keep);
    this.p.fs.vel.copy(vel);
    if (this.mode === 'story') progress.robot = id;
    this.p.model.group.visible = true;
    this.toast(`${def.name} seçildi`, 'good'); audio.play('transform', 0.8);
  }
  setSquad(ids: string[]) {
    this.combat.clearAllies();
    ids.slice(0, 2).forEach((id, i) => { if (ROBOT_BY_ID[id] && id !== this.p.def.id) this.combat.addAlly(ROBOT_BY_ID[id], i); });
    if (this.mode === 'story') progress.squad = ids.slice(0, 2);
  }

  // ------------------------------------------------------------------ ana döngü
  frame = (now: number) => {
    if (!this.alive) return;
    this.raf = requestAnimationFrame(this.frame);
    const rawDt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    this.fpsAcc += rawDt; this.fpsN++; if (this.fpsAcc > 0.5) { this.fps = this.fpsN / this.fpsAcc; this.fpsAcc = 0; this.fpsN = 0; }
    this.input.poll();
    const simulate = ui.screen === 'game' && !ui.choice;
    if (this.slowT > 0) { this.slowT -= rawDt; this.timeScale = 0.35; } else this.timeScale = 1;
    const dt = rawDt * this.timeScale;
    if (simulate) this.update(dt);
    else { audio.engineUpdate(false, 0, false, 1); }
    this.render(dt, simulate);
    this.input.endFrame();
    const key = `${settings.quality}|${settings.bloom}|${settings.resScale}`;
    if (key !== this.gfxKey) this.setupGraphics();
  };

  render(dt: number, simulate: boolean) {
    this.cam.fov = this.targetFov(dt);
    this.cam.updateProjectionMatrix();
    this.fpCam.fov = this.cam.fov; this.fpCam.updateProjectionMatrix();
    this.fx.setScale(this.renderer.domElement.height / this.renderer.getPixelRatio(), this.cam.fov);
    const p = this.p; const fpv = this.camView === 0 && p.transT <= 0 && !this.over;
    if (this.cockpit) this.cockpit.visible = fpv && p.form === 'vehicle';
    if (this.viewmodel) this.viewmodel.visible = fpv && p.form === 'robot';
    this.fpPass.enabled = fpv;
    this.hud.draw(simulate ? dt : 0);
    this.composer.render(dt);
  }

  private fovCur = 80;
  targetFov(dt: number) {
    const p = this.p; let t = settings.fov;
    if (p.form === 'vehicle') { const sp = p.fs.vel.length() / (p.def.flight.maxSpeed * p.def.flight.boostMult); t += sp * 10 + (p.fs.boosting ? 8 : 0) + p.fs.slipstream * 16; }
    else if (this.aimHeld) t *= p.def.weapon.kind === 'charge' ? 0.32 : p.def.weapon.kind === 'hitscan' ? 0.5 : 0.72;
    this.fovCur += (t - this.fovCur) * Math.min(1, dt * 9 + 0.02);
    return this.fovCur;
  }

  // ------------------------------------------------------------------ güncelleme
  update(dt: number) {
    const p = this.p; const inp = this.input;
    this.time += dt; progress.playTime += this.mode === 'story' ? dt : 0;
    this.dmgFlash = Math.max(0, this.dmgFlash - dt * 1.4);
    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 2.4); this.recoilKick *= Math.exp(-dt * 9); this.vmKick *= Math.exp(-dt * 12);
    if (p.invuln > 0) p.invuln -= dt;
    if (!this.over) {
      // evrensel tuşlar
      if (inp.pressed('transform')) this.transform();
      if (inp.pressed('camera')) { this.camView = 1 - this.camView; this.camToggles++; audio.play('ui', 0.5); this.camInit = false; }
      if (inp.pressed('squad')) { if (this.combat.allies.length) this.combat.cycleCommand(); else this.toast('Takım üyesi yok — hangardan seçebilirsin', 'info'); }
      if (this.mode === 'story' && p.hp > 0) { /* görev tuşları */ }
      this.handleInteract();
      if (p.form === 'vehicle') this.updateVehicle(dt); else this.updateRobot(dt);
      // zırh / kalkan yenilenmesi
      if (this.time - p.lastDamageAt > 4) p.shield = Math.min(p.maxShield, p.shield + p.maxShield * 0.18 * dt);
      if (p.abilityCd > 0) p.abilityCd -= dt; if (p.airCd > 0) p.airCd -= dt; if (p.dashCd > 0) p.dashCd -= dt; if (p.missileCd > 0) p.missileCd -= dt;
      if (p.missileRegen > 0) { p.missileRegen -= dt; if (p.missileRegen <= 0) { if (p.missiles < p.def.flight.missiles) { p.missiles++; if (p.missiles < p.def.flight.missiles) p.missileRegen = 6; } } }
      if (p.droneT > 0) p.droneT -= dt; if (p.repairT > 0) p.repairT -= dt; if (p.hover > 0) p.hover -= dt;
      if (p.transT > 0) p.transT -= dt;
      // dönüşüm ilerlemesi
      const tgt = p.form === 'robot' ? 1 : 0; const dir = Math.sign(tgt - p.formT);
      if (dir !== 0) { p.formT += dir * dt / 1.05; if ((dir > 0 && p.formT > tgt) || (dir < 0 && p.formT < tgt)) p.formT = tgt; }
      this.updateModel(dt);
      updatePlayerWeapon(this, dt);
    }
    this.uni.update(dt, this.time, this.cam.position, p.fs.pos);
    this.atmNow = this.uni.atm;
    this.combat.update(dt);
    this.missions.update(dt);
    this.markers.update(this.time); this.trial.markers.update(this.time); this.trialGate?.update(this.time);
    this.updateActivities(dt);
    this.updateCamera(dt);
    this.updateAudio(dt);
    this.fx.update(dt, this.cam.quaternion);
    if (this.mode === 'story' && !this.checkpoint && this.missions.step?.checkpoint) { const c = this.missions.step.checkpoint; this.checkpoint = { pos: V(...c.pos), form: c.form, yaw: c.yaw ?? 0 }; }
    this.updateCheckpoint();
  }

  private updateCheckpoint() {
    const s = this.missions.step; if (s?.checkpoint && this.missions.cpStep === this.missions.stepIdx) {
      const c = s.checkpoint; if (!this.checkpoint || !this.checkpoint.pos.equals(V(...c.pos))) this.checkpoint = { pos: V(...c.pos), form: c.form, yaw: c.yaw ?? 0 };
    }
  }

  // ------------------------------------------------------------------ etkileşim
  findInteract(): { kind: 'cache' | 'pedestal' | 'hangar' | 'trial'; ref?: unknown; label: string } | null {
    const p = this.p; const pos = p.fs.pos;
    if (this.mode === 'story' || true) {
      for (const isl of this.uni.islands) {
        for (const c of isl.caches) if (!c.taken && c.pos.distanceTo(pos) < 16) return { kind: 'cache', ref: c, label: 'F — Gizli depoyu aç' };
      }
    }
    const s = this.missions.step;
    if (s?.kind === 'interact' && pos.distanceTo(this.missions.centerOf(s)) < (s.radius ?? 12) + 8) return { kind: 'pedestal', label: 'F — Çapa Dişlisi\'ni al' };
    for (const isl of this.uni.islands) {
      if (Math.hypot(pos.x - isl.pad.x, pos.z - isl.pad.z) < 80 && (p.fs.grounded || (p.form === 'robot' && p.onGround)) && pos.y - (isl.height(pos.x, pos.z)) < 12) return { kind: 'hangar', label: 'F — Hangar: robot seç, yükselt, kaydet' };
    }
    return null;
  }

  handleInteract() {
    const hit = this.findInteract(); const p = this.p;
    this.prompt = hit ? hit.label : '';
    if (p.form === 'robot' && this.canAct() && this.p.def.weapon && false) void 0;
    if (this.input.pressed('interact')) {
      if (hit) {
        if (hit.kind === 'cache') this.collectCache(hit.ref as { id: string; pos: THREE.Vector3; mesh: THREE.Object3D; taken: boolean });
        else if (hit.kind === 'pedestal') this.missions.tryInteract();
        else if (hit.kind === 'hangar') this.openHangar();
      } else if (p.form === 'vehicle') acquireLock(this);
    }
    if (p.form === 'robot' && this.input.pressed('reload')) startReload(this);
  }

  collectCache(c: { id: string; pos: THREE.Vector3; mesh: THREE.Object3D; taken: boolean }) {
    c.taken = true; this.uni.islands.forEach((i) => i.group.remove(c.mesh));
    const amt = 60 + Math.floor(Math.random() * 60); this.addScrap(amt);
    if (this.mode === 'story') { progress.caches.push(c.id); this.refreshSave(); }
    this.fx.explosion(c.pos.clone().setY(c.pos.y + 3), 1, 0xffd060);
    this.toast(`Gizli depo açıldı: +${amt} hurda`, 'good'); audio.play('pickup', 1);
  }

  // ------------------------------------------------------------------ dönüşüm
  transform() {
    const p = this.p; const fs = p.fs;
    if (this.over || p.transT > 0.55) return;
    const toRobot = p.form === 'vehicle';
    if (toRobot) {
      if (this.uni.atm < 0.12 && fs.pos.y > -1e8) { this.toast('Robot formu yalnızca ada atmosfer alanında kullanılabilir', 'warn'); audio.play('warn', 0.5); return; }
      const ypr = yawPitchFromQuat(fs.quat);
      p.yaw = ypr.yaw; p.pitch = clamp(ypr.pitch * 0.4, -0.5, 0.5);
      const h = V(fs.vel.x + fs.slip.x, 0, fs.vel.z + fs.slip.z); const hs = h.length(); if (hs > 55) h.multiplyScalar(55 / hs);
      p.rv.set(h.x, clamp(fs.vel.y + fs.slip.y, -40, 40), h.z);
      const gy = this.uni.walkAt(fs.pos.x, fs.pos.z);
      p.onGround = fs.grounded || (gy > -1e8 && fs.pos.y - p.model.halfH <= gy + 0.5);
      if (p.onGround) { p.rv.set(0, 0, 0); if (gy > -1e8) fs.pos.y = gy + p.model.halfH; }
      p.form = 'robot'; p.jetFuel = Math.max(p.jetFuel, p.def.ground.jet * p.mult.jet * 0.5);
      this.slipActive = false;
    } else {
      p.form = 'vehicle';
      const f = V(-Math.sin(p.yaw), 0, -Math.cos(p.yaw));
      fs.quat.copy(quatFromYawPitch(p.yaw, p.onGround ? 0 : clamp(p.pitch * 0.5, -0.4, 0.4)));
      const g2 = this.uni.groundAt(fs.pos.x, fs.pos.z);
      if (p.onGround) {
        fs.vel.set(0, 0, 0); fs.slip.set(0, 0, 0); fs.pos.y = Math.max(fs.pos.y - p.model.halfH + 3.2, g2 > -1e8 ? g2 + 3.2 : fs.pos.y); fs.grounded = true; fs.throttle = 0.3;
      } else {
        const hs = Math.hypot(p.rv.x, p.rv.z);
        fs.vel.copy(f).multiplyScalar(Math.max(hs * 1.3, p.def.flight.maxSpeed * 0.4)); fs.vel.y += p.rv.y * 0.5; fs.slip.set(0, 0, 0); fs.throttle = 0.5; fs.grounded = false;
      }
      p.slam = 'none'; p.drillT = 0; p.hover = 0;
    }
    p.transT = 1.0; this.camInit = false;
    audio.play('transform', 1);
    // mekanik kıvılcımlar
    const base = fs.pos.clone();
    for (let i = 0; i < 6; i++) this.fx.spark(base.clone().add(V((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 8)), 5, 0xffd080, 22, 0.5);
    this.fx.ring(base, p.def.glow, 12, 0.6, false);
    this.input.rumble(0.5, 200);
  }

  // ------------------------------------------------------------------ uçak
  updateVehicle(dt: number) {
    const p = this.p; const fs = p.fs; const inp = this.input; const prof = p.def.flight;
    const m = inp.takeMouse(); const sens = 0.0021 * settings.mouseSens;
    const inv = settings.invertY ? -1 : 1;
    fs.pendYaw += m.x * sens; fs.pendPitch += -m.y * sens * inv;
    const prm = { ...prof, turn: prof.turn * p.mult.turn, accel: prof.accel * (1 + (p.mult.turn - 1)) };
    // boost girişi
    let boostIn = inp.isDown('boost');
    if (settings.toggleBoost) { if (inp.pressed('boost')) p.boostToggle = !p.boostToggle; boostIn = p.boostToggle; if (fs.boost <= 0) p.boostToggle = false; }
    const finp: FlightInput = {
      pitchKey: 0, yawKey: inp.lx,
      roll: inp.axis('left', 'right') + inp.ax * (inp.usingPad ? 1 : 0),
      throttleAxis: inp.axis('back', 'forward') + inp.ay, brake: inp.isDown('back'),
      strafe: inp.axis('strafeL', 'strafeR'), vertical: inp.axis('down', 'up'), boost: boostIn && this.canAct(),
    };
    finp.pitchKey = -inp.ly * inv;
    // arrows
    if (inp.key('ArrowUp')) finp.pitchKey += 1; if (inp.key('ArrowDown')) finp.pitchKey -= 1; if (inp.key('ArrowLeft')) finp.yawKey -= 1; if (inp.key('ArrowRight')) finp.yawKey += 1;
    // atmosfer, rüzgâr, kıvrım hattı
    const atm = this.uni.atm;
    const storm = this.uni.storm;
    this.windV.set(Math.sin(this.time * 0.7 + fs.pos.z * 0.01) * 12 * storm, Math.sin(this.time * 1.1) * 7 * storm, Math.cos(this.time * 0.5 + fs.pos.x * 0.01) * 12 * storm);
    let speedMul = 1;
    if (this.slipActive) {
      const rt = this.uni.route;
      if (!rt || fs.pos.z < rt.slipstream.z1 || inp.isDown('back')) { this.slipActive = false; if (rt && fs.pos.z < rt.slipstream.z1) this.toast('Kıvrım Hattı\'ndan çıkıldı', 'info'); }
      else { speedMul = 3.6; fs.throttle = 1; }
    }
    const env: FlightEnv = {
      atm, ground: (x, z) => this.uni.groundAt(x, z), speedMul, wind: this.windV, assist: settings.stabilization, advanced: settings.advancedHandling,
      turnMul: p.mult.turn, boostEff: p.mult.boostEff,
    };
    const prevBoost = fs.boosting;
    const ev = stepFlight(fs, prm, finp, env, dt, 3);
    if (fs.boosting && !prevBoost) { audio.play('boost', 0.8); this.shake(0.3); }
    if (fs.boost < 20 && fs.boosting && Math.floor(this.time * 6) !== Math.floor((this.time - dt) * 6)) audio.play('lowBoost', 0.4);
    if (ev.touchdown) { audio.play('land', 0.8); this.fx.puff(fs.pos.clone().setY(fs.pos.y - 3), 6, 6, 0x6a6258, 8); }
    if (ev.crash > 0) { const dmg = Math.min(p.maxHp * 0.5, ev.crash * 0.9); this.damagePlayer(dmg); audio.play('crash', 1); this.fx.explosion(fs.pos.clone().setY(fs.pos.y - 2), 0.8); this.shake(1); }
    if (ev.scrape && Math.random() < 0.4) this.fx.spark(fs.pos.clone().setY(fs.pos.y - 3), 4, 0xffc060, 25, 0.4);
    // engeller
    const r = this.uni.col.resolve(fs.pos, 5, fs.pos.y - 3.5, fs.pos.y + 3);
    if (r.hit) { const sp = fs.vel.length(); if (sp > 25) { this.damagePlayer(Math.min(60, sp * 0.18)); audio.play('crash', 0.8); this.shake(0.8); this.fx.spark(fs.pos, 8, 0xffc060, 30, 0.5); } fs.vel.multiplyScalar(0.4); fs.slip.multiplyScalar(0.4); }
    // enkaz
    const rt = this.uni.route;
    if (rt) {
      for (const d of rt.debris) {
        if (!d.alive) continue;
        const dd = d.pos.distanceTo(fs.pos);
        if (dd < d.r + 5) { rt.hideDebris(d.idx); this.damagePlayer(10 + fs.vel.length() * 0.1); this.fx.explosion(d.pos.clone(), 1.2, 0xc08a50); audio.play('crash', 0.8); this.shake(0.8); fs.vel.multiplyScalar(0.7); }
        else if (dd < 1200) { for (const pr of this.combat.projs) { if (pr.active && pr.owner === 'p' && pr.pos.distanceTo(d.pos) < d.r + 3) { rt.hideDebris(d.idx); this.fx.explosion(d.pos.clone(), 1, 0xc08a50); this.addScrap(4); pr.life = 0; break; } } }
      }
    }
    // dönüş yatışı (barrel roll)
    if (p.barrelT > 0) { p.barrelT -= dt; fs.quat.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), p.barrelDir * (Math.PI * 2 / 0.6) * dt)); }
    // yetenek / füze
    if (this.canAct()) {
      if (inp.pressed('ability')) useAirAbility(this);
      if (inp.pressed('aim')) fireMissile(this);
    }
    // yarı otomatik: motor alevleri
    const power = fs.boosting ? 1.5 : 0.25 + Math.max(0, fs.throttle) * 0.75 + fs.slipstream * 0.5;
    p.model.setFlame(power, p.formT < 0.3);
    if (fs.boosting || fs.slipstream > 0.3) {
      p.model.group.updateMatrixWorld(true);
      for (const a of p.model.engineAnchors) {
        const w = a.clone().applyMatrix4(p.model.group.matrixWorld);
        const back = V(0, 0, 1).applyQuaternion(fs.quat).multiplyScalar(60 + Math.random() * 30);
        this.fx.add.emit(w.x, w.y, w.z, back.x + fs.vel.x * 0.2, back.y, back.z + fs.vel.z * 0.2, 0.35, 3.2, 1, 0.6 + Math.random() * 0.3, 0.2, 0.7, 0.5, 0, 0);
      }
    }
    if (this.slipActive) {
      const f = V(0, 0, -1).applyQuaternion(fs.quat);
      for (let i = 0; i < 5; i++) { const a = Math.random() * 6.28; const rr = 25 + Math.random() * 50; const q = fs.pos.clone().addScaledVector(f, 160 + Math.random() * 120).add(V(Math.cos(a) * rr, Math.sin(a) * rr, 0).applyQuaternion(fs.quat)); this.fx.add.emit(q.x, q.y, q.z, -f.x * 500, -f.y * 500, -f.z * 500, 0.35, 2, 0.6, 0.85, 1, 0.8, 0, 0, 0); }
    }
    // uzay: yaklaşan uyarı yok. Rota dışı uçuş notu
    this.hazardMsg = storm > 0.35 ? 'FIRTINA — türbülans' : '';
  }

  // ------------------------------------------------------------------ robot
  updateRobot(dt: number) {
    const p = this.p; const inp = this.input; const gp = p.def.ground; const fs = p.fs; const half = p.model.halfH;
    const m = inp.takeMouse();
    // nişan
    this.aimHeld = settings.toggleAim ? (inp.pressed('aim') ? (p.aimToggle = !p.aimToggle) : p.aimToggle) : inp.isDown('aim');
    const sens = 0.0021 * settings.mouseSens * (this.aimHeld ? settings.aimSens / 0.6 * 0.55 : 1);
    p.yaw -= m.x * sens + inp.lx * 2.6 * dt * settings.mouseSens * (this.aimHeld ? 0.5 : 1);
    p.pitch = clamp(p.pitch - m.y * sens * (settings.invertY ? -1 : 1) - inp.ly * 2.0 * dt * (settings.invertY ? -1 : 1), -1.45, 1.45);
    if (inp.key('ArrowLeft')) p.yaw += 2 * dt; if (inp.key('ArrowRight')) p.yaw -= 2 * dt;
    // hareket
    const ix = inp.axis('left', 'right') + inp.ax; const iz = inp.axis('back', 'forward') + inp.ay;
    const fwd = V(-Math.sin(p.yaw), 0, -Math.cos(p.yaw)); const right = V(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
    const wish = V().addScaledVector(fwd, iz).addScaledVector(right, ix); if (wish.length() > 1) wish.normalize();
    const crouchWant = inp.isDown('down') && p.onGround ? 1 : 0; p.crouch += (crouchWant - p.crouch) * Math.min(1, dt * 10);
    const spd = gp.speed * p.mult.speed * (1 - p.crouch * 0.5) * (this.aimHeld ? 0.78 : 1) * (p.def.weapon.spinUp > 0 && inp.isDown('fire') ? 0.7 : 1);
    const canAct = this.canAct();
    // atılım
    if (inp.pressed('boost') && p.dashCd <= 0 && canAct && p.drillT <= 0) {
      const d = wish.length() > 0.1 ? wish.clone().normalize() : fwd.clone();
      p.dashDir.copy(d); p.dashT = 0.2; p.dashCd = gp.dashCd; p.invuln = Math.max(p.invuln, 0.22);
      audio.play('dash', 0.8); this.shake(0.15); this.fx.puff(fs.pos.clone().setY(fs.pos.y - half + 0.5), 4, 4, 0x888888, 6);
      if (!p.onGround) p.rv.y = Math.max(p.rv.y, 4);
    }
    // dash serisi (Kıvılcım yeteneği)
    if (p.burstLeft > 0) {
      p.burstT -= dt;
      if (p.burstT <= 0 && p.dashT <= 0) { const d = wish.length() > 0.1 ? wish.clone().normalize() : fwd.clone(); p.dashDir.copy(d); p.dashT = 0.16; p.burstLeft--; p.burstT = 0.2; audio.play('dash', 0.8); this.fx.ring(fs.pos.clone(), p.def.glow, 8, 0.3, false); }
    }
    if (p.drillT > 0) { drillTick(this, dt); }
    else if (p.dashT > 0) {
      p.dashT -= dt; const sp = gp.dashSpeed * p.mult.speed; p.rv.x = p.dashDir.x * sp; p.rv.z = p.dashDir.z * sp;
      this.fx.add.emit(fs.pos.x, fs.pos.y, fs.pos.z, 0, 0, 0, 0.3, 2.4, 0.6, 0.9, 1, 0.7, 0, 0, 0);
    } else {
      const acc = (p.onGround ? 80 : 22) * dt;
      const tx = wish.x * spd; const tz = wish.z * spd;
      const dx = tx - p.rv.x; const dz = tz - p.rv.z; const dl = Math.hypot(dx, dz);
      if (dl > 0.001) { const k = Math.min(1, acc / dl); p.rv.x += dx * k; p.rv.z += dz * k; }
    }
    // zıplama ve jet
    const g0 = 40;
    if (inp.pressed('up') && p.onGround && canAct) { p.rv.y = gp.jump; p.onGround = false; audio.play('jet', 0.5); }
    let gravity = g0;
    if (p.hover > 0) gravity = inp.isDown('up') ? 3 : 14;
    const jetting = inp.isDown('up') && !p.onGround && p.jetFuel > 0 && p.slam === 'none' && canAct && p.drillT <= 0;
    if (jetting) { p.rv.y = Math.min(p.rv.y + 62 * dt, 15 * (1 + (p.mult.jet - 1))); p.jetFuel -= 36 * dt; gravity = 0;
      if (Math.random() < 0.8) this.fx.add.emit(fs.pos.x + (Math.random() - 0.5), fs.pos.y - half, fs.pos.z + (Math.random() - 0.5), (Math.random() - 0.5) * 4, -22, (Math.random() - 0.5) * 4, 0.3, 2.6, 0.5, 0.8, 1, 0.8, 0.5, 0, 0);
      if (Math.floor(this.time * 8) !== Math.floor((this.time - dt) * 8)) audio.play('jet', 0.3);
    } else if (p.onGround) p.jetFuel = Math.min(gp.jet * p.mult.jet, p.jetFuel + 55 * dt);
    else p.jetFuel = Math.min(gp.jet * p.mult.jet, p.jetFuel + 6 * dt);
    // yer darbesi
    if (p.slam === 'rise') { if (p.rv.y <= 2) { p.slam = 'fall'; p.rv.y = -90; } }
    if (p.drillT <= 0) p.rv.y -= gravity * dt;
    // iniş yastığı
    const gAbove = fs.pos.y - half - Math.max(this.uni.walkAt(fs.pos.x, fs.pos.z), -1e8);
    if (!p.onGround && p.rv.y < -38 && gAbove < 14 && p.jetFuel > 8 && p.slam === 'none') { p.rv.y += 140 * dt; p.jetFuel -= 30 * dt; }
    // konum
    fs.pos.x += p.rv.x * dt; fs.pos.z += p.rv.z * dt; fs.pos.y += (p.drillT > 0 ? 0 : p.rv.y) * dt;
    // çarpışma
    const feet = fs.pos.y - half;
    const rr = this.uni.col.resolve(fs.pos, 2.2 * p.def.ground.height, feet + 0.9, fs.pos.y + half);
    if (rr.hit) { p.rv.x *= 0.6; p.rv.z *= 0.6; if (p.drillT > 0) p.drillT = 0; }
    const gh = Math.max(this.uni.walkAt(fs.pos.x, fs.pos.z), rr.standY);
    const nowFeet = fs.pos.y - half;
    if (gh > -1e8 && nowFeet <= gh + 0.12 && p.rv.y <= 0.5) {
      if (!p.onGround) {
        const impact = -p.rv.y;
        if (impact > 18) { audio.play('land', clamp(impact / 50, 0.3, 1)); this.fx.puff(V(fs.pos.x, gh, fs.pos.z), 5, 6, 0x6a6258, 8); if (impact > 55) this.damagePlayer((impact - 55) * 3); this.shake(Math.min(0.6, impact / 100)); }
        if (p.slam === 'fall') { slamImpact(this); p.slam = 'none'; }
      }
      fs.pos.y = gh + half; p.rv.y = 0; p.onGround = true;
    } else if (gh > -1e8 && nowFeet > gh + 0.5) p.onGround = false;
    else if (gh < -1e8) p.onGround = false;
    // boşluğa düşme → acil dönüşüm
    if (gh < -1e8 && p.rv.y < -30) { this.toast('Acil dönüşüm: kenardan düştün!', 'warn'); this.transform(); return; }
    if (fs.pos.y < -2000) { this.damagePlayer(9999); }
    // lav
    const lava = this.world.lavaY; this.hazardMsg = '';
    if (lava !== null && this.uni.walkAt(fs.pos.x, fs.pos.z) < lava + 1.2 && p.onGround) { if (p.def.id !== 'volkan') { this.damagePlayer(25 * dt); this.hazardMsg = 'LAV — ısı hasarı alıyorsun!'; } else this.hazardMsg = 'Volkan: ısıya dirençli'; }
    // yetenek
    if (canAct && inp.pressed('ability')) useAbility(this);
    // yürüme
    const hs = Math.hypot(p.rv.x, p.rv.z);
    if (p.onGround) { p.walkPhase += hs * dt * 0.55; this.bob += hs * dt * 0.55; }
    const st = Math.floor(p.walkPhase / Math.PI); if (st !== this.stride && p.onGround && hs > 4) { this.stride = st; audio.play('land', 0.08 + Math.min(0.12, hs / 150)); if (p.def.ground.height > 1.1) this.shake(0.05); }
    this.stride = st;
  }

  updateModel(dt: number) {
    const p = this.p; const m = p.model; const fs = p.fs;
    m.setForm(p.formT);
    const robotLook = p.formT > 0.5;
    if (!robotLook) {
      m.group.position.copy(fs.pos);
      const bq = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), fs.bank); m.group.quaternion.copy(fs.quat).multiply(bq);
    } else {
      m.group.position.set(fs.pos.x, fs.pos.y - 0.0, fs.pos.z);
      m.group.rotation.set(0, p.yaw, 0);
      const hs = Math.hypot(p.rv.x, p.rv.z);
      m.walk(p.walkPhase, p.onGround ? Math.min(1, hs / 10) : 0);
      // gövde eğimi: havadaki robot
      if (!p.onGround) m.group.rotation.x = clamp(-p.rv.y * 0.01, -0.3, 0.3);
    }
    m.group.position.y = m.group.position.y + (robotLook ? 0 : 0);
    // kamera görünürlüğü
    const hide = this.camView === 0 && p.transT <= 0;
    m.group.visible = !this.over && !hide;
    m.spin(dt);
    const cloak = p.cloak > 0 ? 0.18 : 1; m.setCloak(cloak);
    if (p.form === 'robot') m.setFlame(0, false);
    // robot jeti
    if (p.form === 'robot' && p.formT > 0.9 && !p.onGround && this.input.isDown('up') && p.jetFuel > 0 && false) void 0;
  }

  // ------------------------------------------------------------------ kamera
  updateCamera(dt: number) {
    const p = this.p; const fs = p.fs; const cam = this.cam;
    const shk = this.shakeAmt * settings.camShake;
    let tp = V(); const tq = new THREE.Quaternion(); let k = 30;
    if (p.transT > 0.05 && !this.over) {
      // sinematik dış açı
      const t = 1 - p.transT; const base = p.form === 'robot' ? p.yaw : yawPitchFromQuat(fs.quat).yaw;
      const ang = base + 0.7 + t * 1.5; const rad = 17 * p.def.ground.height + 4;
      tp.set(fs.pos.x + Math.sin(ang) * rad, fs.pos.y + 3.5 + t * 2, fs.pos.z + Math.cos(ang) * rad);
      const lm = new THREE.Matrix4().lookAt(tp, fs.pos, V(0, 1, 0)); tq.setFromRotationMatrix(lm); k = 9;
    } else if (p.form === 'vehicle') {
      if (this.camView === 0) {
        tp.set(0, 0.9, -1.2).applyQuaternion(fs.quat).add(fs.pos); tq.copy(fs.quat); k = 60;
      } else {
        const sp = fs.vel.length() / (p.def.flight.maxSpeed * p.def.flight.boostMult);
        const off = V(0, 5.5 + p.def.model.hei, 24 + p.def.model.len * 0.5 + sp * 6).applyQuaternion(fs.quat);
        tp.copy(fs.pos).add(off); const gy = this.uni.groundAt(tp.x, tp.z); if (gy > -1e8 && tp.y < gy + 2) tp.y = gy + 2;
        const target = fs.pos.clone().addScaledVector(V(0, 0, -1).applyQuaternion(fs.quat), 45);
        const up = V(0, 1, 0).lerp(V(0, 1, 0).applyQuaternion(fs.quat), 0.4).normalize();
        const lm = new THREE.Matrix4().lookAt(tp, target, up); tq.setFromRotationMatrix(lm); k = 10;
      }
    } else {
      const eye = p.model.halfH * 0.72 - p.crouch * 1.4 + Math.sin(this.bob * 2) * 0.07 * Math.min(1, Math.hypot(p.rv.x, p.rv.z) / 12) * (p.onGround ? 1 : 0);
      const q = quatFromYawPitch(p.yaw, clamp(p.pitch + this.recoilKick, -1.5, 1.5));
      if (this.camView === 0) { tp.set(fs.pos.x, fs.pos.y + eye, fs.pos.z); tq.copy(q); k = 80; }
      else {
        const off = V(1.8, 1.4 * p.def.ground.height + 0.5, 9 * p.def.ground.height).applyQuaternion(q);
        tp.set(fs.pos.x, fs.pos.y + eye, fs.pos.z).add(off);
        const gy = this.uni.walkAt(tp.x, tp.z); if (gy > -1e8 && tp.y < gy + 1.5) tp.y = gy + 1.5;
        tq.copy(q); k = 28;
      }
    }
    if (!this.camInit) { this.camPos.copy(tp); this.camQ.copy(tq); this.camInit = true; }
    const lk = 1 - Math.exp(-k * dt);
    this.camPos.lerp(tp, Math.min(1, lk)); this.camQ.slerp(tq, Math.min(1, lk));
    cam.position.copy(this.camPos); cam.quaternion.copy(this.camQ);
    if (shk > 0.001) {
      cam.position.add(V((Math.random() - 0.5) * shk * 1.2, (Math.random() - 0.5) * shk * 1.2, (Math.random() - 0.5) * shk * 1.2));
      cam.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler((Math.random() - 0.5) * shk * 0.03, (Math.random() - 0.5) * shk * 0.03, (Math.random() - 0.5) * shk * 0.04)));
    }
    if (p.form === 'vehicle' && fs.boosting) { const b = settings.camShake * 0.1; cam.position.add(V((Math.random() - 0.5) * b, (Math.random() - 0.5) * b, 0)); }
    // viewmodel / kokpit
    if (this.viewmodel && p.form === 'robot') {
      const hs = Math.hypot(p.rv.x, p.rv.z); const sw = Math.sin(this.bob * 2) * 0.012 * Math.min(1, hs / 10);
      const ads = this.aimHeld ? 1 : 0;
      this.viewmodel.position.set(lerp(0.34, 0.0, ads * 0.9) + sw, lerp(-0.3, -0.18, ads) + Math.abs(sw) * 0.5, -0.8 + this.vmKick * 0.12);
      this.viewmodel.rotation.set(this.vmKick * 0.08, 0, 0);
      if (p.crouch > 0.5) this.viewmodel.position.y -= 0.02;
    }
    if (this.cockpit && p.form === 'vehicle') { this.cockpit.position.set(0, 0, 0); this.cockpit.rotation.set(0, 0, 0); }
    // konum adı
    const isl = this.uni.islandAt(fs.pos);
    this.locationName = isl ? (isl.def.kind === 'planet' ? 'GEZEGEN: ' : 'ADA: ') + isl.def.name.toUpperCase() : 'YÖRÜNGE — ARŞİPEL';
    const poiNear = this.uni.islands.flatMap((i) => i.pois).find((q) => q.pos.distanceTo(fs.pos) < q.r);
    if (poiNear) this.locationName += ' · ' + poiNear.name;
  }

  // ------------------------------------------------------------------ etkinlikler
  updateActivities(dt: number) {
    const p = this.p; const pos = p.fs.pos;
    // keşif
    if (this.mode === 'story') {
      for (const isl of this.uni.islands) for (const q of isl.pois) {
        const id = isl.def.id + ':' + q.id;
        if (!progress.discovered.includes(id) && q.pos.distanceTo(pos) < q.r) { progress.discovered.push(id); this.toast(`Yeni konum keşfedildi: ${q.name}`, 'good'); audio.play('pickup', 0.6); this.addScrap(15); }
      }
    }
    // zaman denemesi
    const tr = this.trial;
    if (this.trialGate && !tr.active && this.mode === 'story' && p.form === 'vehicle') {
      const gp = this.trialGate.points[0];
      if (gp && pos.distanceTo(gp) < 52) {
        const pts = [[-250, 110, 200], [-100, 150, 60], [120, 120, -20], [330, 170, 60], [520, 130, 230], [430, 90, 470], [190, 140, 560], [-60, 100, 500], [-300, 80, 420], [-330, 70, 330]].map((a) => V(a[0], a[1], a[2]));
        this.startTrial(pts, 58, 150, 'Halka Zaman Denemesi', true);
      }
    }
    if (this.trialGate) this.trialGate.group.visible = !tr.active;
    if (tr.active) {
      tr.time += dt;
      const m = tr.markers; const pt = m.points[m.idx];
      if (pt) { this.waypoint = pt; if (pos.distanceTo(pt) < 52) { m.advance(); audio.play('lock', 0.6); } }
      if (m.idx >= m.points.length) {
        tr.active = false; m.clear();
        const best = progress.bestTrial; const under = tr.time <= tr.par;
        if (tr.story) { if (best === null || tr.time < best) progress.bestTrial = tr.time; }
        const reward = tr.reward + (under ? tr.reward : 0); this.addScrap(reward);
        this.toast(`${tr.name} bitti: ${tr.time.toFixed(1)} sn ${under ? '— HEDEF SÜRE AŞILDI!' : ''} +${reward} hurda`, 'good'); audio.play('pickup', 1);
        if (tr.story) this.refreshSave();
      }
    }
    // karakol
    if (this.mode === 'story' && this.world.def.id === 'capa9' && !progress.outpostDone && !this.outpost.active) {
      const o = V(CAPA.outpost[0], 0, CAPA.outpost[2]);
      if (Math.hypot(pos.x - o.x, pos.z - o.z) < 420 && !this.missions.waiting) {
        const gy = this.uni.walkAt(o.x, o.z); o.y = gy;
        this.outpost.active = true;
        this.combat.spawn('generator', V(o.x, gy + 5, o.z), 'outpost', { instant: true });
        this.combat.spawnGroup([{ type: 'turret', count: 3, spread: 45 }, { type: 'trooper', count: 6, spread: 30 }, { type: 'shield', count: 2, spread: 30 }, { type: 'suppressor', count: 1, spread: 30 }], o, 'outpost');
        this.toast('Kül Hattı karakolu tespit edildi — jeneratörü yok et!', 'warn'); say('Selvi — Mavi Fener', 'Bir Kül Hattı karakolu! Jeneratörü yok edersen çekirdek sökümü yavaşlar.');
        this.combat.onKill = (e) => { if (e.def.id === 'generator' && e.tag === 'outpost') { progress.outpostDone = true; this.outpost.active = false; this.addScrap(200); this.toast('Karakol devre dışı: +200 hurda', 'good'); this.refreshSave(); } };
      }
    }
    // pratik: ölen kukla / boss temizliği yok
  }

  // ------------------------------------------------------------------ ses / müzik
  updateAudio(dt: number) {
    const p = this.p; const veh = p.form === 'vehicle';
    audio.engineUpdate(veh && !this.over, clamp(p.fs.vel.length() / (p.def.flight.maxSpeed * 1.6), 0, 1), p.fs.boosting, p.def.flight.mass);
    this.musicT -= dt;
    if (this.musicT <= 0) {
      this.musicT = 0.5;
      const live = this.combat.enemies.filter((e) => e.alive && e.pos.distanceTo(p.fs.pos) < 500 && e.def.id !== 'dummy' && e.tag !== 'dummyAir' && e.tag !== 'dummyPrac').length;
      audio.setMusic(this.combat.boss ? 'boss' : live > 0 ? 'combat' : veh ? 'flight' : 'explore');
    }
    if (p.fs.boost < 25 && p.fs.boosting) { /* ses yukarıda */ }
    void dt;
  }

  // ------------------------------------------------------------------ temizlik
  dispose() {
    this.alive = false; this.running = false; cancelAnimationFrame(this.raf);
    this.cleanup.forEach((f) => f());
    this.input.dispose();
    audio.engineUpdate(false, 0, false, 1);
    try { document.exitPointerLock(); } catch { /* yoksay */ }
    this.uni.dispose();
    this.composer.dispose(); this.renderer.dispose();
    if (activeGame === this) activeGame = null;
  }
}

function toast0(t: string) { uiToast(t, 'info'); }
export function robotById(id: string) { return ROBOT_BY_ID[id]; }
