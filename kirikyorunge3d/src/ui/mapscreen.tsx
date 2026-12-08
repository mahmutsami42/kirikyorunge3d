import { useEffect, useRef, useState } from 'react';
import { ISLANDS, MISSIONS } from '../data/world';
import { activeGame } from '../game/engine';
import { progress, setScreen, useUI } from '../game/store';
import { Btn, Panel } from './common';
import { RobotDetail, RobotGrid } from './hangar';

function StarMap({ showAll }: { showAll: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const rot = useRef({ yaw: 0.6, pitch: 0.55, drag: false, lx: 0, ly: 0, auto: true });
  useEffect(() => {
    const c = ref.current!; const ctx = c.getContext('2d')!; let raf = 0; let t = 0;
    const stars = Array.from({ length: 140 }, () => [Math.random(), Math.random(), Math.random()]);
    const visited = (id: string) => showAll || id === 'capa9' || (id === 'neris' && (progress.mission >= 1 || progress.sliceDone));
    const draw = () => {
      raf = requestAnimationFrame(draw); t += 0.016;
      const W = c.width = c.clientWidth * 1; const H = c.height = c.clientHeight * 1;
      const r = rot.current; if (r.auto && !r.drag) r.yaw += 0.0025;
      ctx.fillStyle = '#030914'; ctx.fillRect(0, 0, W, H);
      stars.forEach((s) => { ctx.fillStyle = `rgba(200,225,255,${0.2 + s[2] * 0.5})`; ctx.fillRect(s[0] * W, s[1] * H, 1.4, 1.4); });
      const sc = Math.min(W, H) / 78000; const cy = Math.cos(r.yaw); const sy = Math.sin(r.yaw); const cp = Math.cos(r.pitch); const sp = Math.sin(r.pitch);
      const proj = (p: number[]) => {
        const x = p[0] - 12000; const y = p[1] * 4; const z = p[2] + 8000;
        const x1 = x * cy - z * sy; const z1 = x * sy + z * cy; const y1 = y * cp - z1 * sp; const z2 = y * sp + z1 * cp;
        return { x: W / 2 + x1 * sc, y: H / 2 - y1 * sc * 0.9, d: z2 };
      };
      // ızgara
      ctx.strokeStyle = 'rgba(80,160,220,0.12)'; ctx.lineWidth = 1;
      for (let g = -40000; g <= 40000; g += 10000) {
        let a = proj([g, -2000, -40000]); let b = proj([g, -2000, 40000]); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        a = proj([-40000, -2000, g]); b = proj([40000, -2000, g]); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
      // rota
      const capa = ISLANDS[0].mapPos; const neris = ISLANDS[1].mapPos;
      const a = proj(capa); const b = proj(neris);
      ctx.setLineDash([8, 6]); ctx.strokeStyle = 'rgba(255,200,80,0.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.setLineDash([]);
      // adalar
      const list = ISLANDS.map((i) => ({ i, p: proj(i.mapPos), base: proj([i.mapPos[0], -2000, i.mapPos[2]]) })).sort((u, v) => v.p.d - u.p.d);
      for (const { i, p, base } of list) {
        const known = visited(i.id);
        ctx.strokeStyle = 'rgba(120,200,255,0.18)'; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(base.x, base.y); ctx.stroke();
        if (i.kind === 'planet') {
          const R = 34 + Math.sin(t) * 0.5; const gr = ctx.createRadialGradient(p.x - 8, p.y - 8, 4, p.x, p.y, R); gr.addColorStop(0, '#f0c090'); gr.addColorStop(1, '#6a3a22');
          ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, 7); ctx.fill();
          ctx.strokeStyle = 'rgba(200,210,230,0.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(p.x, p.y, R * 1.7, R * 0.5, -0.4, 0.3, 4.9); ctx.stroke();
          ctx.fillStyle = '#ffd35a'; ctx.font = '700 15px Rajdhani'; ctx.textAlign = 'center'; ctx.fillText(`10 · ${i.name.toUpperCase()} — GEZEGEN`, p.x, p.y - R - 12);
        } else {
          const col = known ? '#7ae8ff' : '#456'; ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(p.x, p.y, 15, 6, 0, 0, 7); ctx.fill();
          ctx.fillStyle = known ? '#3a8aa8' : '#2a3a4a'; ctx.beginPath(); ctx.moveTo(p.x - 14, p.y + 1); ctx.lineTo(p.x, p.y + 15); ctx.lineTo(p.x + 14, p.y + 1); ctx.fill();
          ctx.strokeStyle = known ? 'rgba(122,232,255,0.5)' : 'rgba(100,130,160,0.3)'; ctx.beginPath(); ctx.arc(p.x, p.y, 22, 0, 7); ctx.stroke();
          ctx.fillStyle = known ? '#fff' : '#789'; ctx.font = '700 14px Rajdhani'; ctx.textAlign = 'center';
          ctx.fillText(`${i.index} · ${known ? i.name.toUpperCase() : 'BİLİNMEYEN ADA'}`, p.x, p.y - 28);
          ctx.font = '500 11px Rajdhani'; ctx.fillStyle = '#8bd'; ctx.fillText(known ? 'yüzen ada' : 'keşfedilmedi', p.x, p.y - 17);
        }
      }
      // oyuncu
      const g = activeGame;
      if (g) { const ab = g.getAbs(); const q = proj([ab.x, ab.y, ab.z]); ctx.fillStyle = '#ffd35a'; ctx.beginPath(); ctx.moveTo(q.x, q.y - 9); ctx.lineTo(q.x - 6, q.y + 6); ctx.lineTo(q.x + 6, q.y + 6); ctx.fill(); ctx.font = '700 13px Rajdhani'; ctx.textAlign = 'left'; ctx.fillText('SEN', q.x + 10, q.y); }
      // Solvar
      const s = proj([-30000, 8000, -34000]); const gr2 = ctx.createRadialGradient(s.x, s.y, 2, s.x, s.y, 46); gr2.addColorStop(0, '#ffb070'); gr2.addColorStop(0.3, 'rgba(255,100,40,0.5)'); gr2.addColorStop(1, 'rgba(255,60,20,0)');
      ctx.fillStyle = gr2; ctx.beginPath(); ctx.arc(s.x, s.y, 46, 0, 7); ctx.fill(); ctx.fillStyle = '#ffd0a0'; ctx.font = '700 13px Rajdhani'; ctx.textAlign = 'center'; ctx.fillText('SOLVAR (kararsız yıldız)', s.x, s.y + 60);
    };
    draw();
    const dn = (e: PointerEvent) => { rot.current.drag = true; rot.current.lx = e.clientX; rot.current.ly = e.clientY; rot.current.auto = false; c.setPointerCapture(e.pointerId); };
    const mv = (e: PointerEvent) => { if (!rot.current.drag) return; rot.current.yaw += (e.clientX - rot.current.lx) * 0.006; rot.current.pitch = Math.max(0.05, Math.min(1.4, rot.current.pitch + (e.clientY - rot.current.ly) * 0.005)); rot.current.lx = e.clientX; rot.current.ly = e.clientY; };
    const up = () => { rot.current.drag = false; };
    c.addEventListener('pointerdown', dn); c.addEventListener('pointermove', mv); c.addEventListener('pointerup', up);
    return () => { cancelAnimationFrame(raf); c.removeEventListener('pointerdown', dn); c.removeEventListener('pointermove', mv); c.removeEventListener('pointerup', up); };
  }, [showAll]);
  return <canvas ref={ref} className="w-full h-[520px] cursor-grab border border-cyan-300/20" />;
}

export function MapScreen() {
  useUI();
  const g = activeGame; const story = g?.mode === 'story';
  const [tab, setTab] = useState<'gorev' | 'harita' | 'robot' | 'kesif'>('gorev');
  const [sel, setSel] = useState('kivilcim');
  const tabs: [typeof tab, string][] = [['gorev', 'Görevler'], ['harita', '3B Yıldız Haritası'], ['robot', 'Robotlar'], ['kesif', 'Keşifler']];
  const close = () => { setScreen('game'); g?.lock(); };
  const pois = g ? g.uni.islands.flatMap((i) => i.pois.map((p) => ({ id: i.def.id + ':' + p.id, name: p.name, isl: i.def.name }))) : [];
  const caches = g ? g.uni.islands.flatMap((i) => i.caches) : [];
  return (
    <div className="absolute inset-0 bg-[#02060d]/92 backdrop-blur-sm p-6 overflow-auto">
      <div className="max-w-[1300px] mx-auto">
        <div className="flex items-end justify-between mb-4">
          <div className="font-display text-4xl text-white tracking-[0.15em] uppercase">Kampanya Haritası</div>
          <Btn variant="gold" onClick={close}>Oyuna Dön</Btn>
        </div>
        <div className="flex gap-2 mb-4">{tabs.map(([k, t]) => <Btn key={k} small variant={tab === k ? 'primary' : 'ghost'} onClick={() => setTab(k)}>{t}</Btn>)}</div>
        {tab === 'gorev' && (
          <div className="grid gap-5 lg:grid-cols-[1fr_420px]">
            <Panel title="Görev Panosu" className="p-5 space-y-4">
              {MISSIONS.map((m, mi) => {
                const cur = g?.missions.mission?.id === m.id; const done = progress.sliceDone || progress.mission > mi;
                return (
                  <div key={m.id} className={`border p-3 ${cur ? 'border-amber-300/70 bg-amber-300/10' : 'border-white/15 bg-white/5'}`}>
                    <div className="flex justify-between"><div className="font-display text-xl text-white">{m.name}</div><div className="text-sm text-cyan-200">{done ? '✓ TAMAMLANDI' : cur ? '▶ AKTİF' : 'BEKLEMEDE'}</div></div>
                    <div className="text-slate-300 text-[15px] mb-2">{m.desc}</div>
                    <ul className="text-[14px] space-y-0.5">
                      {m.steps.map((s, si) => { const sd = done || progress.mission > mi || (cur && g!.missions.stepIdx > si); const sc = cur && g!.missions.stepIdx === si; return <li key={si} className={sd ? 'text-emerald-300' : sc ? 'text-amber-200' : 'text-slate-500'}>{sd ? '✓' : sc ? '▶' : '·'} {s.text}</li>; })}
                    </ul>
                  </div>
                );
              })}
              <div className="border border-white/15 bg-white/5 p-3">
                <div className="font-display text-lg text-white mb-1">İsteğe Bağlı Etkinlikler — Çapa-9 / Neris</div>
                <ul className="text-[14px] text-slate-300 space-y-0.5">
                  <li>{progress.bestTrial ? '✓' : '·'} Halka Zaman Denemesi (altın halka, Çapa-9 batısı){progress.bestTrial ? ` — en iyi: ${progress.bestTrial.toFixed(1)} sn` : ''}</li>
                  <li>{progress.outpostDone ? '✓' : '·'} Kül Hattı Karakolu: jeneratörü yok et (Çapa-9 güneybatı)</li>
                  <li>· Gizli depolar: {progress.caches.length}/{caches.length + progress.caches.length} bulundu — kırılabilir duvarları Çekiç/Volkan yıkar</li>
                  <li>· Neris rotasında kurtarma kapsülleri (kurtarılan: {progress.rescued})</li>
                </ul>
              </div>
            </Panel>
            <div className="space-y-4">
              <Panel title="Birleşim Bileşenleri" className="p-4">
                <div className="grid grid-cols-3 gap-2">
                  {ISLANDS.slice(0, 9).map((i) => { const got = progress.components.includes(i.component); return (
                    <div key={i.id} className={`p-2 border text-center text-[13px] ${got ? 'border-amber-300 bg-amber-300/15 text-amber-100' : 'border-white/15 text-slate-500'}`}>{i.index}. {got ? i.component : '???'}<div className="text-[11px] opacity-70">{i.name}</div></div>); })}
                </div>
                <div className="text-slate-400 text-[13px] mt-2">Her yüzen adada bir bileşen var. Dokuz bileşen ve on beş robot, 10. destinasyon Asterion gezegeninde Ufuk Titanı'nı oluşturur.</div>
              </Panel>
              <Panel title="Karar Defteri" className="p-4 text-[15px] text-slate-300">
                {Object.keys(progress.decisions).length === 0 ? 'Henüz büyük bir karar vermedin.' : Object.entries(progress.decisions).map(([k, v]) => <div key={k}>• {k === 'capa_barge' ? (v === 'a' ? 'Çapa-9: Mürettebatı kurtardın' : 'Çapa-9: Sökücü donanımı yok ettin') : k}</div>)}
                <div className="mt-2 text-emerald-300">Kurtarılan sağ kalan: {progress.rescued}</div>
              </Panel>
            </div>
          </div>
        )}
        {tab === 'harita' && (
          <div>
            <StarMap showAll={!story} />
            <div className="text-slate-400 text-[14px] mt-2">Sürükleyerek döndür. 1–9: yüzen adalar (gezegen değildir). 10: Asterion — kampanyanın tek gerçek gezegeni. Sarı kesikli çizgi: Çapa-9 → Neris uçuş koridoru. Hiçbir ada menüden ışınlanılmaz: ilk varış her zaman uçarak gerçekleşir.</div>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-2 mt-3">
              {ISLANDS.map((i) => <div key={i.id} className={`p-2 border text-[13px] ${i.kind === 'planet' ? 'border-amber-300/60 bg-amber-300/10' : 'border-white/15 bg-white/5'}`}><div className="font-display text-white">{i.index}. {i.name}</div><div className="text-slate-400">{i.kind === 'planet' ? 'GEZEGEN' : 'Yüzen ada'} · {i.title}</div></div>)}
            </div>
          </div>
        )}
        {tab === 'robot' && (
          <div className="grid gap-5 lg:grid-cols-[480px_1fr]">
            <Panel className="p-4"><RobotGrid selected={sel} onSelect={setSel} locked={(id) => story ? !progress.unlocked.includes(id) : false} cols={4} /></Panel>
            <Panel className="p-5"><RobotDetail id={sel} /></Panel>
          </div>
        )}
        {tab === 'kesif' && (
          <Panel title="Keşfedilen Konumlar" className="p-5">
            <div className="grid md:grid-cols-2 gap-2">{pois.map((p) => { const d = progress.discovered.includes(p.id); return <div key={p.id} className={`p-2 border ${d ? 'border-emerald-300/50 text-emerald-200 bg-emerald-300/10' : 'border-white/15 text-slate-500'}`}>{d ? '✓' : '?'} {d ? p.name : 'Keşfedilmemiş konum'} <span className="text-xs opacity-60">— {p.isl}</span></div>; })}</div>
            <div className="text-slate-300 mt-3">Gizli depolar: {progress.caches.length} bulundu.</div>
          </Panel>
        )}
      </div>
    </div>
  );
}
