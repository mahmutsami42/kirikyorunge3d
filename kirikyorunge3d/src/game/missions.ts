import * as THREE from 'three';
import { CAPA, MISSIONS, MISSION_BY_ID, WHO } from '../data/world';
import type { MissionDef, MissionStep } from '../data/types';
import type { Game } from './engine';
import { audio } from './audio';
import { patchUI, progress, say, toast, writeSave } from './store';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** Çok adımlı görev yöneticisi (veri odaklı). Görev tanımları data/world.ts içindedir. */
export class MissionDirector {
  mission: MissionDef | null = null;
  missionIdx = 0;
  stepIdx = 0;
  cpStep = 0;
  step: MissionStep | null = null;
  t = 0;
  pointIdx = 0;
  spawned = false;
  boostAcc = 0;
  camBase = 0;
  waiting = false;
  done = false;
  slipPassed = false;
  podsInit = false;
  pods: { pos: THREE.Vector3; mesh: THREE.Mesh; taken: boolean }[] = [];

  constructor(private g: Game) {}

  start(missionIdx: number, stepIdx: number) {
    this.missionIdx = missionIdx;
    this.mission = MISSIONS[missionIdx] ?? null;
    this.stepIdx = stepIdx; this.cpStep = stepIdx; this.done = false;
    if (!this.mission) return;
    patchUI({ missionName: this.mission.name });
    this.beginStep(true);
  }

  /** Adım başlangıcı */
  beginStep(silent = false) {
    const g = this.g; const m = this.mission;
    if (!m) return;
    this.step = m.steps[this.stepIdx] ?? null;
    const s = this.step; if (!s) return;
    this.t = 0; this.pointIdx = 0; this.spawned = false; this.boostAcc = 0; this.camBase = g.camToggles; this.waiting = false; this.slipPassed = false;
    patchUI({ objective: s.text, objectiveHint: s.hint ?? '' });
    if (s.checkpoint) {
      this.cpStep = this.stepIdx;
      progress.mission = this.missionIdx; progress.step = this.stepIdx;
      if (!silent) { writeSave('otomatik', 'Otomatik Kayıt — ' + m.name); toast('Kontrol noktası kaydedildi', 'good'); }
    }
    if (s.intro && !silent) this.playLines(s.intro);
    if (s.points) { g.markers.set(s.points.map((p) => V(...p)), s.radius ?? 60); }
    else if (s.kind === 'interact' || s.kind === 'land') { g.markers.set([this.centerOf(s)], s.radius ?? 40, s.kind === 'land' ? 'land' : 'interact'); }
    else g.markers.clear();
    if (s.kind === 'choice' && s.choice) { g.openChoice(s.choice); }
    if (s.kind === 'recruit') { this.recruit(s.robot!); }
    if (s.kind === 'clear') this.spawnWave(s);
    if (s.kind === 'slipstream') { g.markers.set([V(0, 400, -5000)], 140, 'gate'); }
  }

  centerOf(s: MissionStep) {
    const c = s.center ?? [0, 0, 0];
    const v = V(...c);
    const isl = this.g.uni.islandAt(v) ?? this.g.uni.main;
    if (s.kind === 'land' || s.kind === 'interact') { const gy = isl.height(v.x, v.z); if (gy > -1e8) v.y = gy + 0.5; }
    return v;
  }

  playLines(lines: { who: string; text: string; dur?: number }[]) {
    let t = 0;
    lines.forEach((l) => {
      const dur = l.dur ?? Math.max(3, l.text.length * 0.06);
      const mine = this.step;
      setTimeout(() => { if (this.g.alive) { say((WHO as Record<string, string>)[l.who] ?? l.who, l.text, dur); audio.play('radio', 0.6); } void mine; }, t * 1000);
      t += dur + 0.4;
    });
  }

  spawnWave(s: MissionStep) {
    const g = this.g; if (!s.spawn) return;
    const c = V(...(s.center ?? [0, 0, 0]));
    const isl = g.uni.islandAt(c) ?? g.uni.main;
    if (!s.spawn.some((x) => x.type === 'fighter' || x.type === 'bomber')) { const gy = isl.height(c.x, c.z); if (gy > -1e8) c.y = gy; }
    else { // havada: oyuncunun önünde
      const f = V(0, 0, -1).applyQuaternion(g.p.fs.quat); c.copy(g.p.fs.pos).addScaledVector(f, 700); c.y = Math.max(c.y, g.p.fs.pos.y);
    }
    g.combat.spawnGroup(s.spawn, c, 'mission');
    this.spawned = true;
  }

  recruit(id: string) {
    const g = this.g;
    if (!progress.unlocked.includes(id)) { progress.unlocked.push(id); }
    const r = g.robotName(id);
    toast(`Yeni robot: ${r} filoya katıldı!`, 'good');
    audio.play('pickup', 0.9);
    g.refreshSave();
  }

  advance() {
    const g = this.g; const m = this.mission; const s = this.step;
    if (!m || !s) return;
    if (s.outro) this.playLines(s.outro);
    audio.play('ok', 0.7);
    if (s.kind === 'end') { this.finishMission(s); return; }
    this.stepIdx++;
    if (this.stepIdx >= m.steps.length) { this.finishMission(s); return; }
    const delay = s.outro ? Math.min(3, s.outro.reduce((a, l) => a + (l.dur ?? l.text.length * 0.06), 0) * 0.5) : 0;
    this.waiting = true;
    this.step = null;
    setTimeout(() => { if (g.alive) { this.waiting = false; this.beginStep(); } }, delay * 1000 + 300);
  }

  finishMission(s: MissionStep) {
    const g = this.g;
    if (s.island && MISSION_BY_ID[s.island]) {
      const idx = MISSIONS.findIndex((x) => x.id === s.island);
      progress.mission = idx; progress.step = 0;
      this.start(idx, 0);
      g.refreshSave();
      writeSave('otomatik', 'Otomatik Kayıt — ' + MISSIONS[idx].name);
      return;
    }
    this.done = true; this.step = null; this.mission = null; g.markers.clear(); g.waypoint = null;
    progress.sliceDone = true; progress.mission = MISSIONS.length; progress.step = 0;
    patchUI({ objective: 'Serbest keşif: Çapa-9 ve Neris\'te isteğe bağlı görevleri tamamla', objectiveHint: 'F ile hangarda robot değiştir, depoları ve karakolları keşfet.' });
    writeSave('otomatik', 'Otomatik Kayıt — Neris');
    g.showResult('DİKEY DİLİM TAMAMLANDI', [
      'Çapa-9\'dan Neris\'e uçuşunu tamamladın.',
      `Kurtarılan sağ kalan: ${progress.rescued}`,
      `Birleşim bileşenleri: ${progress.components.length}/9 (Çapa Dişlisi)`,
      `Açık robotlar: ${progress.unlocked.length}/15`,
      `Düşman imhası: ${progress.kills}`,
      'Kalan adalar (Namar → Eidolon) ve Asterion bu sürümde Serbest Pratik\'te keşfe açıktır.',
    ]);
  }

  /** Ölünce son kontrol noktasından devam */
  restartFromCheckpoint() {
    const m = this.mission; if (!m) return;
    this.stepIdx = this.cpStep; this.waiting = false;
    this.g.combat.clearAll();
    this.beginStep(true);
  }

  choose(opt: 'a' | 'b') {
    const s = this.step; const g = this.g; if (!s || !s.choice) return;
    const o = s.choice[opt];
    progress.decisions[s.choice.id] = opt;
    toast(o.line, 'good');
    if (opt === 'a') progress.rescued += 12; else { progress.scrap += 160; }
    g.closeChoice();
    this.advance();
  }

  // -------------------------------------------------------------- her kare
  update(dt: number) {
    const g = this.g; const p = g.p;
    this.updateRoutePods(dt);
    const s = this.step;
    if (!s || this.waiting) { if (!s && !this.done) g.waypoint = null; return; }
    this.t += dt;
    const fs = p.fs; let complete = false;
    g.waypoint = null;
    switch (s.kind) {
      case 'takeoff': {
        const alt = fs.pos.y - g.groundUnder(fs.pos);
        if (p.form === 'vehicle' && !fs.grounded && alt >= (s.alt ?? 50)) complete = true;
        break;
      }
      case 'boost': { if (fs.boosting) this.boostAcc += dt; if (this.boostAcc >= (s.seconds ?? 2)) complete = true; break; }
      case 'camera': { if (g.camToggles > this.camBase) complete = true; break; }
      case 'fly': case 'slipstream': {
        const pts = g.markers.points; const pt = pts[this.pointIdx];
        if (pt) {
          g.waypoint = pt;
          const rad = s.radius ?? 60;
          if (fs.pos.distanceTo(pt) < rad + (s.kind === 'fly' && s.points && s.points.length > 1 ? 20 : 0)) {
            this.pointIdx++; audio.play('lock', 0.6); g.markers.advance();
            if (s.points && s.points.length > 1) toast(`Halka ${this.pointIdx}/${s.points.length}`, 'info');
            if (s.kind === 'slipstream') { g.slipActive = true; g.toast('Kıvrım Hattı etkin! Hız artıyor — S ile çık', 'good'); audio.play('boost', 1); this.slipPassed = true; }
          }
        }
        if (s.kind === 'slipstream') { if (this.slipPassed && (!g.slipActive || fs.pos.z < -6700)) complete = true; }
        else if (this.pointIdx >= (s.points?.length ?? 1)) complete = true;
        break;
      }
      case 'land': {
        const c = this.centerOf(s); g.waypoint = c;
        const d = Math.hypot(fs.pos.x - c.x, fs.pos.z - c.z);
        if (d < (s.radius ?? 40) && p.form === 'vehicle' && fs.grounded && fs.vel.length() < 35) complete = true;
        if (d < (s.radius ?? 40) && p.form === 'robot' && p.onGround) complete = true;
        break;
      }
      case 'transform': {
        if (s.to && p.form === s.to && Math.abs(p.formT - (s.to === 'robot' ? 1 : 0)) < 0.05) complete = true;
        break;
      }
      case 'clear': {
        if (this.spawned && g.combat.aliveTag('mission') === 0) complete = true;
        const b = g.combat.boss; if (b) g.waypoint = null;
        else { const c = V(...(s.center ?? [0, 0, 0])); if (!(s.spawn ?? []).some((x) => x.type === 'fighter')) g.waypoint = c; }
        break;
      }
      case 'interact': {
        const c = this.centerOf(s); g.waypoint = c;
        break;
      }
      case 'wait': if (this.t >= (s.seconds ?? 1)) complete = true; break;
      case 'choice': case 'recruit': if (s.kind === 'recruit' && this.t > 4) complete = true; break;
      case 'end': complete = true; break;
    }
    if (complete) this.advance();
  }

  /** F tuşu: yakındaki görev nesnesine etkileşim */
  tryInteract(): boolean {
    const g = this.g; const s = this.step; if (!s || s.kind !== 'interact') return false;
    const c = this.centerOf(s);
    if (g.p.fs.pos.distanceTo(c) < (s.radius ?? 12) + 8) {
      progress.components.push('Çapa Dişlisi');
      toast('Birleşim bileşeni alındı: Çapa Dişlisi (1/9)', 'good');
      g.fx.explosion(c.clone().setY(c.y + 6), 1.2, 0x60e8ff); audio.play('pickup', 1);
      this.advance(); return true;
    }
    return false;
  }

  // -------------------------------------------------------------- kurtarma kapsülleri (isteğe bağlı)
  private updateRoutePods(dt: number) {
    const g = this.g;
    const inRoute = this.mission?.id === 'route_neris';
    if (!inRoute) { if (this.podsInit) { this.pods.forEach((p) => g.scene.remove(p.mesh)); this.pods = []; this.podsInit = false; } return; }
    if (!this.podsInit) {
      this.podsInit = true;
      const geo = new THREE.SphereGeometry(5, 12, 10);
      for (const [x, y, z] of [[-40, 405, -2350], [95, 440, -2600], [-130, 365, -3200]] as [number, number, number][]) {
        const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xff5a4a, emissiveIntensity: 1.8, metalness: 0.4, roughness: 0.3 }));
        m.position.set(x, y, z);
        const beacon = new THREE.Mesh(new THREE.TorusGeometry(14, 0.6, 6, 28), new THREE.MeshBasicMaterial({ color: 0xff7a60, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending }));
        m.add(beacon); g.scene.add(m); this.pods.push({ pos: m.position.clone(), mesh: m, taken: false });
      }
      toast('Telsiz: Rotada kurtarma sinyalleri var (isteğe bağlı)', 'info');
    }
    for (const p of this.pods) {
      if (p.taken) continue;
      p.mesh.rotation.y += dt; p.mesh.rotation.z += dt * 0.5; p.mesh.children[0].rotation.x += dt * 2;
      if (g.p.fs.pos.distanceTo(p.pos) < 36) {
        p.taken = true; g.scene.remove(p.mesh); progress.rescued += 4;
        toast(`Kurtarma kapsülü alındı: +4 sağ kalan (toplam ${progress.rescued})`, 'good'); audio.play('pickup', 1);
        say('Selvi — Mavi Fener', 'Sağ kalanlar kurtarıldı, Ufuk-1. İyi iş!');
        g.addScrap(40);
      }
    }
  }
}

export const CAPA_ZONES = CAPA;
