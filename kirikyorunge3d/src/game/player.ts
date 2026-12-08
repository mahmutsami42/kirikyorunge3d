import * as THREE from 'three';
import type { RobotDef, UpgradeCat, WeaponDef } from '../data/types';
import { buildRobot, RobotModel } from './models';
import { FlightState, newFlightState } from './flight';
import { progress, settings } from './store';

export interface Player {
  def: RobotDef;
  model: RobotModel;
  fs: FlightState;
  form: 'vehicle' | 'robot';
  formT: number;
  transT: number;            // dönüşüm sinematik süresi
  yaw: number; pitch: number;
  rv: THREE.Vector3;         // robot hızı
  onGround: boolean;
  jetFuel: number;
  dashCd: number; dashT: number; dashDir: THREE.Vector3;
  burstLeft: number; burstT: number;
  crouch: number;
  walkPhase: number;
  hp: number; maxHp: number; shield: number; maxShield: number; shieldDelay: number;
  invuln: number;
  heat: number; overheated: boolean; heatDelay: number;
  ammo: number; reloadT: number; spin: number; charge: number; fireCd: number;
  abilityCd: number; airCd: number;
  missiles: number; missileRegen: number; missileCd: number;
  cloak: number; overdrive: number; hover: number;
  slam: 'none' | 'rise' | 'fall'; drillT: number; drillHit: Set<number>;
  droneT: number; repairT: number; moduleIdx: number; barrelT: number; barrelDir: number;
  lock: unknown | null;      // Enemy (combat.ts)
  mult: { dmg: number; speed: number; hp: number; cd: number; turn: number; boostEff: number; jet: number };
  weapon: WeaponDef;
  boostToggle: boolean;
  aimToggle: boolean;
  lastDamageAt: number;
  slipActive: boolean;
}

export let useUpgrades = true;
export function setUseUpgrades(v: boolean) { useUpgrades = v; }
export function upgradeLevel(robotId: string, cat: UpgradeCat) {
  return useUpgrades ? (progress.upgrades[robotId]?.[cat] ?? 0) : 0;
}

export function computeMult(def: RobotDef) {
  const u = (c: UpgradeCat) => upgradeLevel(def.id, c);
  return {
    dmg: 1 + u('weapon') * 0.1, speed: 1 + u('mobility') * 0.06, hp: 1 + u('defense') * 0.12,
    cd: 1 - u('ability') * 0.08, turn: 1 + u('flight') * 0.05, boostEff: 1 + u('flight') * 0.08, jet: 1 + u('mobility') * 0.1,
  };
}

export function createPlayer(def: RobotDef): Player {
  const model = buildRobot(def);
  const mult = computeMult(def);
  const maxHp = def.ground.hp * mult.hp * 0.5 + def.flight.armor * mult.hp * 1.4;
  const p: Player = {
    def, model, fs: newFlightState(), form: 'vehicle', formT: 0, transT: 0, yaw: 0, pitch: 0, rv: new THREE.Vector3(), onGround: true,
    jetFuel: def.ground.jet * mult.jet, dashCd: 0, dashT: 0, dashDir: new THREE.Vector3(), burstLeft: 0, burstT: 0, crouch: 0, walkPhase: 0,
    hp: maxHp, maxHp, shield: maxHp * 0.35, maxShield: maxHp * 0.35, shieldDelay: 0, invuln: 0,
    heat: 0, overheated: false, heatDelay: 0, ammo: def.weapon.mag, reloadT: 0, spin: 0, charge: 0, fireCd: 0,
    abilityCd: 0, airCd: 0, missiles: def.flight.missiles, missileRegen: 0, missileCd: 0, cloak: 0, overdrive: 0, hover: 0,
    slam: 'none', drillT: 0, drillHit: new Set(), droneT: 0, repairT: 0, moduleIdx: 0, barrelT: 0, barrelDir: 1, lock: null, mult,
    weapon: def.weapon, boostToggle: false, aimToggle: false, lastDamageAt: -10, slipActive: false,
  };
  p.fs.boost = 100;
  return p;
}

export function currentWeapon(p: Player): WeaponDef {
  return p.def.modules ? p.def.modules[p.moduleIdx % p.def.modules.length] : p.def.weapon;
}

const airCache = new Map<WeaponDef, WeaponDef>();
export function airWeapon(w: WeaponDef): WeaponDef {
  let a = airCache.get(w);
  if (!a) {
    a = { ...w, kind: w.kind === 'charge' ? 'charge' : 'projectile', speed: Math.max(w.speed * 2.4, 700), range: 1500, damage: w.damage * (w.kind === 'cone' ? 0.8 : w.kind === 'drill' ? 1.2 : 1),
      spread: Math.max(0.01, Math.min(w.spread, 0.03)), pellets: w.kind === 'cone' ? 2 : Math.min(w.pellets, 3), rate: w.kind === 'hitscan' || w.kind === 'charge' ? Math.min(w.rate * 1.5, 3) : w.rate,
      splash: w.splash, homing: w.homing, mag: w.mag ? w.mag * 2 : 0 };
    airCache.set(w, a);
  }
  return a;
}

export function resetPlayerStats(p: Player) {
  p.hp = p.maxHp; p.shield = p.maxShield; p.heat = 0; p.overheated = false; p.ammo = p.def.weapon.mag; p.missiles = p.def.flight.missiles;
  p.fs.boost = 100; p.fs.boostLock = false; p.invuln = 1.5; p.abilityCd = 0; p.airCd = 0; p.jetFuel = p.def.ground.jet * p.mult.jet;
  p.cloak = 0; p.overdrive = 0;
}

export function disposePlayer(p: Player) { p.model.dispose(); }
export const useSettings = () => settings;
