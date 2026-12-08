import { useEffect, useRef, useState } from 'react';
import { Game } from '../game/engine';
import { audio } from '../game/audio';
import { patchUI, settings, ui, useUI } from '../game/store';
import { activeGame } from '../game/engine';
import { Btn } from './common';

const WHO_COLOR: Record<string, string> = { Selvi: '#7ae8ff', Varek: '#ff7a5a', Taret: '#ffc060', Kıvılcım: '#8ab4ff', Sistem: '#ffffff' };

export function GameView() {
  const u = useUI();
  const cRef = useRef<HTMLCanvasElement>(null); const hRef = useRef<HTMLCanvasElement>(null);
  const [loading, setLoading] = useState(true); const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const l = ui.launch; if (!l) return;
    let game: Game | null = null;
    const t = setTimeout(() => {
      try {
        game = new Game(cRef.current!, hRef.current!, l);
        setLoading(false); game.lock();
      } catch (e) { console.error(e); setErr((e as Error).message || 'Bilinmeyen hata'); setLoading(false); }
    }, 120);
    return () => { clearTimeout(t); game?.dispose(); };
  }, []);

  const playing = u.screen === 'game';
  const sub = u.subtitle; const who = sub ? sub.who.split(' — ')[0] : '';
  return (
    <div className="absolute inset-0 bg-black">
      <canvas ref={cRef} className="absolute inset-0 w-full h-full" />
      <canvas ref={hRef} className="absolute inset-0 w-full h-full pointer-events-none" />
      {playing && !loading && (
        <>
          <div className="absolute top-4 left-4 max-w-[400px] pointer-events-none">
            <div className="bg-[#04101e]/70 border-l-4 border-amber-300 px-4 py-2" style={{ backdropFilter: 'blur(4px)' }}>
              <div className="font-display text-amber-300 text-[13px] tracking-[0.2em] uppercase">{u.missionName || 'Görev'}</div>
              <div className="text-white text-[19px] leading-tight">{u.objective}</div>
              {u.objectiveHint && <div className="text-cyan-200/80 text-[14px] mt-1 leading-snug">{u.objectiveHint}</div>}
            </div>
          </div>
          <div className="absolute top-4 right-4 w-[360px] flex flex-col gap-2 pointer-events-none">
            {u.toasts.map((t) => (
              <div key={t.id} style={{ animation: 'toastIn .25s ease-out' }} className={`px-4 py-2 border-r-4 text-[17px] bg-[#04101e]/80 ${t.kind === 'good' ? 'border-emerald-300 text-emerald-100' : t.kind === 'warn' ? 'border-amber-300 text-amber-100' : 'border-cyan-300 text-cyan-100'}`}>{t.text}</div>
            ))}
          </div>
          {sub && (
            <div key={sub.id} className="absolute left-0 right-0 bottom-[150px] flex justify-center pointer-events-none px-6" style={{ animation: 'subIn .2s ease-out' }}>
              <div className={`max-w-[900px] text-center px-6 py-2 ${settings.subtitleBg ? 'bg-black/65' : ''}`} style={{ fontSize: 22 * settings.subtitleSize, textShadow: '0 2px 6px #000, 0 0 3px #000' }}>
                <span className="font-display font-bold mr-2" style={{ color: WHO_COLOR[who] ?? '#9fe' }}>{sub.who}:</span>
                <span className="text-white">{sub.text}</span>
              </div>
            </div>
          )}
          {!u.locked && !u.choice && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/40 cursor-pointer" onClick={() => { audio.init(); activeGame?.lock(); }}>
              <div className="font-display text-3xl text-white tracking-[0.2em] animate-pulse">DEVAM ETMEK İÇİN TIKLA</div>
            </div>
          )}
        </>
      )}
      {u.choice && (
        <div className="absolute inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#06101c] border border-amber-300/50 p-8 max-w-[760px] w-full" style={{ clipPath: 'polygon(16px 0,100% 0,100% calc(100% - 16px),calc(100% - 16px) 100%,0 100%,0 16px)' }}>
            <div className="font-display text-amber-300 tracking-[0.25em] text-[14px] mb-1">BÜYÜK KARAR</div>
            <div className="font-display text-3xl text-white mb-2">{u.choice.title}</div>
            <p className="text-slate-300 text-[17px] mb-5">Varek hattan konuşuyor: "Mavnadaki mürettebat ya da sökücü donanım… Seçimini yap, Ufuk-1. İkisini birden kurtaramazsın." Kararın kurtarılan sağ kalanları ve müttefik desteğini etkiler.</p>
            <div className="grid md:grid-cols-2 gap-4">
              {(['a', 'b'] as const).map((k) => (
                <button key={k} onClick={() => { const g = activeGame; g?.missions.choose(k); g?.lock(); }} className="text-left p-4 border border-cyan-300/40 bg-cyan-300/10 hover:bg-cyan-300/25 transition-all">
                  <div className="font-display text-xl text-white mb-1">{u.choice![k].label}</div>
                  <div className="text-slate-300 text-[15px]">{k === 'a' ? 'Sivil teknisyenleri kurtar: +12 sağ kalan, müttefik teknisyen desteği.' : 'Sökücü donanımı yok et: ek 160 hurda, Kül Hattı\'nın ilerleyişi yavaşlar.'}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      {loading && (
        <div className="absolute inset-0 bg-[#02040a] flex flex-col items-center justify-center gap-4">
          <div className="font-display text-4xl text-white tracking-[0.3em]">YÜKLENİYOR</div>
          <div className="w-72 h-1 bg-white/10 overflow-hidden"><div className="h-full w-1/3 bg-cyan-300 animate-[pulse_1s_infinite]" /></div>
          <div className="text-slate-400">Ada oluşturuluyor, yerçekimi çapaları hizalanıyor…</div>
        </div>
      )}
      {err && (
        <div className="absolute inset-0 bg-[#02040a] flex flex-col items-center justify-center gap-4 p-8 text-center">
          <div className="font-display text-3xl text-red-300">3B motor başlatılamadı</div>
          <div className="text-slate-300 max-w-xl">Bu oyun WebGL2 gerektirir. Tarayıcınızda donanım hızlandırmayı etkinleştirin ve sayfayı yenileyin.<br /><span className="text-slate-500 text-sm">{err}</span></div>
          <Btn onClick={() => patchUI({ launch: null, screen: 'main' })}>Ana Menü</Btn>
        </div>
      )}
    </div>
  );
}
