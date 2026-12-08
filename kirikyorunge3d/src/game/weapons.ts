import * as THREE from 'three';
import type { Game } from './engine';
import type { Enemy } from './combat';
import { audio } from './audio';
import { airWeapon, currentWeapon } from './player';
import { settings, say } from './store';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** Işının düşmana en yakın geçtiği noktayı bulur */
function rayEnemy(g: Game, o: THREE.Vector3, d: THREE.Vector3, range: number, pierce = false): { e: Enemy; t: number; point: THREE.Vector3 }[] {
  const out: { e: Enemy; t: number; point: THREE.Vector3 }[] = [];
  const v = V();
  for (const e of g.combat.enemies) {
    if (!e.alive || e.spawnT < 0.6) continue;
    const c = e.def.flying ? e.pos : v.copy(e.pos);
    const toE = V().subVectors(c, o); const t = toE.dot(d);
    if (t < 0 || t > range) continue;
    const closest = V().copy(o).addScaledVector(d, t);
    const dist = closest.distanceTo(c);
    if (dist < e.def.radius + 1.2) out.push({ e, t, point: closest });
  }
  out.sort((a, b) => a.t - b.t);
  return pierce ? out : out.slice(0, 1);
}

export function updatePlayerWeapon(g: Game, dt: number) {
  const p = g.p; const inp = g.input; const veh = p.form === 'vehicle';
  const base = currentWeapon(p); const w = veh ? airWeapon(base) : base;
  p.weapon = w;
  const held = inp.isDown('fire') && g.canAct();
  const released = !held && p.charge > 0;
  p.fireCd -= dt;
  // ısı soğutma
  if (p.heatDelay > 0) p.heatDelay -= dt;
  else if (w.mag === 0 || true) { p.heat = Math.max(0, p.heat - (p.overheated ? 0.32 : 0.5) * dt); if (p.overheated && p.heat < 0.3) { p.overheated = false; audio.play('lowBoost', 0.4); } }
  // şarjör
  if (w.mag > 0) {
    if (p.reloadT > 0) { p.reloadT -= dt; if (p.reloadT <= 0) { p.ammo = w.mag; audio.play('ok', 0.4); } }
    else if (p.ammo <= 0) startReload(g);
  }
  // minigun ısınma
  if (w.spinUp > 0) p.spin = held && !p.overheated ? Math.min(1, p.spin + dt / w.spinUp) : Math.max(0, p.spin - dt * 1.1);
  if (p.overdrive > 0) p.overdrive -= dt;
  if (p.cloak > 0) p.cloak -= dt;
  const mul = (p.overdrive > 0 ? 1.4 : 1);
  if (w.kind === 'charge') {
    if (held && !p.overheated && p.fireCd <= 0 && p.reloadT <= 0) p.charge = Math.min(1, p.charge + dt / w.charge);
    if (released || (!held && p.charge > 0)) {
      if (p.charge > 0.2) fireCharge(g, w, p.charge);
      p.charge = 0;
    }
    return;
  }
  if (!held || p.overheated || p.reloadT > 0 || p.fireCd > 0) return;
  if (w.spinUp > 0 && p.spin < 0.45) return;
  if (w.mag > 0 && p.ammo <= 0) return;
  const rate = w.rate * mul * (w.spinUp > 0 ? 0.45 + 0.55 * p.spin : 1);
  p.fireCd = 1 / rate;
  fire(g, w);
  if (w.mag > 0) p.ammo -= Math.max(1, w.pellets);
  else {
    const reduce = 1 - 0.05 * (p.mult.dmg - 1) * 10;
    p.heat += w.heat * (p.def.id === 'volkan' ? 0.55 : 1) * reduce; p.heatDelay = 0.35;
    if (p.heat >= 1) { p.heat = 1; p.overheated = true; audio.play('warn', 0.5); g.toast('Silah aşırı ısındı!', 'warn'); }
  }
}

export function startReload(g: Game) {
  const p = g.p; const w = p.form === 'vehicle' ? airWeapon(currentWeapon(p)) : currentWeapon(p);
  if (w.mag > 0 && p.reloadT <= 0 && p.ammo < w.mag) { p.reloadT = w.reload; audio.play('ui', 0.5); }
}

function projKind(w: ReturnType<typeof currentWeapon>): 'bolt' | 'missile' | 'orb' {
  if (w.splash > 0 && w.homing > 0) return 'missile';
  if (w.splash > 0 || w.effect === 'stun' || w.effect === 'gravity') return 'orb';
  return 'bolt';
}

function fire(g: Game, w: ReturnType<typeof currentWeapon>) {
  const p = g.p; const c = g.combat;
  const veh = p.form === 'vehicle';
  const origin = g.aimOrigin(); const dir = g.aimDir();
  const muz = g.muzzlePos();
  // nişan noktası
  const hits = rayEnemy(g, origin, dir, veh ? 1200 : 500);
  const aimPt = V();
  if (hits.length) aimPt.copy(hits[0].e.def.flying ? hits[0].e.pos : hits[0].point); else aimPt.copy(origin).addScaledVector(dir, veh ? 900 : 260);
  const tgt = (p.lock as Enemy | null) ?? c.soft;
  if (settings.aimAssist && tgt && tgt.alive && w.kind !== 'cone' && w.kind !== 'drill') {
    const k = veh ? (p.lock ? 0.75 : 0.45) : 0.18; aimPt.lerp(c.lead, k);
  }
  const aiming = !veh && g.aimHeld;
  const spreadMul = (aiming ? 0.45 : 1) * (p.crouch > 0.5 ? 0.7 : 1) * (w.spinUp > 0 ? 1.4 - 0.4 * p.spin : 1) * (!veh && Math.hypot(p.rv.x, p.rv.z) > 6 ? 1.25 : 1);
  const dmg = w.damage * p.mult.dmg * (p.overdrive > 0 ? 1.5 : 1);
  const snd = w.sound;
  audio.play(snd, 0.8);
  g.recoil(w.kind === 'projectile' && w.damage > 30 ? 0.5 : 0.18);
  g.input.rumble(0.25, 50);
  g.fx.add.emit(muz.x, muz.y, muz.z, 0, 0, 0, 0.07, 2.2, ((w.color >> 16) & 255) / 255, ((w.color >> 8) & 255) / 255, (w.color & 255) / 255, 0.9, 0, 0, 0);

  switch (w.kind) {
    case 'projectile': {
      const kind = projKind(w);
      for (let i = 0; i < w.pellets; i++) {
        const d = V().subVectors(aimPt, muz).normalize();
        const s = w.spread * spreadMul;
        d.x += rnd(-s, s); d.y += rnd(-s, s); d.z += rnd(-s, s); d.normalize();
        const pos = muz.clone(); if (w.pellets > 1 && kind === 'missile') pos.add(V(rnd(-1.5, 1.5), rnd(-1, 1), rnd(-1.5, 1.5)));
        c.spawnProj({ kind, owner: 'p', pos, vel: d.multiplyScalar(w.speed).add(veh ? p.fs.vel.clone().multiplyScalar(0.5) : V()), dmg: dmg, splash: w.splash, effect: w.effect, homing: w.homing * (veh && !p.lock ? 0.6 : 1), target: tgt && tgt.alive ? tgt : null, color: w.color, life: Math.max(1.2, w.range / w.speed + 0.5), rad: kind === 'bolt' ? 1.2 : 2.2 });
      }
      break;
    }
    case 'lob': {
      const d = V().subVectors(aimPt, muz).normalize(); d.y += 0.22; d.normalize();
      c.spawnProj({ kind: 'mine', owner: 'p', pos: muz.clone(), vel: d.multiplyScalar(w.speed), dmg, splash: w.splash, color: w.color, life: 12, grav: 38, arm: 0.8, rad: 2 });
      break;
    }
    case 'hitscan': case 'chain': {
      const d = V().subVectors(aimPt, muz).normalize(); const s = w.spread * spreadMul; d.x += rnd(-s, s); d.y += rnd(-s, s); d.normalize();
      const hh = rayEnemy(g, muz, d, w.range);
      let end = muz.clone().addScaledVector(d, w.range);
      if (hh.length) {
        const h = hh[0]; end = h.point.clone();
        c.damageEnemy(h.e, dmg, { from: p.fs.pos, point: h.point, effect: w.effect });
        if (w.kind === 'chain') c.chainFrom(h.e, dmg * 0.7, w.chain, w.color);
        g.fx.spark(h.point, 5, w.color, 20, 0.3);
      } else { const gy = g.uni.groundAt(end.x, end.z); if (end.y < gy) { end.y = gy; g.fx.puff(end, 1, 2); } g.fx.spark(end, 3, w.color, 10, 0.2); }
      g.fx.beam(muz, end, w.color, w.kind === 'chain' ? 0.12 : 0.1, w.kind === 'chain' ? 1.2 : 0);
      break;
    }
    case 'cone': {
      const cosA = Math.cos(w.spread);
      for (const e of c.enemies) {
        if (!e.alive) continue; const to = V().subVectors(e.pos, origin); const dist = to.length(); if (dist > w.range) continue;
        if (to.normalize().dot(dir) > cosA) c.damageEnemy(e, dmg * (1 - dist / w.range * 0.5), { from: origin, point: e.pos, effect: w.effect, force: 20, ignoreShield: dist < 14 });
      }
      for (let i = 0; i < 6; i++) { const q = muz.clone().addScaledVector(dir, 8 + i * 6); g.fx.ring(q, w.color, 3 + i * 3, 0.25 + i * 0.03, false); if (i > 3) break; }
      break;
    }
    case 'drill': {
      const cosA = 0.72;
      let any = false;
      for (const e of c.enemies) {
        if (!e.alive) continue; const to = V().subVectors(e.pos, origin); const dist = to.length() - e.def.radius; if (dist > w.range) continue;
        if (to.normalize().dot(dir) > cosA) { c.damageEnemy(e, dmg, { from: origin, point: e.pos, ignoreShield: true }); any = true; }
      }
      const tip = muz.clone().addScaledVector(dir, 10);
      g.fx.spark(tip, any ? 6 : 2, w.color, 24, 0.3); g.fx.beam(muz, tip, w.color, 0.06, 0.6);
      break;
    }
  }
}

function fireCharge(g: Game, w: ReturnType<typeof currentWeapon>, charge: number) {
  const p = g.p; const c = g.combat;
  const origin = g.aimOrigin(); const dir = g.aimDir(); const muz = g.muzzlePos();
  const tgt = (p.lock as Enemy | null) ?? c.soft;
  const aimPt = origin.clone().addScaledVector(dir, 800);
  if (settings.aimAssist && tgt && tgt.alive) aimPt.lerp(c.lead, p.form === 'vehicle' ? 0.7 : 0.15);
  const d = V().subVectors(aimPt, muz).normalize();
  const hits = rayEnemy(g, muz, d, w.range, true);
  const dmg = w.damage * p.mult.dmg * (0.3 + 0.7 * charge) * (p.overdrive > 0 ? 1.5 : 1);
  const end = muz.clone().addScaledVector(d, w.range);
  for (const h of hits) c.damageEnemy(h.e, dmg, { from: p.fs.pos, point: h.point, ignoreShield: charge > 0.9 });
  g.fx.beam(muz, end, w.color, 0.25, 0); g.fx.beam(muz, end, 0xffffff, 0.12, 0);
  for (let i = 0; i < 8; i++) g.fx.ring(muz.clone().addScaledVector(d, 6 + i * 14), w.color, 3, 0.2, false);
  audio.play('rail', 1); g.recoil(1.6); g.shake(0.4); g.input.rumble(0.8, 140);
  p.fireCd = 1 / w.rate; p.heat += w.heat * charge; p.heatDelay = 0.4;
  if (p.heat >= 1) { p.heat = 1; p.overheated = true; }
}

// ---------------------------------------------------------------- füze
export function fireMissile(g: Game) {
  const p = g.p; const c = g.combat;
  if (p.missiles <= 0 || p.missileCd > 0) { if (p.missiles <= 0) audio.play('lowBoost', 0.4); return; }
  const tgt = (p.lock as Enemy | null) ?? c.soft;
  p.missiles--; p.missileCd = 0.5; if (p.missileRegen <= 0) p.missileRegen = 6;
  const muz = g.muzzlePos(); const d = g.aimDir().clone();
  c.spawnProj({ kind: 'missile', owner: 'p', pos: muz.clone().addScaledVector(V(0, -2, 0), 1), vel: d.multiplyScalar(300).add(p.fs.vel.clone().multiplyScalar(0.6)), dmg: 75 * p.mult.dmg, splash: 13, homing: tgt ? 2.6 : 1.2, target: tgt && tgt.alive ? tgt : null, color: 0xffb040, life: 7, rad: 2.6 });
  audio.play('missile', 0.9); g.recoil(0.3);
}

export function acquireLock(g: Game) {
  const p = g.p; const c = g.combat;
  if (p.lock) { p.lock = null; audio.play('ui', 0.4); g.toast('Kilit bırakıldı', 'info'); return; }
  const origin = g.aimOrigin(); const dir = g.aimDir();
  let best: Enemy | null = null; let bs = 0.5;
  for (const e of c.enemies) {
    if (!e.alive) continue; const to = V().subVectors(e.pos, origin); const d = to.length(); if (d > 2000) continue;
    const ang = Math.acos(clamp(to.normalize().dot(dir), -1, 1)); if (ang < bs) { bs = ang; best = e; }
  }
  if (best) { p.lock = best; audio.play('lock', 0.6); g.toast(`Hedef kilitlendi: ${best.def.name}`, 'info'); } else g.toast('Kilitlenecek hedef yok', 'warn');
}

// ---------------------------------------------------------------- yetenekler
export function slamImpact(g: Game) {
  const p = g.p; const c = g.combat; const pos = p.fs.pos.clone(); pos.y -= p.model.halfH - 0.5;
  c.aoe(pos, 26, 140 * p.mult.dmg, 'p', 'stun', pos);
  g.fx.ring(pos, 0xffa040, 26, 0.55); g.fx.ring(pos.clone().setY(pos.y + 1), 0xffffff, 18, 0.35); g.fx.explosion(pos.clone().setY(pos.y + 2), 2.2);
  g.fx.puff(pos, 10, 10, 0x6a6258, 12);
  g.shake(1.6); audio.play('slam', 1); g.input.rumble(1, 220);
  for (const b of g.world.barriers) if (b.obst.alive && b.pos.distanceTo(pos) < 34) g.breakBarrier(b.id);
}

export function drillTick(g: Game, dt: number) {
  const p = g.p; const c = g.combat;
  p.drillT -= dt;
  g.fx.spark(p.fs.pos.clone().addScaledVector(V(-Math.sin(p.yaw), 0, -Math.cos(p.yaw)), 5), 3, 0xffa13a, 30, 0.3);
  for (const e of c.enemies) {
    if (!e.alive || p.drillHit.has(e.id)) continue;
    if (e.pos.distanceTo(p.fs.pos) < 8 + e.def.radius) { p.drillHit.add(e.id); c.damageEnemy(e, (e.def.id === 'boss' ? 160 : 230) * p.mult.dmg, { from: p.fs.pos, point: e.pos, ignoreShield: true, effect: 'push' }); }
  }
  for (const b of g.world.barriers) if (b.obst.alive && b.pos.distanceTo(p.fs.pos) < 14) g.breakBarrier(b.id);
}

export function useAbility(g: Game): boolean {
  const p = g.p; const c = g.combat; const def = p.def; const ab = def.ability;
  if (p.abilityCd > 0 || !g.canAct()) { if (p.abilityCd > 0) audio.play('lowBoost', 0.3); return false; }
  const cd = ab.cooldown * p.mult.cd;
  const fwd = V(-Math.sin(p.yaw), 0, -Math.cos(p.yaw));
  const gp = V(p.fs.pos.x, g.groundUnder(p.fs.pos) + 0.3, p.fs.pos.z);
  let ok = true;
  switch (ab.id) {
    case 'dashBurst': p.burstLeft = 3; p.burstT = 0; p.invuln = Math.max(p.invuln, 0.95); break;
    case 'energyShield': c.addZone('shield', gp.clone().addScaledVector(fwd, 10), p.yaw, ab.duration, 10, 700 * p.mult.hp); audio.play('shield', 0.9); break;
    case 'cloakScan': {
      p.cloak = ab.duration; g.fx.ring(p.fs.pos.clone(), def.glow, 120, 0.9, false);
      let n = 0; for (const e of c.enemies) if (e.alive && e.pos.distanceTo(p.fs.pos) < 240) { e.revealed = 7; n++; }
      g.toast(n ? `${n} düşman tarandı — zayıf noktalar işaretlendi` : 'Yakında düşman yok', 'info'); break;
    }
    case 'groundSlam': p.slam = 'rise'; p.rv.y = 28; p.onGround = false; p.invuln = Math.max(p.invuln, 0.5); break;
    case 'sonicHover': {
      p.rv.y = def.ground.jump * 1.15; p.onGround = false; p.hover = ab.duration;
      c.aoe(p.fs.pos, 28, 35 * p.mult.dmg, 'p', 'push', p.fs.pos); g.fx.ring(p.fs.pos.clone(), 0x9affea, 28, 0.5, false); g.fx.ring(p.fs.pos.clone(), 0xffffff, 18, 0.35); audio.play('sonic', 1); break;
    }
    case 'teamBarrier': c.addZone('team', gp.clone().setY(p.fs.pos.y - 2), 0, ab.duration, 22, 1600 * p.mult.hp); audio.play('shield', 1); break;
    case 'hack': {
      const origin = g.aimOrigin(); const dir = g.aimDir(); let n = 0;
      for (const e of c.enemies) {
        if (!e.alive || e.def.id === 'boss') continue; const to = V().subVectors(e.pos, origin); const d = to.length(); if (d > 95) continue;
        if (to.normalize().dot(dir) < 0.85) continue;
        if (e.def.id === 'drone' || e.def.id === 'turret') { e.hacked = ab.duration; e.hasToken = false; n++; g.fx.ring(e.pos.clone(), 0x40ffa0, 8, 0.6, false); } else { e.stun = 3; n++; g.fx.beam(origin.clone().add(V(0, -1, 0)), e.pos.clone(), 0x40ffa0, 0.3, 1); }
      }
      g.toast(n ? `${n} makine etkilendi` : 'Hedef bulunamadı', n ? 'good' : 'warn'); if (!n) ok = false; break;
    }
    case 'magnetPull': {
      const origin = g.aimOrigin(); const dir = g.aimDir(); let n = 0;
      for (const e of c.enemies) {
        if (!e.alive || e.def.id === 'boss' || e.def.speed === 0) continue; const to = V().subVectors(e.pos, origin); const d = to.length(); if (d > 80) continue;
        if (to.normalize().dot(dir) < 0.55) continue;
        e.pullTo = p.fs.pos.clone().addScaledVector(dir, 6); e.pullT = 0.6; e.stun = 1.6; n++; c.damageEnemy(e, 15, { from: origin, point: e.pos }); g.fx.beam(origin.clone().add(V(0, -1, 0)), e.pos.clone(), 0xff6a5a, 0.35, 0.5);
      }
      g.fx.ring(origin.clone().addScaledVector(dir, 8), 0xff6a5a, 14, 0.4, false); if (!n) { g.toast('Çekilecek hedef yok', 'warn'); ok = false; } break;
    }
    case 'drill': p.drillT = 0.32; p.drillHit.clear(); p.rv.set(fwd.x * 85, 0, fwd.z * 85); p.invuln = Math.max(p.invuln, 0.45); audio.play('plasma', 1); break;
    case 'microdrones': p.droneT = ab.duration; break;
    case 'repairDrones': p.repairT = ab.duration; c.addZone('heal', gp, 0, ab.duration, 26, 0); break;
    case 'markShot': {
      const origin = g.aimOrigin(); const dir = g.aimDir(); const list: { e: Enemy; a: number }[] = [];
      for (const e of c.enemies) { if (!e.alive) continue; const to = V().subVectors(e.pos, origin); const d = to.length(); if (d > 500) continue; const a = Math.acos(clamp(to.normalize().dot(dir), -1, 1)); if (a < 0.6) list.push({ e, a }); }
      list.sort((x, y) => x.a - y.a); list.slice(0, 4).forEach((x) => { x.e.marked = ab.duration; x.e.revealed = ab.duration; g.fx.ring(x.e.pos.clone(), 0xff3030, 10, 0.6, false); });
      g.toast(list.length ? `${Math.min(4, list.length)} hedef işaretlendi (2× hasar)` : 'İşaretlenecek hedef yok', list.length ? 'good' : 'warn'); if (!list.length) ok = false; break;
    }
    case 'chainLightning': {
      const near = c.enemies.filter((e) => e.alive && e.pos.distanceTo(p.fs.pos) < 70).sort((a, b) => a.pos.distanceTo(p.fs.pos) - b.pos.distanceTo(p.fs.pos)).slice(0, 8);
      if (!near.length) { g.toast('Yakında düşman yok', 'warn'); ok = false; break; }
      let prev = p.fs.pos.clone().add(V(0, 1.5, 0));
      near.forEach((e) => { g.fx.beam(prev, e.pos.clone().setY(e.pos.y + 2), 0xfff070, 0.3, 1.5); c.damageEnemy(e, 95 * p.mult.dmg, { from: prev, point: e.pos, effect: 'stun', ignoreShield: true }); prev = e.pos.clone().setY(e.pos.y + 2); });
      audio.play('zap', 1); g.shake(0.4); break;
    }
    case 'gravityWell': {
      const origin = g.aimOrigin(); const dir = g.aimDir(); const pt = origin.clone().addScaledVector(dir, 48); pt.y = Math.max(g.groundUnder(pt) + 4, Math.min(pt.y, p.fs.pos.y + 10));
      c.addZone('well', pt, 0, ab.duration, 26, 0); audio.play('grav', 1); break;
    }
    case 'moduleSwap': {
      p.moduleIdx = (p.moduleIdx + 1) % (def.modules?.length ?? 1); p.overdrive = ab.duration; p.heat = 0; p.overheated = false;
      g.toast(`Modül: ${currentWeapon(p).name}`, 'good'); audio.play('ok', 0.8); break;
    }
  }
  if (!ok) return false;
  p.abilityCd = cd; audio.play('ability', 0.7); g.input.rumble(0.4, 100);
  say(def.name, ab.name + '!');
  return true;
}

export function useAirAbility(g: Game): boolean {
  const p = g.p; const c = g.combat; const ab = p.def.air;
  if (p.airCd > 0) { audio.play('lowBoost', 0.3); return false; }
  const cd = ab.cooldown * p.mult.cd;
  switch (ab.id) {
    case 'evade': {
      const dir = g.input.axis('left', 'right') || 1; const right = V(1, 0, 0).applyQuaternion(p.fs.quat);
      p.fs.slip.addScaledVector(right, 90 * dir); p.barrelT = 0.6; p.barrelDir = -dir; p.invuln = Math.max(p.invuln, 0.7); audio.play('boost', 0.6); break;
    }
    case 'flares': {
      let n = 0; for (const pr of c.projs) if (pr.active && pr.owner === 'e' && pr.kind === 'missile' && pr.pos.distanceTo(p.fs.pos) < 600) { pr.life = 0; pr.splash = 0; g.fx.explosion(pr.pos.clone(), 0.6, 0xffd060); n++; }
      for (let i = 0; i < 24; i++) g.fx.add.emit(p.fs.pos.x, p.fs.pos.y, p.fs.pos.z, rnd(-40, 40), rnd(-40, 40), rnd(-40, 40), 1.4, 2.2, 1, 0.8, 0.3, 1, 0.8, 5, 0);
      audio.play('flare', 1); g.toast(n ? `${n} füze imha edildi` : 'Karşı önlem atıldı', n ? 'good' : 'info'); break;
    }
    case 'cloak': p.cloak = 4; g.toast('Görünmezlik devrede', 'info'); break;
    case 'pulse': {
      let n = 0; for (const e of c.enemies) if (e.alive && e.pos.distanceTo(p.fs.pos) < 260) { e.stun = 3; n++; }
      g.fx.ring(p.fs.pos.clone(), 0x6dffa8, 260, 0.8, false); g.toast(`${n} düşman sersemletildi`, 'good'); audio.play('emp', 1); break;
    }
    case 'repair': g.healPlayer(p.maxHp * 0.3); g.toast('Acil onarım: zırh %30 yenilendi', 'good'); audio.play('ok', 0.8); break;
    case 'overdrive': p.overdrive = 6; g.toast('Aşırı yükleme: 6 sn', 'good'); audio.play('boost', 0.6); break;
    case 'mines': {
      for (let i = 0; i < 3; i++) c.spawnProj({ kind: 'mine', owner: 'p', pos: p.fs.pos.clone().addScaledVector(V(0, 0, 1).applyQuaternion(p.fs.quat), 8 + i * 6), vel: V(rnd(-3, 3), rnd(-3, 3), rnd(-3, 3)), dmg: 80 * p.mult.dmg, splash: 16, color: 0x6aff7a, life: 20, arm: 0.3, rad: 2 });
      audio.play('ok', 0.6); break;
    }
    case 'gravity': {
      let n = 0; for (const e of c.enemies) if (e.alive && e.pos.distanceTo(p.fs.pos) < 260) { e.slow = 4; n++; }
      g.fx.ring(p.fs.pos.clone(), 0x9a8aff, 260, 0.8, false); g.toast(`${n} düşman yavaşlatıldı`, 'good'); audio.play('grav', 1); break;
    }
  }
  p.airCd = cd; say(p.def.name, ab.name + '!');
  return true;
}
