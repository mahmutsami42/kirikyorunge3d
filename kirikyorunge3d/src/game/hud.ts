import * as THREE from 'three';
import type { Game } from './engine';
import type { Enemy } from './combat';
import { bindLabel } from './input';
import { palette, settings } from './store';
import { currentWeapon } from './player';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const FONT = 'Rajdhani, "Exo 2", system-ui, sans-serif';

/** Canvas tabanlı HUD: uçuş ve robot savaşı göstergeleri (Türkçe) */
export class Hud {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  W = 1; H = 1; dpr = 1;
  hit = { t: 0, kill: false, crit: false, shield: false };
  indicators: { dir: THREE.Vector3; t: number }[] = [];
  private v = new THREE.Vector3();
  private warnBlink = 0;

  constructor(canvas: HTMLCanvasElement, private g: Game) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d')!;
    this.resize();
  }

  resize() {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.W = this.canvas.clientWidth || window.innerWidth; this.H = this.canvas.clientHeight || window.innerHeight;
    this.canvas.width = Math.floor(this.W * this.dpr); this.canvas.height = Math.floor(this.H * this.dpr);
  }

  hitMarker(kill: boolean, crit: boolean, shield: boolean) { this.hit.t = kill ? 0.5 : 0.22; this.hit.kill = kill; this.hit.crit = crit; this.hit.shield = shield; }
  addIndicator(from: THREE.Vector3) {
    const d = from.clone().sub(this.g.p.fs.pos).setY(0); if (d.lengthSq() < 0.01) return;
    this.indicators.push({ dir: d.normalize(), t: 1.6 });
  }

  project(w: THREE.Vector3): { x: number; y: number; ok: boolean; behind: boolean } {
    const v = this.v.copy(w).project(this.g.cam);
    return { x: (v.x * 0.5 + 0.5) * this.W, y: (-v.y * 0.5 + 0.5) * this.H, ok: v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1, behind: v.z > 1 };
  }

  private text(s: string, x: number, y: number, size = 16, color = '#cfeaff', align: CanvasTextAlign = 'left', weight = 600) {
    const c = this.ctx; c.font = `${weight} ${size}px ${FONT}`; c.textAlign = align; c.fillStyle = color; c.fillText(s, x, y);
  }
  private bar(x: number, y: number, w: number, h: number, k: number, color: string, label?: string, bg = 'rgba(8,16,28,0.65)') {
    const c = this.ctx; c.fillStyle = bg; c.fillRect(x, y, w, h);
    c.fillStyle = color; c.fillRect(x + 1, y + 1, Math.max(0, (w - 2) * clamp(k, 0, 1)), h - 2);
    c.strokeStyle = 'rgba(160,220,255,0.45)'; c.lineWidth = 1; c.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    if (label) this.text(label, x, y - 4, 13, 'rgba(190,225,255,0.9)');
  }

  draw(dt: number) {
    const g = this.g; const c = this.ctx; const p = g.p; const pal = palette();
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, this.W, this.H);
    if (!g.running) return;
    const W = this.W; const H = this.H; const cx = W / 2; const cy = H / 2;
    const veh = p.form === 'vehicle';
    this.warnBlink += dt;
    const blink = Math.sin(this.warnBlink * 14) > 0;

    // hasar vinyeti
    if (g.dmgFlash > 0.01) {
      const gr = c.createRadialGradient(cx, cy, Math.min(W, H) * 0.3, cx, cy, Math.max(W, H) * 0.7);
      gr.addColorStop(0, 'rgba(255,40,20,0)'); gr.addColorStop(1, `rgba(255,30,20,${Math.min(0.55, g.dmgFlash * 0.6)})`);
      c.fillStyle = gr; c.fillRect(0, 0, W, H);
    }
    // hız çizgileri
    const spd = p.fs.vel.length();
    const speedLines = veh && settings.motionBlur ? clamp((spd - p.def.flight.maxSpeed * 0.9) / (p.def.flight.maxSpeed * 0.8), 0, 1) + (p.fs.slipstream * 0.8) : 0;
    if (speedLines > 0.05) {
      c.strokeStyle = `rgba(190,230,255,${0.25 * speedLines})`; c.lineWidth = 1.5;
      for (let i = 0; i < 38; i++) {
        const a = (i * 2.399 + g.time * 0.3) % (Math.PI * 2); const r0 = Math.min(W, H) * (0.3 + ((i * 37) % 10) / 40); const r1 = r0 + (60 + ((i * 13) % 9) * 14) * speedLines;
        c.beginPath(); c.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0 * 0.75); c.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1 * 0.75); c.stroke();
      }
    }

    this.drawCompass(cx, pal);
    this.drawRadar(110, H - 150, 78, pal);
    this.drawStatus(pal);
    this.drawEnemies(pal, veh);
    if (veh) this.drawFlight(cx, cy, pal, blink); else this.drawRobot(cx, cy, pal, blink);
    this.drawWarnings(cx, pal, blink);
    this.drawHitMarker(cx, cy);
    this.drawIndicators(cx, cy, dt, pal);
    this.drawPrompts(cx, H);
    if (g.combat.boss) this.drawBoss(cx, g.combat.boss, pal);
    if (g.trial.active) this.text(`ZAMAN ${g.trial.time.toFixed(1)} sn  ·  HEDEF ${g.trial.par} sn  ·  HALKA ${g.trial.markers.idx}/${g.trial.markers.points.length}`, cx, 112, 20, '#ffd35a', 'center', 700);
    if (g.slipActive) this.text('KIVRIM HATTI — HIZ ×3,6', cx, 138, 20, '#ffb040', 'center', 700);
    if (g.fovBlend > 0) void 0;
  }

  private drawCompass(cx: number, pal: ReturnType<typeof palette>) {
    const g = this.g; const c = this.ctx; const p = g.p;
    const fwd = g.aimDir(); const heading = (Math.atan2(fwd.x, -fwd.z) * 180 / Math.PI + 360) % 360;
    const w = 420; const y = 36;
    c.fillStyle = 'rgba(8,16,28,0.55)'; c.fillRect(cx - w / 2, y - 18, w, 26);
    c.strokeStyle = 'rgba(160,220,255,0.4)'; c.strokeRect(cx - w / 2 + 0.5, y - 17.5, w - 1, 25);
    c.save(); c.beginPath(); c.rect(cx - w / 2, y - 18, w, 26); c.clip();
    const labels: Record<number, string> = { 0: 'K', 45: 'KD', 90: 'D', 135: 'GD', 180: 'G', 225: 'GB', 270: 'B', 315: 'KB' };
    for (let d = -60; d <= 60; d += 5) {
      const deg = Math.round((heading + d) / 5) * 5; const off = ((deg - heading + 540) % 360) - 180; if (Math.abs(off) > 60) continue;
      const x = cx + off * (w / 120); const dd = ((deg % 360) + 360) % 360;
      c.strokeStyle = 'rgba(190,230,255,0.7)'; c.beginPath(); c.moveTo(x, y + (dd % 15 === 0 ? -4 : 0)); c.lineTo(x, y + 6); c.stroke();
      if (labels[dd] !== undefined) this.text(labels[dd], x, y - 6, 15, '#ffffff', 'center', 700);
      else if (dd % 15 === 0) this.text(String(dd), x, y - 6, 12, 'rgba(190,230,255,0.8)', 'center');
    }
    if (g.waypoint) {
      const to = g.waypoint.clone().sub(p.fs.pos); const brg = (Math.atan2(to.x, -to.z) * 180 / Math.PI + 360) % 360; const off = clamp(((brg - heading + 540) % 360) - 180, -62, 62);
      const x = cx + off * (w / 120); c.fillStyle = pal.accent; c.beginPath(); c.moveTo(x, y + 6); c.lineTo(x - 7, y - 10); c.lineTo(x + 7, y - 10); c.closePath(); c.fill();
    }
    c.restore();
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(cx, y + 12); c.lineTo(cx - 5, y + 20); c.lineTo(cx + 5, y + 20); c.closePath(); c.fill();
    this.text(String(Math.round(heading)).padStart(3, '0') + '°', cx, y + 36, 15, '#fff', 'center', 700);
    if (g.waypoint) { const dist = g.waypoint.distanceTo(p.fs.pos); this.text(`HEDEF ${dist > 1000 ? (dist / 1000).toFixed(1) + ' km' : Math.round(dist) + ' m'}`, cx, y + 54, 15, pal.accent, 'center', 700); }
    this.text(g.locationName, cx, y + (g.waypoint ? 72 : 54), 14, 'rgba(190,225,255,0.75)', 'center');
  }

  private drawRadar(x: number, y: number, r: number, pal: ReturnType<typeof palette>) {
    const g = this.g; const c = this.ctx; const p = g.p; const veh = p.form === 'vehicle';
    const range = veh ? 1100 : 220;
    c.fillStyle = 'rgba(6,14,24,0.55)'; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(120,200,255,0.5)'; c.lineWidth = 1; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke(); c.beginPath(); c.arc(x, y, r * 0.5, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.moveTo(x - r, y); c.lineTo(x + r, y); c.moveTo(x, y - r); c.lineTo(x, y + r); c.strokeStyle = 'rgba(120,200,255,0.18)'; c.stroke();
    const fwd = g.aimDir(); const yaw = Math.atan2(-fwd.x, -fwd.z);
    const s = Math.sin(yaw); const co = Math.cos(yaw);
    const plot = (pos: THREE.Vector3, col: string, size: number, tri = false) => {
      const dx = pos.x - p.fs.pos.x; const dz = pos.z - p.fs.pos.z;
      // ekran sağı = +x yerel; yaw döndür
      const lx = dx * co - dz * s; const lz = dx * s + dz * co;
      let px = lx / range * r; let pz = lz / range * r; const d = Math.hypot(px, pz); const edge = d > r - 4;
      if (edge) { px = px / d * (r - 4); pz = pz / d * (r - 4); }
      c.fillStyle = col; c.globalAlpha = edge ? 0.55 : 1;
      if (tri) { c.beginPath(); c.moveTo(x + px, y + pz - size); c.lineTo(x + px - size, y + pz + size); c.lineTo(x + px + size, y + pz + size); c.fill(); }
      else { c.beginPath(); c.arc(x + px, y + pz, size, 0, Math.PI * 2); c.fill(); }
      c.globalAlpha = 1;
    };
    for (const e of g.combat.enemies) { if (!e.alive || e.hacked > 0) continue; plot(e.pos, pal.enemy, e.def.id === 'boss' ? 5 : 2.6, e.def.flying); }
    for (const a of g.combat.allies) if (a.down <= 0) plot(a.pos, pal.ally, 3);
    if (g.waypoint) plot(g.waypoint, pal.accent, 3.5, true);
    for (const pod of g.missions.pods) if (!pod.taken) plot(pod.pos, '#ff7a60', 3);
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(x, y - 6); c.lineTo(x - 4, y + 5); c.lineTo(x + 4, y + 5); c.closePath(); c.fill();
    this.text('RADAR', x, y + r + 16, 12, 'rgba(160,210,255,0.75)', 'center');
  }

  private drawStatus(pal: ReturnType<typeof palette>) {
    const g = this.g; const p = g.p; const H = this.H; const W = this.W; const veh = p.form === 'vehicle';
    const x = 215; let y = H - 62;
    this.bar(x, y, 280, 14, p.hp / p.maxHp, p.hp / p.maxHp < 0.3 ? pal.warn : pal.good, `ZIRH  ${Math.round(p.hp / p.maxHp * 100)}%`);
    y -= 30; this.bar(x, y, 280, 8, p.shield / p.maxShield, '#58b8ff', 'KALKAN');
    // ekip
    let sy = H - 170; this.text('EKİP', x, sy, 13, 'rgba(160,210,255,0.75)'); sy += 16;
    for (const a of g.combat.allies) {
      this.text(a.def.name, x, sy + 11, 15, a.down > 0 ? '#888' : '#fff', 'left', 700);
      this.bar(x + 80, sy + 1, 120, 10, a.down > 0 ? 0 : a.hp / a.maxHp, a.down > 0 ? '#555' : pal.ally);
      this.text(a.down > 0 ? 'GERİ ÇEKİLDİ' : '', x + 208, sy + 11, 11, '#ff9', 'left');
      sy += 20;
    }
    if (g.combat.allies.length) { const cm = ({ follow: 'TAKİP', defend: 'SAVUN', focus: 'ODAK' } as Record<string, string>)[g.combat.command]; this.text(`G: Komut — ${cm}`, x, sy + 12, 13, pal.accent); }
    // sağ alt: silah / yetenek
    const rx = W - 300; let ry = H - 62;
    const w = veh ? p.weapon : currentWeapon(p);
    this.text(w.name.toUpperCase(), rx, ry - 22, 15, '#fff', 'left', 700);
    if (w.mag > 0) {
      this.text(p.reloadT > 0 ? 'DOLDURULUYOR…' : `${p.ammo} / ${w.mag}`, rx + 280, ry - 22, 15, p.ammo <= 3 ? pal.warn : '#fff', 'right', 700);
      this.bar(rx, ry, 280, 10, p.reloadT > 0 ? 1 - p.reloadT / w.reload : p.ammo / w.mag, '#ffd35a');
    } else this.bar(rx, ry, 280, 10, p.heat, p.overheated ? '#ff4a3a' : p.heat > 0.7 ? '#ff9a3a' : '#7ad8ff', p.overheated ? 'AŞIRI ISINMA' : 'ISI');
    ry -= 56;
    const abil = veh ? p.def.air : p.def.ability; const cdv = veh ? p.airCd : p.abilityCd; const cdMax = abil.cooldown * p.mult.cd;
    this.bar(rx, ry, 280, 10, cdv > 0 ? 1 - cdv / cdMax : 1, cdv > 0 ? '#5a7a9a' : pal.accent, `[${bindLabel('ability')}] ${abil.name.toUpperCase()}${cdv > 0 ? '  ' + cdv.toFixed(1) + ' sn' : '  HAZIR'}`);
    ry -= 44;
    if (veh) { this.bar(rx, ry, 280, 8, 1 - Math.max(0, p.missileCd) * 0, '#ff9a3a'); this.text(`FÜZE  ${p.missiles}`, rx, ry - 4, 13, 'rgba(255,200,140,0.95)'); }
    else { this.bar(rx, ry, 135, 8, 1 - p.dashCd / p.def.ground.dashCd, '#7ad8ff', 'ATILIM'); this.bar(rx + 145, ry, 135, 8, p.jetFuel / (p.def.ground.jet * p.mult.jet), '#b0ff7a', 'JET'); }
    if (p.def.modules) this.text(`MODÜL: ${currentWeapon(p).name}`, rx, ry - 26, 13, pal.accent);
    if (p.charge > 0) { this.bar(cx(W) - 90, this.H / 2 + 70, 180, 8, p.charge, '#ff7a5a', 'ŞARJ'); }
  }

  private drawEnemies(pal: ReturnType<typeof palette>, veh: boolean) {
    const g = this.g; const c = this.ctx; const p = g.p;
    const lock = p.lock as Enemy | null;
    for (const e of g.combat.enemies) {
      if (!e.alive || e.spawnT < 0.5) continue;
      const d = e.pos.distanceTo(g.cam.position); if (d > (veh ? 2200 : 260) || d < 3) continue;
      const top = e.pos.clone(); top.y += e.def.height * (e.def.flying ? 0.3 : 0.55) + 2;
      const s = this.project(top); if (!s.ok || s.behind) continue;
      const isLock = lock === e; const isSoft = g.combat.soft === e;
      const friendly = e.hacked > 0;
      const col = friendly ? pal.good : pal.enemy;
      if (veh || isLock || isSoft) {
        const sz = clamp(900 / d * (e.def.radius / 4), 10, 46);
        c.strokeStyle = isLock ? pal.warn : col; c.lineWidth = isLock ? 2.5 : 1.5; c.globalAlpha = isLock || isSoft ? 1 : 0.65;
        const b = sz * 0.35; const x0 = s.x - sz; const x1 = s.x + sz; const y0 = s.y - sz; const y1 = s.y + sz;
        c.beginPath(); c.moveTo(x0, y0 + b); c.lineTo(x0, y0); c.lineTo(x0 + b, y0); c.moveTo(x1 - b, y0); c.lineTo(x1, y0); c.lineTo(x1, y0 + b);
        c.moveTo(x0, y1 - b); c.lineTo(x0, y1); c.lineTo(x0 + b, y1); c.moveTo(x1 - b, y1); c.lineTo(x1, y1); c.lineTo(x1, y1 - b); c.stroke(); c.globalAlpha = 1;
        if (isLock || isSoft) {
          this.text(`${e.def.name.toUpperCase()}  ${Math.round(d)} m`, s.x, y0 - 8, 14, isLock ? pal.warn : '#fff', 'center', 700);
          this.bar(s.x - 30, y1 + 6, 60, 5, e.hp / e.maxHp, col);
        }
      } else if (!veh) {
        if (e.hp < e.maxHp || e.def.id === 'elite' || e.def.id === 'boss' || e.revealed > 0) this.bar(s.x - 24, s.y - 8, 48, 5, e.hp / e.maxHp, col);
        if (e.def.id === 'shield' && e.shieldHp > 0) this.bar(s.x - 24, s.y - 14, 48, 3, e.shieldHp / 220, '#70b0ff');
      }
      if (e.marked > 0) { c.strokeStyle = '#ff3030'; c.lineWidth = 2; c.beginPath(); c.arc(s.x, s.y + 6, 14, 0, Math.PI * 2); c.stroke(); this.text('İŞARETLİ', s.x, s.y + 32, 11, '#ff6060', 'center', 700); }
      if (e.tele > 0.3 && !veh && e.def.id !== 'repair') { this.text('!', s.x, s.y - 18, 22, '#ff4a3a', 'center', 800); }
    }
    // dostlar için işaret
    for (const a of g.combat.allies) {
      if (a.down > 0) continue; const s = this.project(a.pos.clone().add(new THREE.Vector3(0, 6, 0))); if (!s.ok || s.behind) continue;
      this.text('▼ ' + a.def.name, s.x, s.y, 13, pal.ally, 'center', 700);
    }
    // hedefe yönelik uçuş: kilitlenmiş hedef işaretçi dışı ise ok
    if (lock && veh) { const s = this.project(lock.pos); if (!s.ok || s.behind) this.edgeArrow(lock.pos, pal.warn); }
  }

  private edgeArrow(w: THREE.Vector3, col: string) {
    const c = this.ctx; const cx = this.W / 2; const cy = this.H / 2;
    const v = w.clone().sub(this.g.cam.position).applyQuaternion(this.g.cam.quaternion.clone().invert());
    const a = Math.atan2(v.y, v.x); const x = cx + Math.cos(a) * Math.min(this.W, this.H) * 0.4; const y = cy - Math.sin(a) * Math.min(this.W, this.H) * 0.4;
    c.save(); c.translate(x, y); c.rotate(-a); c.fillStyle = col; c.beginPath(); c.moveTo(14, 0); c.lineTo(-8, -9); c.lineTo(-8, 9); c.closePath(); c.fill(); c.restore();
  }

  private drawFlight(cx: number, cy: number, pal: ReturnType<typeof palette>, blink: boolean) {
    const g = this.g; const c = this.ctx; const p = g.p; const fs = p.fs; const H = this.H;
    // yapay ufuk
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(fs.quat); const right = new THREE.Vector3(1, 0, 0).applyQuaternion(fs.quat);
    const pitch = Math.asin(clamp(fwd.y, -1, 1)); const roll = Math.atan2(right.y, new THREE.Vector3(0, 1, 0).applyQuaternion(fs.quat).y);
    if (g.camView === 0) {
      c.save(); c.translate(cx, cy); c.rotate(-roll);
      const py = pitch * (H / (g.cam.fov * Math.PI / 180));
      c.strokeStyle = 'rgba(120,230,255,0.55)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(-170, py); c.lineTo(-60, py); c.moveTo(60, py); c.lineTo(170, py); c.stroke();
      for (const d of [-20, -10, 10, 20]) { const yy = py + d * (Math.PI / 180) * (H / (g.cam.fov * Math.PI / 180)); c.beginPath(); c.moveTo(-40, yy); c.lineTo(40, yy); c.strokeStyle = 'rgba(120,230,255,0.3)'; c.stroke(); this.text(String(Math.abs(d)), 52, yy + 4, 11, 'rgba(120,230,255,0.5)'); }
      c.restore();
    }
    // nişangâh
    c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 2;
    c.beginPath(); c.arc(cx, cy, 14, 0, Math.PI * 2); c.moveTo(cx - 26, cy); c.lineTo(cx - 14, cy); c.moveTo(cx + 14, cy); c.lineTo(cx + 26, cy); c.moveTo(cx, cy - 26); c.lineTo(cx, cy - 14); c.stroke();
    // hız vektörü
    if (fs.vel.length() > 5) {
      const sp = this.project(fs.pos.clone().add(fs.vel.clone().add(fs.slip).normalize().multiplyScalar(300)));
      if (sp.ok && !sp.behind) { c.strokeStyle = pal.good; c.lineWidth = 2; c.beginPath(); c.arc(sp.x, sp.y, 9, 0, Math.PI * 2); c.moveTo(sp.x - 18, sp.y); c.lineTo(sp.x - 9, sp.y); c.moveTo(sp.x + 9, sp.y); c.lineTo(sp.x + 18, sp.y); c.moveTo(sp.x, sp.y - 9); c.lineTo(sp.x, sp.y - 16); c.stroke(); }
    }
    // öncü işareti
    const tgt = (p.lock as Enemy | null) ?? g.combat.soft;
    if (tgt && tgt.alive) {
      const lp = this.project(g.combat.lead);
      if (lp.ok && !lp.behind) { c.strokeStyle = p.lock ? pal.warn : '#fff'; c.lineWidth = 2; c.beginPath(); c.arc(lp.x, lp.y, 8, 0, Math.PI * 2); c.stroke(); c.beginPath(); c.arc(lp.x, lp.y, 1.5, 0, Math.PI * 2); c.stroke(); }
    }
    // hız / irtifa / gaz
    const lx = 150; const ly = cy - 40;
    this.text('HIZ', lx, ly - 22, 13, 'rgba(160,210,255,0.8)', 'right'); this.text(String(Math.round(fs.vel.length())), lx, ly + 10, 38, '#fff', 'right', 700); this.text('m/sn', lx, ly + 28, 13, 'rgba(160,210,255,0.8)', 'right');
    this.bar(lx + 12, ly - 34, 8, 110, 1, '#1a2a3a'); c.fillStyle = fs.boosting ? '#ffb040' : '#58d0ff'; const k = clamp(fs.throttle, 0, 1); c.fillRect(lx + 13, ly - 34 + 110 - 108 * k, 6, 108 * k);
    this.text('GAZ ' + Math.round(fs.throttle * 100) + '%', lx + 12, ly + 90, 12, 'rgba(160,210,255,0.8)', 'center');
    const alt = fs.pos.y - Math.max(g.groundUnder(fs.pos), -500);
    const rxp = this.W - 150;
    this.text('İRTİFA', rxp, ly - 22, 13, 'rgba(160,210,255,0.8)', 'left'); this.text(String(Math.round(g.groundUnder(fs.pos) > -1e8 ? alt : fs.pos.y)), rxp, ly + 10, 38, '#fff', 'left', 700); this.text(g.groundUnder(fs.pos) > -1e8 ? 'm (zemin)' : 'm (mutlak)', rxp, ly + 28, 13, 'rgba(160,210,255,0.8)', 'left');
    this.text(g.atmNow > 0.5 ? 'ATMOSFER' : g.atmNow > 0.1 ? 'ATMOSFER SINIRI' : 'UZAY — 6 SERBESTLİK', rxp, ly + 50, 13, g.atmNow > 0.5 ? '#9fe' : '#fb8', 'left', 700);
    // takviye
    const bw = 360; const bx = cx - bw / 2; const by = this.H - 58;
    this.bar(bx, by, bw, 14, fs.boost / 100, fs.boostLock ? '#ff4a3a' : fs.boosting ? '#ffb040' : '#4fe1ff', `TAKVİYE  ${Math.round(fs.boost)}%${fs.boostLock ? '  — YENİLENİYOR' : ''}`);
    if (fs.boost < 25 && blink && !fs.boostLock) this.text('DÜŞÜK TAKVİYE', cx, by - 22, 15, pal.warn, 'center', 700);
    if (fs.grounded) this.text('YERDESİN — E: robot formu · W: gaz · Boşluk: dikey kalkış', cx, this.H - 90, 16, '#9fe', 'center', 700);
    else if (alt < 60 && fs.vel.length() < 80 && g.atmNow > 0.3) this.text(`İNİŞ: ${Math.round(alt)} m — Ctrl alçalır, S yavaşlatır`, cx, this.H - 90, 16, '#9fe', 'center', 700);
    void blink;
  }

  private drawRobot(cx: number, cy: number, pal: ReturnType<typeof palette>, blink: boolean) {
    const c = this.ctx; const g = this.g; const p = g.p;
    const spread = 12 + (g.aimHeld ? 0 : 8) + Math.hypot(p.rv.x, p.rv.z) * 0.4;
    c.strokeStyle = 'rgba(255,255,255,0.92)'; c.lineWidth = 2;
    c.beginPath(); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { c.moveTo(cx + dx * spread, cy + dy * spread); c.lineTo(cx + dx * (spread + 9), cy + dy * (spread + 9)); } c.stroke();
    c.fillStyle = '#fff'; c.beginPath(); c.arc(cx, cy, 1.8, 0, Math.PI * 2); c.fill();
    if (p.cloak > 0) this.text(`GİZLİ ${p.cloak.toFixed(1)}`, cx, cy + 60, 16, '#c8a0ff', 'center', 700);
    if (p.overdrive > 0) this.text(`AŞIRI YÜKLEME ${p.overdrive.toFixed(1)}`, cx, cy + 80, 15, pal.accent, 'center', 700);
    if (p.shield <= 0 && p.hp / p.maxHp < 0.3 && blink) this.text('ZIRH KRİTİK', cx, cy + 100, 20, pal.warn, 'center', 800);
    // iniş / yaklaşım
    void g;
  }

  private drawWarnings(cx: number, pal: ReturnType<typeof palette>, blink: boolean) {
    const g = this.g; const p = g.p; let y = 150;
    const lines: [string, string][] = [];
    if (g.combat.warnMissile > 0) lines.push(['⚠ GELEN FÜZE — Q: karşı önlem!', pal.warn]);
    if (g.combat.warnLock > 0) lines.push(['⚠ KİLİTLENİYOR — manevra yap!', pal.enemy]);
    if (p.overheated) lines.push(['AŞIRI ISINMA — silah soğuyor', pal.warn]);
    if (p.fs.pos.y - g.groundUnder(p.fs.pos) < 25 && p.form === 'vehicle' && !p.fs.grounded && p.fs.vel.y + p.fs.slip.y < -25) lines.push(['ÇARPMA UYARISI — yüksel!', pal.enemy]);
    if (g.hazardMsg) lines.push([g.hazardMsg, pal.warn]);
    for (const [t, col] of lines) { if (blink || t.startsWith('AŞIRI')) this.text(t, cx, y, 22, col, 'center', 800); y += 28; }
  }

  private drawHitMarker(cx: number, cy: number) {
    const c = this.ctx; if (this.hit.t <= 0) return;
    this.hit.t -= 0.016;
    const col = this.hit.shield ? '#70b0ff' : this.hit.kill ? '#ff4a3a' : this.hit.crit ? '#ffe060' : '#ffffff';
    c.strokeStyle = col; c.lineWidth = this.hit.kill ? 3 : 2; const s = this.hit.kill ? 16 : 10;
    c.beginPath(); for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { c.moveTo(cx + dx * 6, cy + dy * 6); c.lineTo(cx + dx * s, cy + dy * s); } c.stroke();
  }

  private drawIndicators(cx: number, cy: number, dt: number, pal: ReturnType<typeof palette>) {
    const c = this.ctx; const fwd = this.g.aimDir(); const yaw = Math.atan2(-fwd.x, -fwd.z);
    for (let i = this.indicators.length - 1; i >= 0; i--) {
      const it = this.indicators[i]; it.t -= dt; if (it.t <= 0) { this.indicators.splice(i, 1); continue; }
      const a = Math.atan2(it.dir.x, -it.dir.z) - (-yaw) + Math.PI; // ekran açısı
      const ang = Math.atan2(-it.dir.x, -it.dir.z) - yaw; const ax = Math.sin(ang); const ay = -Math.cos(ang);
      void a;
      c.save(); c.translate(cx + ax * 150, cy + ay * 150); c.rotate(Math.atan2(ay, ax) + Math.PI / 2); c.globalAlpha = Math.min(1, it.t);
      c.fillStyle = pal.enemy; c.beginPath(); c.moveTo(0, -16); c.lineTo(-14, 10); c.lineTo(14, 10); c.closePath(); c.fill(); c.restore(); c.globalAlpha = 1;
    }
  }

  private drawBoss(cx: number, b: Enemy, pal: ReturnType<typeof palette>) {
    const w = 520; const x = cx - w / 2; const y = 128;
    this.text(b.def.name.toUpperCase() + (b.phase === 2 ? '  — 2. EVRE' : ''), cx, y - 6, 20, '#ffd0c0', 'center', 800);
    this.bar(x, y, w, 12, b.hp / b.maxHp, pal.enemy);
    if (b.state === 'stumble') this.text('SARSILDI — SIRTINDAKİ ÇEKİRDEĞE VUR!', cx, y + 34, 18, pal.accent, 'center', 800);
    else if (b.state === 'slam') this.text('YER DARBESİ — ZIPLA veya ÇIK!', cx, y + 34, 18, pal.warn, 'center', 800);
    else if (b.state === 'missiles') this.text('FÜZE YAĞMURU — füzeleri vur!', cx, y + 34, 18, pal.warn, 'center', 800);
    else if (b.state === 'charge_wind' || b.state === 'charge') this.text('HÜCUM — YANA ATIL!', cx, y + 34, 18, pal.warn, 'center', 800);
  }

  private drawPrompts(cx: number, H: number) {
    const g = this.g; const c = this.ctx; const p = g.p; const pad = g.input.usingPad;
    const prompts: string[] = [];
    if (g.prompt) prompts.push(g.prompt);
    if (prompts.length) { this.text(prompts.join('   ·   '), cx, H - 120, 20, '#ffe9a0', 'center', 700); }
    const line = p.form === 'vehicle'
      ? (pad ? 'Sol çubuk: gaz/yatış · Sağ çubuk: yön · RB takviye · Y dönüş · B kamera · RT ateş · LT füze' :
        `${bindLabel('forward')}/${bindLabel('back')} gaz · Fare yön · ${bindLabel('left')}/${bindLabel('right')} yatış · ${bindLabel('strafeL')}/${bindLabel('strafeR')} yanal · ${bindLabel('up')}/${bindLabel('down')} dikey · ${bindLabel('boost')} takviye · ${bindLabel('ability')} özel · ${bindLabel('transform')} dönüş · ${bindLabel('camera')} kamera · ${bindLabel('interact')} kilit · ${bindLabel('aim')} füze`)
      : (pad ? 'Sol çubuk: hareket · Sağ çubuk: bakış · A zıpla/jet · RB atılım · LB yetenek · Y dönüş · B kamera · X etkileşim' :
        `${bindLabel('forward')}${bindLabel('left')}${bindLabel('back')}${bindLabel('right')} hareket · ${bindLabel('up')} zıpla/jet · ${bindLabel('boost')} atılım · ${bindLabel('down')} çömel · ${bindLabel('ability')} yetenek · ${bindLabel('transform')} dönüş · ${bindLabel('camera')} kamera · ${bindLabel('reload')} doldur · ${bindLabel('interact')} etkileşim · ${bindLabel('squad')} komut · ${bindLabel('map')} harita`);
    c.globalAlpha = 0.65; this.text(line, cx, H - 14, 13, '#bfe4ff', 'center', 500); c.globalAlpha = 1;
  }
}

const cx = (W: number) => W / 2;
