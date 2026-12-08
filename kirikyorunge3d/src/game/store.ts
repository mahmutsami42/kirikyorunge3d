import { useSyncExternalStore } from 'react';
import type { UpgradeCat } from '../data/types';

// ---------------------------------------------------------------------------
// AYARLAR
// ---------------------------------------------------------------------------
export type ActionId =
  | 'forward' | 'back' | 'left' | 'right' | 'strafeL' | 'strafeR' | 'up' | 'down'
  | 'boost' | 'ability' | 'transform' | 'camera' | 'reload' | 'interact' | 'map' | 'squad' | 'fire' | 'aim';

export const ACTION_LABELS: Record<ActionId, string> = {
  forward: 'İleri / Gaz Artır', back: 'Geri / Fren', left: 'Sola / Yatış', right: 'Sağa / Yatış',
  strafeL: 'Sol Yanal İtiş (Z)', strafeR: 'Sağ Yanal İtiş (X)', up: 'Zıpla / Yukarı İtiş', down: 'Çömel / Aşağı İtiş',
  boost: 'Takviye / Atılım', ability: 'Özel Yetenek', transform: 'Dönüşüm', camera: 'Kamera Değiştir',
  reload: 'Doldur / Modül', interact: 'Etkileşim / Hedef Kilidi', map: 'Harita / Panel', squad: 'Takım Komutu',
  fire: 'Ana Silah', aim: 'Nişan / Füze',
};

export const DEFAULT_BINDINGS: Record<ActionId, string[]> = {
  forward: ['KeyW'], back: ['KeyS'], left: ['KeyA'], right: ['KeyD'], strafeL: ['KeyZ'], strafeR: ['KeyX'],
  up: ['Space'], down: ['ControlLeft', 'KeyV'], boost: ['ShiftLeft'], ability: ['KeyQ'], transform: ['KeyE'],
  camera: ['KeyC'], reload: ['KeyR'], interact: ['KeyF'], map: ['Tab'], squad: ['KeyG'], fire: ['Mouse0'], aim: ['Mouse2'],
};

export interface Settings {
  mouseSens: number; aimSens: number; fov: number; camShake: number; motionBlur: boolean;
  invertY: boolean; stabilization: number; advancedHandling: boolean; aimAssist: boolean;
  difficulty: 'kolay' | 'normal' | 'zor'; subtitleSize: number; subtitleBg: boolean;
  colorBlind: 'yok' | 'protanopi' | 'deuteranopi' | 'tritanopi';
  toggleBoost: boolean; toggleAim: boolean; vibration: boolean;
  quality: 'dusuk' | 'orta' | 'yuksek'; bloom: boolean; resScale: number;
  master: number; music: number; sfx: number;
  bindings: Record<ActionId, string[]>;
}

export const DEFAULT_SETTINGS: Settings = {
  mouseSens: 1, aimSens: 0.6, fov: 80, camShake: 1, motionBlur: true, invertY: false, stabilization: 0.8,
  advancedHandling: false, aimAssist: true, difficulty: 'normal', subtitleSize: 1, subtitleBg: true,
  colorBlind: 'yok', toggleBoost: false, toggleAim: false, vibration: true, quality: 'orta', bloom: true, resScale: 1,
  master: 0.8, music: 0.5, sfx: 0.8, bindings: JSON.parse(JSON.stringify(DEFAULT_BINDINGS)),
};

const SKEY = 'kirik_yorunge_ayarlar_v1';
function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SKEY);
    if (!raw) return structuredClone(DEFAULT_SETTINGS);
    const o = JSON.parse(raw);
    return { ...structuredClone(DEFAULT_SETTINGS), ...o, bindings: { ...structuredClone(DEFAULT_BINDINGS), ...(o.bindings || {}) } };
  } catch { return structuredClone(DEFAULT_SETTINGS); }
}
export const settings: Settings = loadSettings();
export function persistSettings() { try { localStorage.setItem(SKEY, JSON.stringify(settings)); } catch { /* yoksay */ } }
export function resetSettings() { Object.assign(settings, structuredClone(DEFAULT_SETTINGS)); persistSettings(); emit(); }

// ---------------------------------------------------------------------------
// İLERLEME VE KAYIT
// ---------------------------------------------------------------------------
export interface Progress {
  mission: number;           // MISSIONS dizisindeki indeks
  step: number;              // adım indeksi
  unlocked: string[];
  upgrades: Record<string, Record<UpgradeCat, number>>;
  scrap: number;
  decisions: Record<string, string>;
  discovered: string[];
  caches: string[];
  components: string[];
  rescued: number;
  kills: number;
  bestTrial: number | null;
  outpostDone: boolean;
  robot: string;
  squad: string[];
  sliceDone: boolean;
  playTime: number;
}

export const newProgress = (): Progress => ({
  mission: 0, step: 0, unlocked: ['kivilcim'], upgrades: {}, scrap: 120, decisions: {}, discovered: [], caches: [],
  components: [], rescued: 0, kills: 0, bestTrial: null, outpostDone: false, robot: 'kivilcim', squad: [], sliceDone: false, playTime: 0,
});

export const progress: Progress = newProgress();

export function setProgress(p: Progress) {
  const fresh = newProgress();
  Object.assign(progress, fresh, p);
  emit();
}

export interface SaveMeta { slot: string; label: string; date: number; data: Progress }
export const SAVE_SLOTS = ['slot1', 'slot2', 'slot3', 'otomatik'];
const savKey = (s: string) => `kirik_yorunge_kayit_v1_${s}`;

export function writeSave(slot: string, label: string): boolean {
  try {
    const meta: SaveMeta = { slot, label, date: Date.now(), data: JSON.parse(JSON.stringify(progress)) };
    localStorage.setItem(savKey(slot), JSON.stringify(meta));
    return true;
  } catch { return false; }
}
export function readSave(slot: string): SaveMeta | null {
  try {
    const raw = localStorage.getItem(savKey(slot));
    if (!raw) return null;
    const m = JSON.parse(raw) as SaveMeta;
    if (!m || !m.data) return null;
    return m;
  } catch { return null; }
}
export function deleteSave(slot: string) { try { localStorage.removeItem(savKey(slot)); } catch { /* yoksay */ } emit(); }
export function latestSave(): SaveMeta | null {
  let best: SaveMeta | null = null;
  for (const s of SAVE_SLOTS) { const m = readSave(s); if (m && (!best || m.date > best.date)) best = m; }
  return best;
}

// ---------------------------------------------------------------------------
// ARAYÜZ DURUMU (React'e köprü)
// ---------------------------------------------------------------------------
export type Screen = 'main' | 'campaign' | 'practice' | 'settings' | 'saves' | 'hangar' | 'game' | 'pause' | 'map' | 'result' | 'dead' | 'panel' | 'tests' | 'about';

export interface LaunchParams {
  mode: 'story' | 'practice';
  robot: string;
  squad: string[];
  island: string;
  resume?: boolean;
  opts?: { dmg: number; hp: number; agg: number };
}

export interface UIState {
  screen: Screen;
  prev: Screen;
  subtitle: { who: string; text: string; id: number } | null;
  objective: string;
  objectiveHint: string;
  missionName: string;
  toasts: { id: number; text: string; kind: 'info' | 'good' | 'warn' }[];
  choice: { id: string; title: string; a: { label: string; line: string }; b: { label: string; line: string } } | null;
  result: { title: string; lines: string[] } | null;
  launch: LaunchParams | null;
  settingsBack: Screen;
  gameKey: number;
  locked: boolean;
}

export const ui: UIState = {
  screen: 'main', prev: 'main', subtitle: null, objective: '', objectiveHint: '', missionName: '', toasts: [],
  choice: null, result: null, launch: null, settingsBack: 'main', gameKey: 0, locked: false,
};

let snapshot: UIState = { ...ui };
const listeners = new Set<() => void>();
export function emit() { snapshot = { ...ui }; listeners.forEach((l) => l()); }
export function patchUI(p: Partial<UIState>) { Object.assign(ui, p); emit(); }
export function setScreen(s: Screen) { ui.prev = ui.screen; ui.screen = s; emit(); }
export function useUI(): UIState {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => snapshot);
}

let toastId = 1;
export function toast(text: string, kind: 'info' | 'good' | 'warn' = 'info') {
  const id = toastId++;
  ui.toasts = [...ui.toasts.slice(-3), { id, text, kind }];
  emit();
  setTimeout(() => { ui.toasts = ui.toasts.filter((t) => t.id !== id); emit(); }, 4200);
}

let subId = 1;
let subTimer: ReturnType<typeof setTimeout> | null = null;
export function say(who: string, text: string, dur?: number) {
  const id = subId++;
  ui.subtitle = { who, text, id };
  emit();
  if (subTimer) clearTimeout(subTimer);
  const ms = (dur ?? Math.max(2.8, text.length * 0.058)) * 1000;
  subTimer = setTimeout(() => { if (ui.subtitle && ui.subtitle.id === id) { ui.subtitle = null; emit(); } }, ms);
}
export function clearSay() { ui.subtitle = null; emit(); }

// Renk körlüğü paleti
export function palette() {
  switch (settings.colorBlind) {
    case 'protanopi': case 'deuteranopi': return { ally: '#4fc3ff', enemy: '#ffb000', warn: '#ff5fd0', good: '#6fb4ff', accent: '#ffe066' };
    case 'tritanopi': return { ally: '#39e0c0', enemy: '#ff4a6a', warn: '#ff9a3a', good: '#39e0a0', accent: '#ffffff' };
    default: return { ally: '#4fe1ff', enemy: '#ff5a48', warn: '#ffb02e', good: '#5dff9a', accent: '#ffd35a' };
  }
}
