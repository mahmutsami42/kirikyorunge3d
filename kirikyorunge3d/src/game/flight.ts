import * as THREE from 'three';
import type { FlightProfile } from '../data/types';

// Saf uçuş fiziği (arcade-simülasyon karması). Test edilebilir; render'dan bağımsız.
export interface FlightState {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  vel: THREE.Vector3;       // burna hizalanan ana hız
  slip: THREE.Vector3;      // yanal/dikey itiş + rüzgâr bileşeni
  throttle: number;
  boost: number;            // 0..100
  boosting: boolean;
  boostLock: boolean;
  boostDelay: number;
  pendYaw: number; pendPitch: number;
  angYaw: number; angPitch: number; angRoll: number;
  bank: number;             // görsel yatış
  grounded: boolean;
  slipstream: number;       // 0..1
}

export interface FlightInput {
  pitchKey: number; yawKey: number;     // klavye/çubuk -1..1
  roll: number;                          // -1 sol .. +1 sağ
  throttleAxis: number;                  // W/S
  brake: boolean;
  strafe: number; vertical: number;
  boost: boolean;
}

export interface FlightEnv {
  atm: number;                           // 0 uzay, 1 atmosfer
  ground: (x: number, z: number) => number;
  speedMul: number;                      // kıvrım hattı çarpanı
  wind: THREE.Vector3;
  assist: number;                        // 0..1 stabilizasyon
  advanced: boolean;
  turnMul: number; boostEff: number;     // yükseltme çarpanları
}

export interface FlightEvents { crash: number; touchdown: boolean; scrape: boolean }

export function newFlightState(): FlightState {
  return {
    pos: new THREE.Vector3(), quat: new THREE.Quaternion(), vel: new THREE.Vector3(), slip: new THREE.Vector3(),
    throttle: 0.4, boost: 100, boosting: false, boostLock: false, boostDelay: 0, pendYaw: 0, pendPitch: 0,
    angYaw: 0, angPitch: 0, angRoll: 0, bank: 0, grounded: false, slipstream: 0,
  };
}

const _f = new THREE.Vector3(); const _r = new THREE.Vector3(); const _u = new THREE.Vector3();
const _q = new THREE.Quaternion(); const _qa = new THREE.Quaternion(); const _d = new THREE.Vector3();
const AX = new THREE.Vector3(1, 0, 0); const AY = new THREE.Vector3(0, 1, 0); const AZ = new THREE.Vector3(0, 0, 1);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function stepFlight(s: FlightState, p: FlightProfile, inp: FlightInput, env: FlightEnv, dt: number, clearance = 3): FlightEvents {
  const ev: FlightEvents = { crash: 0, touchdown: false, scrape: false };
  _f.set(0, 0, -1).applyQuaternion(s.quat);
  _r.set(1, 0, 0).applyQuaternion(s.quat);
  _u.set(0, 1, 0).applyQuaternion(s.quat);
  const speed = s.vel.length();
  const atm = env.atm;

  // ---- Dönüş (fare bekleyen açı + klavye) ----
  const speedFrac = clamp(speed / (p.maxSpeed * p.boostMult), 0, 1);
  const maxAng = p.turn * env.turnMul * (1 - 0.22 * speedFrac) * (s.boosting ? 0.82 : 1);
  const lowSpeedAuth = p.vtol > 0.2 ? 1 : clamp(0.55 + speed / Math.max(30, p.stall), 0.55, 1) * (atm > 0.2 ? 1 : 1);
  const resp = (11 / Math.pow(p.mass, 0.65)) * (env.advanced ? 0.6 : 1);
  const mYaw = clamp(s.pendYaw * 9, -maxAng, maxAng);
  const mPitch = clamp(s.pendPitch * 9, -maxAng, maxAng);
  const dYaw = mYaw + inp.yawKey * maxAng * 0.75;
  const dPitch = mPitch + inp.pitchKey * maxAng * 0.75;
  const k = 1 - Math.exp(-resp * dt);
  const decay = env.advanced ? 0.12 : 1;
  const hasYaw = Math.abs(dYaw) > 0.001; const hasPitch = Math.abs(dPitch) > 0.001;
  s.angYaw += ((hasYaw ? dYaw * lowSpeedAuth : 0) - s.angYaw) * (hasYaw ? k : k * decay);
  s.angPitch += ((hasPitch ? dPitch * lowSpeedAuth : 0) - s.angPitch) * (hasPitch ? k : k * decay);
  const rollTarget = -inp.roll * p.roll;
  const hasRoll = Math.abs(inp.roll) > 0.01;
  s.angRoll += (rollTarget - s.angRoll) * (hasRoll ? k * 1.3 : k * decay * 0.9);

  // Atmosferde yatış → dönüş ve otomatik seviyeleme
  let autoYaw = 0; let autoRoll = 0;
  if (atm > 0.2 && !env.advanced) {
    autoYaw = _r.y * p.turn * 0.45 * atm * env.assist;
    if (!hasRoll) autoRoll = -_r.y * 1.8 * env.assist * atm;
  }

  const yawStep = (s.angYaw + autoYaw) * dt;
  const pitchStep = s.angPitch * dt;
  s.pendYaw -= mYaw * dt; // bekleyen açıyı tüket (sağa dönüş: pozitif pend)
  s.pendPitch -= mPitch * dt;
  s.pendYaw *= Math.exp(-dt * 2.5); s.pendPitch *= Math.exp(-dt * 2.5);
  s.pendYaw = clamp(s.pendYaw, -1.4, 1.4); s.pendPitch = clamp(s.pendPitch, -1.4, 1.4);

  // yerel eksenlerde dönüşleri uygula: pitch +X (burun yukarı), yaw -Y (sağa), roll Z
  _q.setFromAxisAngle(AX, pitchStep); s.quat.multiply(_q);
  _q.setFromAxisAngle(AY, -yawStep); s.quat.multiply(_q);
  _q.setFromAxisAngle(AZ, s.angRoll * dt + autoRoll * dt); s.quat.multiply(_q);
  s.quat.normalize();
  s.bank += ((-s.angYaw * 0.35 + s.angRoll * 0.1) - s.bank) * Math.min(1, dt * 6);

  // yeniden hesapla
  _f.set(0, 0, -1).applyQuaternion(s.quat);
  _r.set(1, 0, 0).applyQuaternion(s.quat);

  // ---- Takviye ----
  const wantBoost = inp.boost && !s.boostLock;
  if (wantBoost && s.boost > 0) {
    s.boosting = true;
    s.boost = Math.max(0, s.boost - p.boostDrain / env.boostEff * dt);
    s.boostDelay = 0.7;
    if (s.boost <= 0) { s.boostLock = true; s.boosting = false; }
  } else {
    s.boosting = false;
    if (s.boostDelay > 0) s.boostDelay -= dt;
    else {
      s.boost = Math.min(100, s.boost + p.boostRegen * env.boostEff * dt);
      if (s.boostLock && s.boost >= 22) s.boostLock = false;
    }
  }

  // ---- Gaz ve hız ----
  const minThr = p.vtol >= 0.3 ? -0.25 : 0;
  s.throttle = clamp(s.throttle + inp.throttleAxis * 0.55 * dt, minThr, 1);
  const bm = s.boosting ? p.boostMult : 1;
  const sm = env.speedMul;
  s.slipstream += ((sm > 1 ? 1 : 0) - s.slipstream) * Math.min(1, dt * 3);
  let target = (s.boosting ? 1 : Math.max(s.throttle, 0)) * p.maxSpeed * bm * sm;
  if (s.throttle < 0 && !s.boosting) target = s.throttle * p.maxSpeed * 0.3;
  if (inp.brake && !s.boosting) target = Math.min(target, 0);

  // yön hizalama
  const space = 1 - atm;
  let grip = atm * p.grip + space * p.spaceGrip * env.assist;
  if (env.advanced) grip *= 0.25;
  if (sm > 1) grip = Math.max(grip, 4);
  if (speed > 0.5) {
    _d.copy(s.vel).divideScalar(speed);
    const tgtDir = s.throttle < 0 && !s.boosting ? _f.clone().multiplyScalar(-1) : _f;
    _d.lerp(tgtDir, 1 - Math.exp(-grip * dt)).normalize();
  } else _d.copy(_f);

  let spd = speed;
  const fwdComp = s.vel.dot(_f);
  if (env.advanced && space > 0.5) {
    // Newton: gaz = itki, otomatik hız kontrolü yok
    spd = speed;
    s.vel.copy(s.vel).addScaledVector(_f, inp.throttleAxis * p.accel * dt);
    if (inp.brake) s.vel.multiplyScalar(Math.max(0, 1 - p.brake / Math.max(1, p.maxSpeed) * dt * 1.5));
    const cap = p.maxSpeed * bm * 1.2;
    if (s.vel.length() > cap) s.vel.setLength(cap);
    if (s.boosting) s.vel.addScaledVector(_f, p.accel * 1.2 * dt);
  } else {
    const acc = p.accel * (s.boosting ? 1.8 : 1) * (sm > 1 ? 3 : 1);
    if (target >= 0) {
      if (spd < target) spd = Math.min(target, spd + acc * dt);
      else spd = Math.max(target, spd - (inp.brake ? p.brake : p.brake * 0.35 + (atm * 12)) * dt);
    } else {
      // geri itiş
      spd = Math.max(-0, spd - p.brake * dt);
      if (spd <= 0.5) { s.vel.addScaledVector(_f, -p.accel * 0.5 * dt); if (s.vel.length() > -target) s.vel.setLength(-target); spd = s.vel.length(); _d.copy(s.vel).normalize(); }
    }
    if (!(target < 0 && spd <= 0.5)) s.vel.copy(_d).multiplyScalar(spd);
    void fwdComp;
  }

  // ---- Yanal / dikey itiş + yer çekimi ----
  const sp2 = s.vel.length();
  const sink = 14 * (1 - p.vtol) * clamp(1 - sp2 / Math.max(1, p.stall), 0, 1) * atm;
  const vertUp = atm > 0.3 ? AY : _u;
  const tx = _r.x * inp.strafe * p.strafe + vertUp.x * inp.vertical * p.hover + env.wind.x;
  const ty = _r.y * inp.strafe * p.strafe + vertUp.y * inp.vertical * p.hover + env.wind.y - sink;
  const tz = _r.z * inp.strafe * p.strafe + vertUp.z * inp.vertical * p.hover + env.wind.z;
  const ks = 1 - Math.exp(-(p.vtol > 0.3 ? 4.5 : 3) * dt);
  s.slip.x += (tx - s.slip.x) * ks; s.slip.y += (ty - s.slip.y) * ks; s.slip.z += (tz - s.slip.z) * ks;

  // ---- Konum ----
  s.pos.x += (s.vel.x + s.slip.x) * dt;
  s.pos.y += (s.vel.y + s.slip.y) * dt;
  s.pos.z += (s.vel.z + s.slip.z) * dt;

  // ---- Zemin ----
  const gy = env.ground(s.pos.x, s.pos.z);
  const wasGrounded = s.grounded;
  s.grounded = false;
  if (gy > -1e8 && s.pos.y - clearance < gy) {
    const vy = s.vel.y + s.slip.y;
    const spdNow = s.vel.length();
    _u.set(0, 1, 0).applyQuaternion(s.quat);
    const hard = vy < -(spdNow > 70 ? 24 : 34) || _u.y < 0.35;
    s.pos.y = gy + clearance;
    if (hard) {
      ev.crash = Math.abs(vy) + spdNow * 0.25;
      s.vel.y = Math.abs(s.vel.y) * 0.35 + 6; s.slip.y = Math.max(0, s.slip.y);
      s.vel.x *= 0.65; s.vel.z *= 0.65;
    } else {
      if (vy < 0) { s.vel.y = Math.max(0, s.vel.y); s.slip.y = Math.max(0, s.slip.y); }
      if (spdNow > 60 && vy < -8) ev.scrape = true;
      s.grounded = true;
      if (!wasGrounded && spdNow < 60) ev.touchdown = true;
      // yer sürtünmesi ve burun seviyeleme
      const fr = spdNow > 40 ? 0.4 : 1.6;
      s.vel.multiplyScalar(Math.max(0, 1 - fr * dt));
      if (spdNow < 55) {
        _f.set(0, 0, -1).applyQuaternion(s.quat);
        const yaw = Math.atan2(-_f.x, -_f.z);
        _qa.setFromEuler(new THREE.Euler(0, yaw, 0));
        s.quat.slerp(_qa, 1 - Math.exp(-3.5 * dt));
      }
    }
  }
  return ev;
}

/** Robot ↔ uçak geçişinde yönelim yardımcıları */
export function quatFromYawPitch(yaw: number, pitch: number, out = new THREE.Quaternion()) {
  return out.setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
}
export function yawPitchFromQuat(q: THREE.Quaternion) {
  const e = new THREE.Euler().setFromQuaternion(q, 'YXZ');
  return { yaw: e.y, pitch: e.x };
}

/** Atmosfer yoğunluğu: baloncuk listesinden (ada merkezi, yarıçap, yükseklik) hesaplanır */
export interface Bubble { x: number; y: number; z: number; r: number; h: number }
export function atmosphereAt(p: THREE.Vector3, bubbles: Bubble[]): number {
  let best = 0;
  for (const b of bubbles) {
    const dx = p.x - b.x; const dz = p.z - b.z; const dy = p.y - b.y;
    const hd = Math.sqrt(dx * dx + dz * dz) / (b.r * 1.15);
    const vy = dy >= 0 ? dy / b.h : -dy / (b.h * 0.35);
    const e = Math.sqrt(hd * hd + vy * vy);
    const a = 1 - clamp((e - 0.82) / 0.18, 0, 1);
    if (a > best) best = a;
  }
  return best;
}
