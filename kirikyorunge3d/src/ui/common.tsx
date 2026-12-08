import type { ReactNode } from 'react';
import { audio } from '../game/audio';
import { persistSettings, settings } from '../game/store';

export const click = () => audio.play('ui', 0.6);

export function Btn({ children, onClick, variant = 'primary', disabled, small, className = '' }: {
  children: ReactNode; onClick?: () => void; variant?: 'primary' | 'ghost' | 'danger' | 'gold'; disabled?: boolean; small?: boolean; className?: string;
}) {
  const base = 'relative font-display tracking-[0.12em] uppercase transition-all duration-150 border select-none disabled:opacity-35 disabled:cursor-not-allowed';
  const size = small ? 'px-4 py-1.5 text-[13px]' : 'px-7 py-3 text-[17px]';
  const col = {
    primary: 'bg-cyan-400/10 border-cyan-300/60 text-cyan-100 hover:bg-cyan-300/25 hover:border-cyan-200 hover:shadow-[0_0_24px_rgba(80,230,255,0.35)]',
    ghost: 'bg-white/5 border-white/20 text-slate-200 hover:bg-white/15 hover:border-white/50',
    danger: 'bg-red-500/10 border-red-400/60 text-red-100 hover:bg-red-400/25',
    gold: 'bg-amber-400/15 border-amber-300/70 text-amber-100 hover:bg-amber-300/30 hover:shadow-[0_0_24px_rgba(255,200,80,0.35)]',
  }[variant];
  return (
    <button disabled={disabled} className={`${base} ${size} ${col} ${className}`} style={{ clipPath: 'polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)' }}
      onClick={() => { click(); onClick?.(); }}>
      {children}
    </button>
  );
}

export function Panel({ children, title, className = '' }: { children: ReactNode; title?: string; className?: string }) {
  return (
    <div className={`relative bg-[#06101c]/85 backdrop-blur-md border border-cyan-300/25 ${className}`} style={{ clipPath: 'polygon(14px 0, 100% 0, 100% calc(100% - 14px), calc(100% - 14px) 100%, 0 100%, 0 14px)' }}>
      {title && <div className="px-5 pt-3 pb-2 font-display text-cyan-200 tracking-[0.18em] uppercase text-[15px] border-b border-cyan-300/15">{title}</div>}
      {children}
    </div>
  );
}

export function Slider({ label, value, min, max, step = 0.05, onChange, fmt }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; fmt?: (v: number) => string }) {
  return (
    <label className="flex items-center gap-4 py-1.5">
      <span className="w-56 text-[16px] text-slate-200">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} className="flex-1 accent-cyan-300"
        onChange={(e) => { onChange(parseFloat(e.target.value)); persistSettings(); audio.applyVolumes(); }} />
      <span className="w-16 text-right text-cyan-200 text-[15px] tabular-nums">{fmt ? fmt(value) : value.toFixed(2)}</span>
    </label>
  );
}

export function Toggle({ label, value, onChange, hint }: { label: string; value: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <div className="flex items-center gap-4 py-1.5 cursor-pointer" onClick={() => { click(); onChange(!value); persistSettings(); }}>
      <span className="w-56 text-[16px] text-slate-200">{label}</span>
      <span className={`w-12 h-6 rounded-full border transition-all relative ${value ? 'bg-cyan-400/40 border-cyan-200' : 'bg-white/5 border-white/30'}`}>
        <span className={`absolute top-0.5 w-4 h-4 rounded-full transition-all ${value ? 'left-7 bg-cyan-100' : 'left-1 bg-slate-400'}`} />
      </span>
      <span className="text-slate-400 text-[14px]">{value ? 'Açık' : 'Kapalı'}</span>
      {hint && <span className="text-slate-500 text-[13px] hidden md:inline">{hint}</span>}
    </div>
  );
}

export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { v: T; t: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex items-center gap-4 py-1.5">
      <span className="w-56 text-[16px] text-slate-200">{label}</span>
      <div className="flex gap-2 flex-wrap">
        {options.map((o) => (
          <button key={o.v} onClick={() => { click(); onChange(o.v); persistSettings(); }}
            className={`px-3 py-1 text-[14px] border font-display tracking-wide transition-all ${value === o.v ? 'bg-cyan-400/30 border-cyan-200 text-white' : 'bg-white/5 border-white/20 text-slate-300 hover:bg-white/15'}`}>
            {o.t}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Bar({ k, color = '#4fe1ff', label }: { k: number; color?: string; label?: string }) {
  return (
    <div className="flex items-center gap-2">
      {label && <span className="w-16 text-[12px] text-slate-400 uppercase tracking-wider">{label}</span>}
      <div className="flex-1 h-[6px] bg-white/10"><div className="h-full" style={{ width: `${Math.max(2, Math.min(100, k * 100))}%`, background: color }} /></div>
    </div>
  );
}

export const useS = () => settings;
