import { useState } from 'react';
import { ROBOTS, ROBOT_BY_ID } from '../data/robots';
import { MAX_UPGRADE, UPGRADES, UPGRADE_CATS, upgradeCost, ISLANDS } from '../data/world';
import type { RobotDef } from '../data/types';
import { activeGame } from '../game/engine';
import { emit, progress, readSave, SAVE_SLOTS, setScreen, toast, useUI, writeSave } from '../game/store';
import { upgradeLevel } from '../game/player';
import { audio } from '../game/audio';
import { Bar, Btn, Panel } from './common';

const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

/** Her robotun uçak formunu parametrelerinden çizen silüet (üstten görünüm) */
export function JetIcon({ def, size = 64 }: { def: RobotDef; size?: number }) {
  const m = def.model; const s = 38 / Math.max(m.len + 4, m.wing.span + m.wid + 2);
  const L = m.len * s; const W = m.wid * s; const span = (m.wing.span + m.wid) * s * 0.55; const ch = m.wing.chord * s; const sw = m.wing.sweep * 14;
  const wz = (m.wing.z - 0.5) * s * 2; const c = 50;
  const col = hex(def.color); const acc = hex(def.accent);
  const wing = (sg: number) => `${c + sg * W / 2},${c + wz - ch * 0.4} ${c + sg * span},${c + wz + sw * s * 0.4 + ch * 0.2} ${c + sg * span},${c + wz + sw * s * 0.4 + ch * 0.9} ${c + sg * W / 2},${c + wz + ch * 0.6}`;
  const tailY = c + L / 2;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100">
      <defs><filter id={'g' + def.id}><feGaussianBlur stdDeviation="2" /></filter></defs>
      <ellipse cx={c} cy={c} rx={W * 1.2} ry={L * 0.62} fill={hex(def.glow)} opacity="0.22" filter={`url(#g${def.id})`} />
      <polygon points={wing(-1)} fill={col} stroke="#0008" strokeWidth="0.8" />
      <polygon points={wing(1)} fill={col} stroke="#0008" strokeWidth="0.8" />
      {m.tail !== 'none' && <><rect x={c - W * 1.1} y={tailY - ch * 0.5} width={W * 0.3} height={ch * 0.9} fill={acc} /><rect x={c + W * 0.8} y={tailY - ch * 0.5} width={W * 0.3} height={ch * 0.9} fill={acc} /></>}
      <ellipse cx={c} cy={c} rx={W / 2} ry={L / 2} fill={col} stroke="#000a" strokeWidth="0.8" />
      <polygon points={`${c - W / 2},${c - L / 2 + 2} ${c},${c - L / 2 - L * 0.22} ${c + W / 2},${c - L / 2 + 2}`} fill={acc} />
      <ellipse cx={c} cy={c - L * 0.12} rx={W * 0.28} ry={L * 0.14} fill={hex(def.glow)} opacity="0.9" />
    </svg>
  );
}

function statsOf(d: RobotDef) {
  const f = d.flight; const w = d.weapon;
  const dps = w.damage * w.rate * Math.max(1, w.pellets) * (w.kind === 'charge' ? 0.6 : 1);
  return { hiz: f.maxSpeed * f.boostMult / 480, manevra: f.turn / 2.8, zirh: (f.armor + d.ground.hp * 0.2) / 420, guc: Math.min(1, dps / 280), kara: d.ground.speed / 24 };
}

export function RobotGrid({ selected, onSelect, locked, cols = 5 }: { selected: string; onSelect: (id: string) => void; locked?: (id: string) => boolean; cols?: number }) {
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))` }}>
      {ROBOTS.map((r) => {
        const lk = locked?.(r.id);
        return (
          <button key={r.id} onClick={() => { audio.play('ui', 0.5); onSelect(r.id); }}
            className={`relative p-2 border text-left transition-all ${selected === r.id ? 'border-cyan-200 bg-cyan-300/20 shadow-[0_0_20px_rgba(80,230,255,0.3)]' : 'border-white/15 bg-white/5 hover:bg-white/10'} ${lk ? 'opacity-45' : ''}`}>
            <div className="flex items-center justify-center"><JetIcon def={r} size={58} /></div>
            <div className="font-display text-[14px] tracking-wide text-white text-center">{r.name}</div>
            <div className="text-[11px] text-slate-400 text-center leading-tight truncate">{lk ? '🔒 Kilitli' : r.vehicle}</div>
          </button>
        );
      })}
    </div>
  );
}

export function RobotDetail({ id }: { id: string }) {
  const r = ROBOT_BY_ID[id]; const s = statsOf(r);
  const isl = ISLANDS.find((i) => i.index === r.unlockIsland);
  return (
    <div className="space-y-3">
      <div className="flex gap-4 items-center">
        <JetIcon def={r} size={96} />
        <div>
          <div className="font-display text-3xl text-white tracking-wider uppercase">{r.name}</div>
          <div className="text-cyan-200 text-[16px]">{r.role}</div>
          <div className="text-slate-400 text-[14px]">{r.vehicle}</div>
        </div>
      </div>
      <p className="text-slate-200 text-[15px] leading-snug">{r.desc}</p>
      <div className="grid grid-cols-2 gap-x-6 gap-y-1">
        <Bar k={s.hiz} label="Hız" /><Bar k={s.manevra} label="Manevra" color="#7aff9a" />
        <Bar k={s.zirh} label="Zırh" color="#ffb04a" /><Bar k={s.guc} label="Güç" color="#ff6a5a" />
      </div>
      <div className="text-[14px] space-y-1.5">
        <div><span className="text-amber-300">Silah — {r.weapon.name}:</span> <span className="text-slate-300">{r.weapon.desc}</span></div>
        <div><span className="text-amber-300">Yetenek (Q) — {r.ability.name}:</span> <span className="text-slate-300">{r.ability.desc} ({r.ability.cooldown} sn)</span></div>
        <div><span className="text-amber-300">Uçuş yeteneği — {r.air.name}:</span> <span className="text-slate-300">{r.air.desc}</span></div>
        <div><span className="text-amber-300">Keşif kullanımı:</span> <span className="text-slate-300">{r.traversal}</span></div>
        <div><span className="text-amber-300">Katılım:</span> <span className="text-slate-300">{r.unlockText} {isl ? `(${isl.index}. destinasyon: ${isl.name})` : ''}</span></div>
      </div>
    </div>
  );
}

export function Upgrades({ id }: { id: string }) {
  useUI();
  const r = ROBOT_BY_ID[id];
  return (
    <div className="space-y-2">
      <div className="flex justify-between items-center"><div className="font-display text-cyan-200 tracking-widest uppercase text-[15px]">Yükseltmeler — {r.name}</div><div className="text-amber-300 font-display text-[18px]">⛁ {progress.scrap} Hurda</div></div>
      {UPGRADE_CATS.map((c) => {
        const lvl = upgradeLevel(id, c); const u = UPGRADES[c]; const cost = upgradeCost(lvl); const max = lvl >= MAX_UPGRADE;
        return (
          <div key={c} className="border border-white/15 bg-white/5 p-2.5 flex items-center gap-3">
            <div className="flex-1">
              <div className="text-white font-display tracking-wide">{u.name}</div>
              <div className="text-slate-400 text-[13px]">{u.desc} <span className="text-cyan-300">({u.perLevel})</span></div>
              <div className="flex gap-1 mt-1">{Array.from({ length: MAX_UPGRADE }).map((_, i) => <span key={i} className={`h-1.5 w-6 ${i < lvl ? 'bg-cyan-300' : 'bg-white/15'}`} />)}</div>
            </div>
            <Btn small variant="gold" disabled={max || progress.scrap < cost} onClick={() => {
              if (progress.scrap < cost) return; progress.scrap -= cost;
              progress.upgrades[id] = { ...(progress.upgrades[id] ?? { weapon: 0, mobility: 0, defense: 0, ability: 0, flight: 0 }), [c]: lvl + 1 } as typeof progress.upgrades[string];
              audio.play('pickup', 0.8); emit(); toast(`${u.name}: seviye ${lvl + 1}`, 'good');
            }}>{max ? 'MAKS' : `Yükselt ⛁${cost}`}</Btn>
          </div>
        );
      })}
    </div>
  );
}

export function Hangar() {
  const ui = useUI(); void ui;
  const g = activeGame;
  const [sel, setSel] = useState(g?.p.def.id ?? progress.robot);
  const [squad, setSquad] = useState<string[]>(progress.squad);
  const locked = (id: string) => !progress.unlocked.includes(id);
  const toggleSquad = (id: string) => {
    if (locked(id) || id === g?.p.def.id) return;
    setSquad((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length >= 2 ? [s[1], id] : [...s, id]));
  };
  const close = () => {
    if (g) {
      if (sel !== g.p.def.id || true) g.swapRobot(locked(sel) ? g.p.def.id : sel);
      g.setSquad(squad.filter((x) => progress.unlocked.includes(x) && x !== g.p.def.id));
      progress.robot = g.p.def.id; progress.squad = squad;
      writeSave('otomatik', 'Otomatik Kayıt — Hangar');
      setScreen('game'); g.lock();
    }
  };
  return (
    <div className="absolute inset-0 bg-[#02060d]/90 backdrop-blur-sm p-6 overflow-auto">
      <div className="max-w-[1400px] mx-auto">
        <div className="flex items-end justify-between mb-4">
          <div><div className="font-display text-4xl text-white tracking-[0.15em] uppercase">Mavi Fener Hangarı</div>
            <div className="text-cyan-200/80">Robot seç, takım kur, yükselt ve ilerlemeni kaydet.</div></div>
          <div className="flex gap-3"><Btn variant="gold" onClick={close}>Hangardan Çık</Btn></div>
        </div>
        <div className="grid gap-5 lg:grid-cols-[430px_1fr_480px]">
          <Panel title={`Filo — ${progress.unlocked.length}/15 robot`} className="p-4">
            <RobotGrid selected={sel} onSelect={setSel} locked={locked} cols={3} />
            <div className="mt-4">
              <div className="font-display text-cyan-200 tracking-widest uppercase text-[14px] mb-2">Takım (en fazla 2)</div>
              <div className="flex flex-wrap gap-2">
                {ROBOTS.filter((r) => !locked(r.id) && r.id !== g?.p.def.id).map((r) => (
                  <button key={r.id} onClick={() => toggleSquad(r.id)} className={`px-3 py-1 border text-[14px] ${squad.includes(r.id) ? 'bg-emerald-400/25 border-emerald-300 text-white' : 'bg-white/5 border-white/20 text-slate-300'}`}>{r.name}</button>
                ))}
              </div>
              <div className="text-slate-500 text-[13px] mt-2">Takım üyeleri takip eder, savunur ve işaretli hedefe saldırır (G tuşu).</div>
            </div>
          </Panel>
          <Panel className="p-5"><RobotDetail id={sel} /></Panel>
          <div className="space-y-4">
            <Panel className="p-4">{locked(sel) ? <div className="text-slate-400 py-10 text-center">Bu robot henüz filoya katılmadı.<br />{ROBOT_BY_ID[sel].unlockText}</div> : <Upgrades id={sel} />}</Panel>
            <Panel title="Kayıt Yuvaları" className="p-4">
              <div className="grid grid-cols-3 gap-2">
                {SAVE_SLOTS.slice(0, 3).map((s, i) => { const m = readSave(s); return (
                  <Btn key={s} small variant="ghost" onClick={() => { progress.robot = g?.p.def.id ?? progress.robot; progress.squad = squad; writeSave(s, `Yuva ${i + 1} — ${g?.missions.mission?.name ?? 'Serbest Keşif'}`); toast(`Kaydedildi: Yuva ${i + 1}`, 'good'); emit(); }}>
                    Yuva {i + 1}{m ? ' ✓' : ''}
                  </Btn>); })}
              </div>
            </Panel>
          </div>
        </div>
      </div>
    </div>
  );
}
