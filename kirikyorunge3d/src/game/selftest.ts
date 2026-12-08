import * as THREE from 'three';
import { ROBOTS } from '../data/robots';
import { ISLANDS, MISSIONS } from '../data/world';
import { FlightEnv, FlightInput, atmosphereAt, newFlightState, stepFlight } from './flight';
import { computeMult, setUseUpgrades } from './player';
import { DEFAULT_BINDINGS, newProgress, progress, readSave, setProgress, writeSave } from './store';
import type { Game } from './engine';

export interface TestResult { name: string; ok: boolean; detail: string }

const T = (name: string, fn: () => string | true): TestResult => {
  try { const r = fn(); return { name, ok: r === true, detail: r === true ? 'Geçti' : r }; } catch (e) { return { name, ok: false, detail: 'Hata: ' + (e as Error).message }; }
};

const baseEnv = (): FlightEnv => ({ atm: 1, ground: () => -1e9, speedMul: 1, wind: new THREE.Vector3(), assist: 0.8, advanced: false, turnMul: 1, boostEff: 1 });
const baseInp = (o: Partial<FlightInput> = {}): FlightInput => ({ pitchKey: 0, yawKey: 0, roll: 0, throttleAxis: 0, brake: false, strafe: 0, vertical: 0, boost: false, ...o });

function simulate(robotId: string, seconds: number, inp: Partial<FlightInput>, env: Partial<FlightEnv> = {}, init?: (s: ReturnType<typeof newFlightState>) => void) {
  const r = ROBOTS.find((x) => x.id === robotId)!; const s = newFlightState(); s.pos.set(0, 500, 0); init?.(s);
  const e = { ...baseEnv(), ...env };
  for (let t = 0; t < seconds; t += 1 / 60) stepFlight(s, r.flight, baseInp(inp), e, 1 / 60);
  return s;
}

/** Oyun motoru gerektirmeyen, tekrarlanabilir testler */
export function runPureTests(): TestResult[] {
  const res: TestResult[] = [];
  res.push(T('Destinasyonlar: 9 yüzen ada + 1 gezegen', () => {
    if (ISLANDS.length !== 10) return `Beklenen 10, bulunan ${ISLANDS.length}`;
    if (!ISLANDS.slice(0, 9).every((i) => i.kind === 'island')) return 'İlk dokuz destinasyon ada olmalı';
    const last = ISLANDS[9]; if (last.kind !== 'planet' || last.name !== 'Asterion') return 'Onuncu destinasyon Asterion gezegeni olmalı';
    return true;
  }));
  res.push(T('On beş robot: benzersiz ad, silah, yetenek ve uçuş profili', () => {
    if (ROBOTS.length !== 15) return `Robot sayısı ${ROBOTS.length}`;
    const uniq = (f: (r: typeof ROBOTS[number]) => string) => new Set(ROBOTS.map(f)).size === 15;
    if (!uniq((r) => r.name)) return 'Adlar benzersiz değil';
    if (!uniq((r) => r.id)) return 'Kimlikler benzersiz değil';
    if (!uniq((r) => r.ability.id)) return 'Yetenekler benzersiz değil';
    if (!uniq((r) => r.weapon.name)) return 'Silah adları benzersiz değil';
    if (!uniq((r) => [r.flight.maxSpeed, r.flight.turn, r.flight.mass, r.flight.armor].join('/'))) return 'Uçuş profilleri benzersiz değil';
    if (!uniq((r) => r.model.len + '/' + r.model.wing.span + '/' + r.model.tail + '/' + r.model.extras.join(',') + '/' + r.model.head + '/' + r.model.bulk)) return 'Model parametreleri benzersiz değil';
    return true;
  }));
  res.push(T('Hikâye modunda tüm robotlar edinilebilir (kaçırılamaz)', () => {
    const rec = new Set(ISLANDS.flatMap((i) => i.recruits));
    const missing = ROBOTS.filter((r) => !rec.has(r.id)).map((r) => r.name);
    return missing.length ? `Katılım adası olmayan robotlar: ${missing.join(', ')}` : true;
  }));
  res.push(T('Tuş atamaları: E dönüşüm, C kamera, Shift takviye (ayrı)', () => {
    const b = DEFAULT_BINDINGS;
    const t: string = b.transform[0]; const c: string = b.camera[0]; const sh: string = b.boost[0];
    if (t !== 'KeyE' || c !== 'KeyC' || sh !== 'ShiftLeft') return 'Varsayılan tuşlar yanlış';
    if (new Set([t, c, sh]).size !== 3) return 'Dönüşüm, kamera ve takviye tuşları ayrı olmalı';
    return true;
  }));
  res.push(T('Uçuş: gaz ile hızlanma', () => {
    const s = simulate('kivilcim', 8, { throttleAxis: 1 });
    const sp = s.vel.length(); return sp > 220 ? true : `Hız yalnızca ${sp.toFixed(0)}`;
  }));
  res.push(T('Uçuş: takviye (Shift) hızı artırır, boşalır ve yenilenir', () => {
    const base = simulate('kivilcim', 6, { throttleAxis: 1 }).vel.length();
    const b = simulate('kivilcim', 2.5, { throttleAxis: 1, boost: true }, {}, (s) => { s.throttle = 1; });
    if (b.boost >= 100) return 'Takviye boşalmıyor';
    const sp = b.vel.length(); if (sp < base * 1.15) return `Takviye hızı artırmadı (${sp.toFixed(0)} / ${base.toFixed(0)})`;
    const r = simulate('kivilcim', 10, {}, {}, (s) => { s.boost = 10; s.throttle = 0.5; });
    return r.boost > 70 ? true : `Yenilenme yetersiz: ${r.boost.toFixed(0)}`;
  }));
  res.push(T('Uçuş: ağır robot (Taret) hafif robottan (Kıvılcım) yavaş ve hantal', () => {
    const a = simulate('kivilcim', 8, { throttleAxis: 1 }).vel.length(); const b = simulate('taret', 8, { throttleAxis: 1 }).vel.length();
    if (!(a > b * 1.3)) return `Hız farkı yetersiz (${a.toFixed(0)} vs ${b.toFixed(0)})`;
    const yaw = (id: string) => { const s = newFlightState(); s.pos.set(0, 500, 0); s.throttle = 0.6; s.vel.set(0, 0, -100); const r = ROBOTS.find((x) => x.id === id)!; for (let t = 0; t < 1; t += 1 / 60) { s.pendYaw = 1; stepFlight(s, r.flight, baseInp(), baseEnv(), 1 / 60); } return Math.abs(Math.atan2(-new THREE.Vector3(0, 0, -1).applyQuaternion(s.quat).x, -new THREE.Vector3(0, 0, -1).applyQuaternion(s.quat).z)); };
    const ya = yaw('kivilcim'); const yb = yaw('taret'); return ya > yb * 1.3 ? true : `Dönüş farkı yetersiz (${ya.toFixed(2)} vs ${yb.toFixed(2)})`;
  }));
  res.push(T('Uçuş: yumuşak iniş güvenli, sert çarpma hasar verir', () => {
    const r = ROBOTS[0]; const land = newFlightState(); land.pos.set(0, 3.2, 0); land.vel.set(0, -8, -30); let crashL = 0; const env = { ...baseEnv(), ground: () => 0 };
    for (let t = 0; t < 1; t += 1 / 60) crashL += stepFlight(land, r.flight, baseInp(), env, 1 / 60).crash;
    const hard = newFlightState(); hard.pos.set(0, 20, 0); hard.vel.set(0, -90, -40); let crashH = 0;
    for (let t = 0; t < 1; t += 1 / 60) crashH += stepFlight(hard, r.flight, baseInp(), env, 1 / 60).crash;
    if (crashL > 0) return 'Yumuşak iniş çarpma sayıldı'; if (crashH <= 0) return 'Sert çarpma algılanmadı'; return true;
  }));
  res.push(T('Uçuş: uzayda momentum korunur (gelişmiş mod)', () => {
    const s = simulate('kivilcim', 3, {}, { atm: 0, advanced: true }, (st) => { st.vel.set(0, 0, -120); });
    return s.vel.length() > 110 ? true : `Momentum kayboldu: ${s.vel.length().toFixed(0)}`;
  }));
  res.push(T('Atmosfer: ada içinde 1, uzayda 0', () => {
    const bub = [{ x: 0, y: 0, z: 0, r: 1600, h: 900 }];
    const a = atmosphereAt(new THREE.Vector3(0, 100, 0), bub); const b = atmosphereAt(new THREE.Vector3(0, 3000, -6000), bub);
    return a > 0.95 && b < 0.05 ? true : `a=${a.toFixed(2)} b=${b.toFixed(2)}`;
  }));
  res.push(T('Yükseltmeler robotu güçlendirir', () => {
    const r = ROBOTS[0]; const old = JSON.stringify(progress); setUseUpgrades(true);
    setProgress({ ...newProgress(), upgrades: { [r.id]: { weapon: 5, mobility: 5, defense: 5, ability: 5, flight: 5 } } });
    const m = computeMult(r); setProgress(JSON.parse(old));
    return m.dmg > 1.4 && m.hp > 1.5 && m.cd < 0.7 ? true : 'Çarpanlar beklenenden düşük';
  }));
  res.push(T('Kayıt ve yükleme: ilerleme, robot ve yükseltmeler korunur', () => {
    const old = JSON.stringify(progress);
    setProgress({ ...newProgress(), mission: 1, step: 3, unlocked: ['kivilcim', 'taret'], scrap: 777, decisions: { capa_barge: 'a' }, upgrades: { taret: { weapon: 2, mobility: 0, defense: 1, ability: 0, flight: 0 } }, discovered: ['capa9:hangar'] });
    const okW = writeSave('test', 'Test'); const m = readSave('test');
    try { localStorage.removeItem('kirik_yorunge_kayit_v1_test'); } catch { /* yoksay */ }
    setProgress(JSON.parse(old));
    if (!okW || !m) return 'Kayıt yazılamadı/okunamadı';
    const d = m.data;
    return d.scrap === 777 && d.unlocked.includes('taret') && d.upgrades.taret.weapon === 2 && d.decisions.capa_barge === 'a' && d.step === 3 ? true : 'Yüklenen veri eşleşmiyor';
  }));
  res.push(T('Görev zinciri: Çapa-9 → Neris, tüm adımlar geçerli', () => {
    const kinds = new Set(['takeoff', 'boost', 'camera', 'fly', 'land', 'transform', 'clear', 'interact', 'choice', 'recruit', 'slipstream', 'end', 'wait']);
    for (const m of MISSIONS) { for (const s of m.steps) if (!kinds.has(s.kind) || !s.text) return `Geçersiz adım: ${m.id}`; if (m.steps[m.steps.length - 1].kind !== 'end') return `${m.id} 'end' ile bitmeli`; }
    if (MISSIONS[0].steps[MISSIONS[0].steps.length - 1].island !== MISSIONS[1].id) return 'Görevler zincirlenmemiş';
    const hasTransform = MISSIONS[0].steps.some((s) => s.kind === 'transform' && s.to === 'robot'); const hasFly = MISSIONS[1].steps.filter((s) => s.kind === 'fly' || s.kind === 'slipstream').length >= 3;
    return hasTransform && hasFly ? true : 'Dönüşüm veya uçuş adımları eksik';
  }));
  res.push(T('Yerelleştirme: Türkçe karakterler ve boş metin yok', () => {
    for (const r of ROBOTS) if (!r.name || !r.desc || !r.ability.desc || !r.weapon.desc) return `${r.id} metni eksik`;
    const all = ROBOTS.map((r) => r.desc + r.ability.desc).join('');
    return /[çğıöşüÇĞİÖŞÜ]/.test(all) ? true : 'Türkçe karakter bulunamadı';
  }));
  return res;
}

/** Çalışan oyun üzerinde: E dönüşüm, C kamera, Shift takviye — gerçek girdi yolundan */
export function runLiveTests(g: Game): TestResult[] {
  const res: TestResult[] = []; const p = g.p;
  const wasForm = p.form; const wasCam = g.camView; const saveHp = p.hp;
  const step = (n: number) => { for (let i = 0; i < n; i++) g.update(1 / 60); };
  res.push(T('Canlı: E tuşu aracı ↔ robotu dönüştürür', () => {
    p.transT = 0; const f0 = p.form; const c0 = g.camView;
    g.input.edge.add('KeyE'); step(1);
    if (p.form === f0) { if (g.uni.atm < 0.12) return 'Atmosfer dışında robot formu engellendi (beklenen)'; return 'Form değişmedi'; }
    if (g.camView !== c0) return 'E kamerayı değiştirdi!';
    p.transT = 0; g.input.edge.add('KeyE'); step(1);
    return p.form === f0 ? true : 'Geri dönüşüm çalışmadı';
  }));
  res.push(T('Canlı: C tuşu kamerayı değiştirir, dönüşüm yapmaz', () => {
    const f0 = p.form; const c0 = g.camView;
    g.input.edge.add('KeyC'); step(1);
    if (g.camView === c0) return 'Kamera değişmedi'; if (p.form !== f0) return 'C dönüşüm yaptı!';
    g.input.edge.add('KeyC'); step(1); return g.camView === c0 ? true : 'Kamera geri dönmedi';
  }));
  res.push(T('Canlı: Shift takviyesi görünür biçimde boşalır ve yenilenir', () => {
    if (p.form !== 'vehicle') return 'Uçak formunda çalıştırın';
    p.fs.boost = 100; p.fs.boostLock = false; g.input.down.add('ShiftLeft'); step(40); const mid = p.fs.boost; const boosting = p.fs.boosting;
    g.input.down.delete('ShiftLeft'); step(150); const after = p.fs.boost;
    if (!boosting || mid > 90) return `Boşalmadı (mid=${mid.toFixed(0)})`; return after > mid + 5 ? true : 'Yenilenmedi';
  }));
  p.hp = saveHp;
  if (p.form !== wasForm) { p.transT = 0; g.input.edge.add('KeyE'); step(1); }
  g.camView = wasCam;
  return res;
}
