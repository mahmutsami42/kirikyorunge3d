import { useEffect, useRef, useState } from 'react';
import { ROBOTS } from '../data/robots';
import { ISLANDS } from '../data/world';
import { activeGame } from '../game/engine';
import { audio } from '../game/audio';
import { keyLabel } from '../game/input';
import { runLiveTests, runPureTests, TestResult } from '../game/selftest';
import {
  ACTION_LABELS, ActionId, DEFAULT_BINDINGS, LaunchParams, SAVE_SLOTS, deleteSave, emit, latestSave, newProgress, patchUI, persistSettings,
  readSave, resetSettings, setProgress, setScreen, settings, toast, ui, useUI, writeSave,
} from '../game/store';
import { Btn, Choice, Panel, Slider, Toggle } from './common';
import { RobotDetail, RobotGrid } from './hangar';

export function startGame(l: LaunchParams) {
  audio.init();
  patchUI({ launch: l, gameKey: ui.gameKey + 1, screen: 'game', result: null, choice: null, subtitle: null, toasts: [], objective: '', objectiveHint: '' });
}
export function leaveGame() { patchUI({ launch: null, screen: 'main', result: null, choice: null, subtitle: null }); }

// ---------------------------------------------------------------- ana menü
function MenuBackdrop() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!; const ctx = c.getContext('2d')!; let raf = 0; let t = 0;
    const stars = Array.from({ length: 220 }, () => ({ x: Math.random(), y: Math.random(), z: Math.random(), s: Math.random() * 6 }));
    const isl = Array.from({ length: 6 }, (_, i) => ({ x: Math.random(), y: 0.15 + Math.random() * 0.7, s: 0.5 + Math.random() * 1.2, v: 0.00004 + Math.random() * 0.00007, c: ['#3a6a8a', '#8a5a3a', '#3a8a5a', '#6a6a9a', '#9a4a3a', '#5a7a9a'][i], seed: Math.random() * 100 }));
    const draw = () => {
      raf = requestAnimationFrame(draw); t += 0.016;
      const W = c.width = c.clientWidth; const H = c.height = c.clientHeight;
      const bg = ctx.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#02040c'); bg.addColorStop(0.7, '#0a1226'); bg.addColorStop(1, '#2a1428'); ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
      const neb = ctx.createRadialGradient(W * 0.3, H * 0.4, 10, W * 0.3, H * 0.4, W * 0.5); neb.addColorStop(0, 'rgba(90,40,140,0.35)'); neb.addColorStop(1, 'rgba(90,40,140,0)'); ctx.fillStyle = neb; ctx.fillRect(0, 0, W, H);
      stars.forEach((s) => { const a = 0.3 + 0.7 * Math.abs(Math.sin(t * 0.6 + s.s)); ctx.fillStyle = `rgba(210,230,255,${a * (0.3 + s.z * 0.7)})`; ctx.fillRect(s.x * W, s.y * H, 1 + s.z * 1.5, 1 + s.z * 1.5); });
      const sx = W * 0.82; const sy = H * 0.2; const sg = ctx.createRadialGradient(sx, sy, 5, sx, sy, W * 0.28);
      sg.addColorStop(0, 'rgba(255,200,140,1)'); sg.addColorStop(0.08, 'rgba(255,120,50,0.9)'); sg.addColorStop(0.35, 'rgba(255,70,30,0.25)'); sg.addColorStop(1, 'rgba(255,60,20,0)'); ctx.fillStyle = sg; ctx.fillRect(0, 0, W, H);
      isl.forEach((o) => {
        o.x -= o.v; if (o.x < -0.2) o.x = 1.2;
        const x = o.x * W; const y = o.y * H + Math.sin(t * 0.5 + o.seed) * 6; const r = 70 * o.s * (W / 1400);
        ctx.fillStyle = 'rgba(60,40,40,0.95)'; ctx.beginPath(); ctx.moveTo(x - r, y);
        for (let k = 1; k <= 6; k++) ctx.lineTo(x - r + (2 * r * k) / 8 + Math.sin(o.seed + k) * 5, y + r * 0.9 * Math.sin((k / 7) * Math.PI) * (0.6 + 0.4 * Math.abs(Math.sin(o.seed * k))));
        ctx.lineTo(x + r, y); ctx.closePath(); ctx.fill();
        ctx.fillStyle = o.c; ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.22, 0, 0, 7); ctx.fill();
        ctx.strokeStyle = 'rgba(120,230,255,0.45)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(x, y - r * 0.1, r * 1.1, r * 0.8, 0, Math.PI, Math.PI * 2); ctx.stroke();
      });
      // uçak silueti
      const jx = ((t * 120) % (W + 400)) - 200; const jy = H * 0.62 + Math.sin(t * 1.3) * 18;
      ctx.save(); ctx.translate(jx, jy); ctx.rotate(Math.sin(t * 1.3) * 0.05); ctx.fillStyle = '#9ad8ff'; ctx.shadowColor = '#4fe1ff'; ctx.shadowBlur = 18;
      ctx.beginPath(); ctx.moveTo(34, 0); ctx.lineTo(-18, -5); ctx.lineTo(-26, -22); ctx.lineTo(-22, -4); ctx.lineTo(-30, 0); ctx.lineTo(-22, 4); ctx.lineTo(-26, 22); ctx.lineTo(-18, 5); ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0; const fl = ctx.createLinearGradient(-30, 0, -110, 0); fl.addColorStop(0, 'rgba(255,200,100,0.9)'); fl.addColorStop(1, 'rgba(255,120,40,0)'); ctx.fillStyle = fl; ctx.beginPath(); ctx.moveTo(-26, -3); ctx.lineTo(-110 - Math.random() * 10, 0); ctx.lineTo(-26, 3); ctx.fill(); ctx.restore();
    };
    draw(); return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas ref={ref} className="absolute inset-0 w-full h-full" />;
}

export function MainMenu() {
  const ui = useUI(); void ui;
  const save = latestSave();
  return (
    <div className="absolute inset-0 overflow-hidden">
      <MenuBackdrop />
      <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/30 to-transparent" />
      <div className="relative z-10 h-full flex flex-col justify-center px-10 md:px-24 max-w-[900px]">
        <div className="font-display text-cyan-300/90 tracking-[0.5em] text-sm mb-2">UFUK FİLOSU PRESENTS</div>
        <h1 className="font-display font-extrabold leading-[0.9] text-white tracking-[0.04em]" style={{ fontSize: 'clamp(2.8rem, 11vh, 6.5rem)', textShadow: '0 0 40px rgba(80,200,255,0.45), 0 4px 0 #0a3a5a' }}>KIRIK<br />YÖRÜNGE</h1>
        <div className="font-display text-amber-300 tracking-[0.35em] text-2xl md:text-3xl mt-3">SON BİRLEŞİM</div>
        <div className="text-slate-400 tracking-[0.25em] text-[12px] mt-1 mb-4">BROKEN ORBIT: THE LAST CONVERGENCE</div>
        <div className="flex flex-col gap-2 items-start [&_button]:!py-2 [&_button]:!text-[15px]">
          <Btn variant="gold" onClick={() => setScreen('campaign')}>Yeni Oyun</Btn>
          <Btn disabled={!save} onClick={() => { if (save) { setProgress(save.data); startGame({ mode: 'story', robot: save.data.robot, squad: save.data.squad, island: 'capa9', resume: true }); } }}>Devam Et{save ? '' : ' (kayıt yok)'}</Btn>
          <Btn onClick={() => setScreen('practice')}>Serbest Pratik</Btn>
          <Btn variant="ghost" onClick={() => setScreen('saves')}>Kayıtlar</Btn>
          <Btn variant="ghost" onClick={() => { patchUI({ settingsBack: 'main' }); setScreen('settings'); }}>Ayarlar</Btn>
          <Btn variant="ghost" onClick={() => setScreen('tests')}>Sistem Testleri</Btn>
          <Btn variant="ghost" onClick={() => setScreen('about')}>Çıkış</Btn>
        </div>
      </div>
      <div className="absolute bottom-3 right-5 text-slate-500 text-[12px] z-10">Tarayıcıda oynanabilir 3B prototip · Dikey dilim: Çapa-9 → Neris · Fare + klavye veya kumanda</div>
    </div>
  );
}

export function About() {
  return (
    <Shell title="Çıkış" back="main">
      <Panel className="p-6 max-w-2xl text-[17px] text-slate-200 space-y-3">
        <p>Oyunu kapatmak için tarayıcı sekmesini kapatabilirsiniz. İlerlemeniz yerel olarak kaydedilir.</p>
        <p className="text-slate-400 text-[15px]">KIRIK YÖRÜNGE: SON BİRLEŞİM — Ufuk Filosu, Solvar çökmeden önce dokuz yüzen adayı ve Asterion gezegenini kurtarmaya çalışıyor.</p>
        <p className="text-slate-400 text-[14px]">Bu sürüm bir <b>dikey dilimdir</b>: Çapa-9 (başlangıç adası), Çapa-9 → Neris uçuş rotası, Kül Muhafızı savaşı, tüm 15 robot (Serbest Pratik'te hepsi açık) ve tüm 10 destinasyonun keşfedilebilir ortamları. Tam kampanya (adalar 3–9, Ufuk Titanı ve Kara Taç) henüz tamamlanmadı.</p>
      </Panel>
    </Shell>
  );
}

export function Shell({ title, back, children, right }: { title: string; back: 'main' | 'pause' | 'game'; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="absolute inset-0 overflow-auto bg-[#02060d]/90 backdrop-blur-md p-6 md:p-10">
      <div className="max-w-[1300px] mx-auto">
        <div className="flex items-end justify-between mb-5 gap-4 flex-wrap">
          <div className="font-display text-3xl md:text-4xl text-white tracking-[0.15em] uppercase">{title}</div>
          <div className="flex gap-3">{right}<Btn variant="ghost" onClick={() => { if (back === 'game') { setScreen('game'); activeGame?.lock(); } else setScreen(back); }}>Geri</Btn></div>
        </div>
        {children}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- yeni oyun
export function Campaign() {
  return (
    <Shell title="Yeni Oyun — Hikâye" back="main">
      <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
        <Panel title="Kırık Yörünge" className="p-6 text-[17px] leading-relaxed text-slate-200 space-y-3">
          <p>Solvar yıldızı kararsızlaşıyor. <b className="text-amber-300">Kül Hattı</b>, dev bir tahliye gemisini çalıştırmak için dokuz yüzen adadaki kadim enerji çekirdeklerini söküyor. Komutanları <b className="text-amber-300">Varek</b>'e göre adaları feda etmek, hayatta kalanları kurtarmanın tek yolu.</p>
          <p>Sen <b className="text-cyan-300">Ufuk Filosu</b>'nun lideri Ufuk-1'sin: küçük bir dönüşebilen robot ekibi. Her adada bir <b>Birleşim</b> bileşeni gizli; çekirdekler birbirine tepki veriyor. Onuncu ve son durak, kampanyanın tek gerçek gezegeni <b className="text-amber-300">Asterion</b>.</p>
          <p className="text-slate-400 text-[15px]">Bu sürüm: <b>Çapa-9</b> uyanış görevi → <b>Neris</b> rotası. E: dönüşüm · C: kamera · Shift: takviye/atılım · F: etkileşim/kilit · Tab: harita.</p>
          <div className="pt-3"><Btn variant="gold" onClick={() => { setProgress(newProgress()); startGame({ mode: 'story', robot: 'kivilcim', squad: [], island: 'capa9' }); }}>Hikâyeyi Başlat</Btn></div>
        </Panel>
        <Panel title="Destinasyonlar" className="p-4">
          <div className="space-y-1.5 text-[15px]">
            {ISLANDS.map((i) => (
              <div key={i.id} className={`flex gap-3 px-2 py-1 border ${i.kind === 'planet' ? 'border-amber-300/60 bg-amber-300/10' : 'border-white/10 bg-white/5'}`}>
                <span className="font-display text-cyan-300 w-6">{i.index}</span>
                <span className="font-display text-white w-24">{i.name}</span>
                <span className="text-slate-400 flex-1">{i.title}</span>
                <span className={`text-[12px] ${i.kind === 'planet' ? 'text-amber-300' : 'text-cyan-300'}`}>{i.kind === 'planet' ? 'GEZEGEN' : 'YÜZEN ADA'}</span>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </Shell>
  );
}

// ---------------------------------------------------------------- serbest pratik
export function PracticeMenu() {
  const [island, setIsland] = useState('capa9'); const [robot, setRobot] = useState('kivilcim'); const [squad, setSquad] = useState<string[]>([]);
  const [dmg, setDmg] = useState(1); const [hp, setHp] = useState(1); const [agg, setAgg] = useState(1);
  const [, force] = useState(0);
  const tog = (id: string) => setSquad((s) => (s.includes(id) ? s.filter((x) => x !== id) : id === robot ? s : s.length >= 2 ? [s[1], id] : [...s, id]));
  return (
    <Shell title="Serbest Pratik" back="main" right={<Btn variant="gold" onClick={() => startGame({ mode: 'practice', robot, squad: squad.filter((s) => s !== robot), island, opts: { dmg, hp, agg } })}>Pratiği Başlat</Btn>}>
      <div className="grid gap-5 lg:grid-cols-[430px_1fr_420px]">
        <Panel title="Ortam — 10 destinasyon" className="p-3">
          <div className="space-y-1.5 max-h-[640px] overflow-auto pr-1">
            {ISLANDS.map((i) => (
              <button key={i.id} onClick={() => setIsland(i.id)} className={`w-full text-left px-3 py-2 border transition-all ${island === i.id ? 'border-cyan-200 bg-cyan-300/20' : 'border-white/10 bg-white/5 hover:bg-white/10'}`}>
                <div className="flex justify-between"><span className="font-display text-white text-lg">{i.index}. {i.name}</span><span className={`text-[12px] ${i.kind === 'planet' ? 'text-amber-300' : 'text-cyan-300'}`}>{i.kind === 'planet' ? 'GEZEGEN' : 'YÜZEN ADA'}</span></div>
                <div className="text-slate-400 text-[13px] leading-tight">{i.title} — {i.desc}</div>
              </button>
            ))}
          </div>
        </Panel>
        <div className="space-y-4">
          <Panel title="Robot — 15 robotun hepsi açık" className="p-3">
            <RobotGrid selected={robot} onSelect={(id) => { setRobot(id); setSquad((s) => s.filter((x) => x !== id)); }} cols={5} />
          </Panel>
          <Panel className="p-4"><RobotDetail id={robot} /></Panel>
        </div>
        <div className="space-y-4">
          <Panel title="Takım Arkadaşları (en fazla 2)" className="p-3">
            <div className="flex flex-wrap gap-2">{ROBOTS.filter((r) => r.id !== robot).map((r) => <button key={r.id} onClick={() => tog(r.id)} className={`px-3 py-1 border text-[14px] ${squad.includes(r.id) ? 'bg-emerald-400/25 border-emerald-300 text-white' : 'bg-white/5 border-white/20 text-slate-300'}`}>{r.name}</button>)}</div>
          </Panel>
          <Panel title="Zorluk ve Dalga Ayarları" className="p-4">
            <Choice label="Zorluk" value={settings.difficulty} options={[{ v: 'kolay', t: 'Kolay' }, { v: 'normal', t: 'Normal' }, { v: 'zor', t: 'Zor' }]} onChange={(v) => { settings.difficulty = v; force((x) => x + 1); }} />
            <Slider label="Düşman hasarı" value={dmg} min={0.25} max={2.5} step={0.05} onChange={setDmg} fmt={(v) => '×' + v.toFixed(2)} />
            <Slider label="Düşman zırhı" value={hp} min={0.25} max={3} step={0.05} onChange={setHp} fmt={(v) => '×' + v.toFixed(2)} />
            <Slider label="Saldırganlık" value={agg} min={0.5} max={2.5} step={0.05} onChange={setAgg} fmt={(v) => '×' + v.toFixed(2)} />
            <div className="text-slate-400 text-[14px] mt-3">Oyun içinde <b className="text-cyan-300">Tab</b> ile pratik paneli açılır: düşman grupları, elit, patron, hava devriyesi, halka parkuru ve robot değişimi. Pratikte hikâye ilerlemen etkilenmez; yükseltmeler uygulanmaz.</div>
          </Panel>
        </div>
      </div>
    </Shell>
  );
}

export function PracticePanel() {
  useUI(); const g = activeGame; const [, force] = useState(0);
  const [sel, setSel] = useState(g?.p.def.id ?? 'kivilcim');
  const close = () => { setScreen('game'); g?.lock(); };
  const btn = (k: string, t: string, v: 'primary' | 'danger' | 'gold' | 'ghost' = 'primary') => <Btn small variant={v} onClick={() => g?.practiceSpawn(k)}>{t}</Btn>;
  const squadIds = g?.combat.allies.map((a) => a.def.id) ?? [];
  return (
    <div className="absolute inset-0 bg-[#02060d]/90 backdrop-blur-sm p-6 overflow-auto">
      <div className="max-w-[1300px] mx-auto">
        <div className="flex items-end justify-between mb-4"><div className="font-display text-4xl text-white tracking-[0.15em] uppercase">Pratik Paneli</div><Btn variant="gold" onClick={close}>Pratiğe Dön</Btn></div>
        <div className="grid gap-5 lg:grid-cols-[1fr_1fr_480px]">
          <Panel title="Düşman Çağır" className="p-4">
            <div className="flex flex-wrap gap-2">
              {btn('squad', 'Piyade Birliği (16)')}{btn('swarm', 'Kamikaze Sürüsü')}{btn('elite', 'Elit Lider + Muhafızlar')}{btn('boss', 'Patron: Kül Muhafızı', 'danger')}
              {btn('air', 'Hava Devriyesi (6+2)')}{btn('drones', 'Dron Sürüsü')}{btn('turrets', 'Nöbet Topları')}
            </div>
            <div className="font-display text-cyan-200 tracking-widest uppercase text-[14px] mt-5 mb-2">Pratik Hedefleri</div>
            <div className="flex flex-wrap gap-2">{btn('dummies', 'Yer Hedefleri', 'ghost')}{btn('airdummies', 'Havada Hedef Dronlar', 'ghost')}<Btn small variant="gold" onClick={() => { g?.practiceRings(); close(); }}>Halka Parkuru (zaman denemesi)</Btn></div>
            <div className="flex flex-wrap gap-2 mt-5"><Btn small variant="danger" onClick={() => g?.practiceClear()}>Alanı Temizle</Btn><Btn small variant="ghost" onClick={() => { if (g) { g.p.hp = g.p.maxHp; g.p.shield = g.p.maxShield; g.p.heat = 0; g.p.abilityCd = 0; g.p.airCd = 0; g.p.missiles = g.p.def.flight.missiles; g.p.fs.boost = 100; } }}>Zırhı ve Bekleme Sürelerini Yenile</Btn></div>
          </Panel>
          <Panel title="Pratik Ayarları" className="p-4">
            <Choice label="Zorluk" value={settings.difficulty} options={[{ v: 'kolay', t: 'Kolay' }, { v: 'normal', t: 'Normal' }, { v: 'zor', t: 'Zor' }]} onChange={(v) => { settings.difficulty = v; force((x) => x + 1); }} />
            {g && <><Slider label="Düşman hasarı" value={g.practice.dmgMul} min={0.25} max={2.5} step={0.05} onChange={(v) => { g.practice.dmgMul = v; force((x) => x + 1); }} fmt={(v) => '×' + v.toFixed(2)} />
              <Slider label="Düşman zırhı (yeni doğanlar)" value={g.practice.hpMul} min={0.25} max={3} step={0.05} onChange={(v) => { g.practice.hpMul = v; force((x) => x + 1); }} fmt={(v) => '×' + v.toFixed(2)} />
              <Slider label="Saldırganlık" value={g.practice.agg} min={0.5} max={2.5} step={0.05} onChange={(v) => { g.practice.agg = v; force((x) => x + 1); }} fmt={(v) => '×' + v.toFixed(2)} />
              <Toggle label="Ölümsüzlük" value={g.practice.god} onChange={(v) => { g.practice.god = v; force((x) => x + 1); }} /></>}
            <div className="font-display text-cyan-200 tracking-widest uppercase text-[14px] mt-4 mb-2">Takım</div>
            <div className="flex flex-wrap gap-2">{ROBOTS.filter((r) => r.id !== g?.p.def.id).map((r) => { const on = squadIds.includes(r.id); return <button key={r.id} onClick={() => { const ids = on ? squadIds.filter((x) => x !== r.id) : [...squadIds, r.id].slice(-2); g?.setSquad(ids); force((x) => x + 1); }} className={`px-2.5 py-1 border text-[13px] ${on ? 'bg-emerald-400/25 border-emerald-300 text-white' : 'bg-white/5 border-white/20 text-slate-300'}`}>{r.name}</button>; })}</div>
          </Panel>
          <Panel title="Robot Değiştir (15/15 açık)" className="p-3">
            <RobotGrid selected={sel} onSelect={setSel} cols={5} />
            <div className="mt-3"><Btn small variant="gold" onClick={() => { g?.swapRobot(sel); force((x) => x + 1); }}>{sel === g?.p.def.id ? 'Seçili robot' : 'Bu robota geç'}</Btn></div>
            <div className="mt-3 text-[13px] text-slate-300 max-h-52 overflow-auto"><RobotDetail id={sel} /></div>
          </Panel>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- kayıtlar
export function SavesScreen() {
  const u = useUI(); const g = activeGame; const inGame = !!u.launch && g?.mode === 'story'; const [, f] = useState(0);
  const names: Record<string, string> = { slot1: 'Yuva 1', slot2: 'Yuva 2', slot3: 'Yuva 3', otomatik: 'Otomatik Kayıt' };
  return (
    <Shell title="Kayıtlar" back={u.launch ? 'pause' : 'main'}>
      <div className="grid gap-3 max-w-3xl">
        {SAVE_SLOTS.map((s) => {
          const m = readSave(s);
          return (
            <Panel key={s} className="p-4 flex items-center gap-4">
              <div className="flex-1"><div className="font-display text-xl text-white">{names[s]}</div>
                {m ? <div className="text-slate-300 text-[14px]">{m.label} · {new Date(m.date).toLocaleString('tr-TR')}<br />Robotlar {m.data.unlocked.length}/15 · Hurda {m.data.scrap} · Bileşen {m.data.components.length}/9 · Sağ kalan {m.data.rescued}</div> : <div className="text-slate-500">Boş</div>}</div>
              {inGame && s !== 'otomatik' && <Btn small variant="gold" onClick={() => { const ok = writeSave(s, `${names[s]} — ${g?.missions.mission?.name ?? 'Serbest Keşif'}`); toast(ok ? 'Oyun kaydedildi' : 'Kaydetme başarısız', ok ? 'good' : 'warn'); f((x) => x + 1); }}>Kaydet</Btn>}
              <Btn small disabled={!m} onClick={() => { if (m) { setProgress(m.data); startGame({ mode: 'story', robot: m.data.robot, squad: m.data.squad, island: 'capa9', resume: true }); toast('Kayıt yüklendi', 'good'); } }}>Yükle</Btn>
              <Btn small variant="danger" disabled={!m} onClick={() => { deleteSave(s); f((x) => x + 1); }}>Sil</Btn>
            </Panel>
          );
        })}
      </div>
    </Shell>
  );
}

// ---------------------------------------------------------------- ayarlar
function KeyBinder() {
  const [listen, setListen] = useState<ActionId | null>(null); const [, f] = useState(0);
  useEffect(() => {
    if (!listen) return;
    const set = (code: string) => {
      if (code === 'Escape') { setListen(null); return; }
      const b = settings.bindings; (Object.keys(b) as ActionId[]).forEach((a) => { if (a !== listen) b[a] = b[a].filter((c) => c !== code); });
      b[listen] = [code, ...b[listen].filter((c) => c !== code).slice(0, 1)]; persistSettings(); setListen(null); f((x) => x + 1);
    };
    const kd = (e: KeyboardEvent) => { e.preventDefault(); e.stopPropagation(); set(e.code); };
    const md = (e: MouseEvent) => { e.preventDefault(); e.stopPropagation(); set('Mouse' + e.button); };
    window.addEventListener('keydown', kd, true); window.addEventListener('mousedown', md, true);
    return () => { window.removeEventListener('keydown', kd, true); window.removeEventListener('mousedown', md, true); };
  }, [listen]);
  return (
    <div>
      <div className="grid md:grid-cols-2 gap-x-8 gap-y-1">
        {(Object.keys(ACTION_LABELS) as ActionId[]).map((a) => (
          <div key={a} className="flex items-center justify-between border-b border-white/10 py-1.5">
            <span className="text-[16px] text-slate-200">{ACTION_LABELS[a]}</span>
            <div className="flex gap-2 items-center">
              {settings.bindings[a].slice(1).map((c) => <span key={c} className="text-slate-500 text-[13px]">{keyLabel(c)}</span>)}
              <button onClick={() => setListen(a)} className={`min-w-24 px-3 py-1 border font-display text-[15px] ${listen === a ? 'bg-amber-400/30 border-amber-300 text-amber-100 animate-pulse' : 'bg-white/5 border-white/25 text-cyan-100 hover:bg-white/15'}`}>
                {listen === a ? 'Bir tuşa bas…' : keyLabel(settings.bindings[a][0])}
              </button>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3 flex gap-3 items-center"><Btn small variant="ghost" onClick={() => { (Object.keys(DEFAULT_BINDINGS) as ActionId[]).forEach((a) => (settings.bindings[a] = [...DEFAULT_BINDINGS[a]])); persistSettings(); f((x) => x + 1); }}>Tuşları Varsayılana Döndür</Btn><span className="text-slate-500 text-[13px]">Esc: iptal · Fare düğmeleri de atanabilir · Kumanda desteklenir.</span></div>
    </div>
  );
}

export function SettingsScreen() {
  const u = useUI(); const [tab, setTab] = useState<'genel' | 'kamera' | 'kontrol' | 'grafik'>('genel'); const [, f] = useState(0);
  const set = <K extends keyof typeof settings>(k: K, v: (typeof settings)[K]) => { settings[k] = v; persistSettings(); audio.applyVolumes(); f((x) => x + 1); emit(); };
  const tabs: [typeof tab, string][] = [['genel', 'Genel ve Erişilebilirlik'], ['kamera', 'Kamera ve Uçuş'], ['kontrol', 'Kontroller'], ['grafik', 'Grafik ve Ses']];
  return (
    <Shell title="Ayarlar" back={u.settingsBack === 'pause' ? 'pause' : 'main'} right={<Btn small variant="danger" onClick={() => { resetSettings(); f((x) => x + 1); }}>Varsayılana Dön</Btn>}>
      <div className="flex gap-2 mb-4 flex-wrap">{tabs.map(([k, t]) => <Btn key={k} small variant={tab === k ? 'primary' : 'ghost'} onClick={() => setTab(k)}>{t}</Btn>)}</div>
      <Panel className="p-6 max-w-4xl">
        {tab === 'genel' && <>
          <Choice label="Zorluk" value={settings.difficulty} options={[{ v: 'kolay', t: 'Kolay' }, { v: 'normal', t: 'Normal' }, { v: 'zor', t: 'Zor' }]} onChange={(v) => set('difficulty', v)} />
          <Toggle label="Nişan yardımı" value={settings.aimAssist} onChange={(v) => set('aimAssist', v)} hint="Uçuşta öncü ve hafif kilit, robotta hafif yapışma" />
          <Slider label="Altyazı boyutu" value={settings.subtitleSize} min={0.8} max={1.8} step={0.1} onChange={(v) => set('subtitleSize', v)} fmt={(v) => '×' + v.toFixed(1)} />
          <Toggle label="Altyazı arka planı" value={settings.subtitleBg} onChange={(v) => set('subtitleBg', v)} />
          <Choice label="Renk körlüğü" value={settings.colorBlind} options={[{ v: 'yok', t: 'Kapalı' }, { v: 'protanopi', t: 'Protanopi' }, { v: 'deuteranopi', t: 'Döteranopi' }, { v: 'tritanopi', t: 'Tritanopi' }]} onChange={(v) => set('colorBlind', v)} />
          <Toggle label="Takviye için basılı tutmak yerine aç/kapat" value={settings.toggleBoost} onChange={(v) => set('toggleBoost', v)} />
          <Toggle label="Nişan için aç/kapat" value={settings.toggleAim} onChange={(v) => set('toggleAim', v)} />
          <Toggle label="Kumanda titreşimi" value={settings.vibration} onChange={(v) => set('vibration', v)} />
          <Slider label="Kamera sarsıntısı" value={settings.camShake} min={0} max={1.5} onChange={(v) => set('camShake', v)} fmt={(v) => Math.round(v * 100) + '%'} />
          <Toggle label="Hareket bulanıklığı (hız çizgileri)" value={settings.motionBlur} onChange={(v) => set('motionBlur', v)} />
        </>}
        {tab === 'kamera' && <>
          <Slider label="Görüş açısı (FOV)" value={settings.fov} min={60} max={110} step={1} onChange={(v) => set('fov', v)} fmt={(v) => Math.round(v) + '°'} />
          <Slider label="Fare / yön hassasiyeti" value={settings.mouseSens} min={0.2} max={3} onChange={(v) => set('mouseSens', v)} fmt={(v) => v.toFixed(2)} />
          <Slider label="Nişan hassasiyeti" value={settings.aimSens} min={0.2} max={1.5} onChange={(v) => set('aimSens', v)} fmt={(v) => v.toFixed(2)} />
          <Toggle label="Y eksenini ters çevir" value={settings.invertY} onChange={(v) => set('invertY', v)} />
          <Slider label="Uçuş stabilizasyonu" value={settings.stabilization} min={0} max={1} onChange={(v) => set('stabilization', v)} fmt={(v) => Math.round(v * 100) + '%'} />
          <Toggle label="Gelişmiş uçuş modeli" value={settings.advancedHandling} onChange={(v) => set('advancedHandling', v)} hint="Daha fazla atalet, otomatik seviyeleme yok; uzayda Newton hareketi" />
        </>}
        {tab === 'kontrol' && <KeyBinder />}
        {tab === 'grafik' && <>
          <Choice label="Grafik kalitesi" value={settings.quality} options={[{ v: 'dusuk', t: 'Düşük' }, { v: 'orta', t: 'Orta' }, { v: 'yuksek', t: 'Yüksek' }]} onChange={(v) => set('quality', v)} />
          <Toggle label="Parlama (bloom)" value={settings.bloom} onChange={(v) => set('bloom', v)} />
          <Slider label="Çözünürlük ölçeği" value={settings.resScale} min={0.5} max={1.25} step={0.05} onChange={(v) => set('resScale', v)} fmt={(v) => Math.round(v * 100) + '%'} />
          <Slider label="Ana ses" value={settings.master} min={0} max={1} onChange={(v) => set('master', v)} fmt={(v) => Math.round(v * 100) + '%'} />
          <Slider label="Müzik" value={settings.music} min={0} max={1} onChange={(v) => set('music', v)} fmt={(v) => Math.round(v * 100) + '%'} />
          <Slider label="Efektler" value={settings.sfx} min={0} max={1} onChange={(v) => set('sfx', v)} fmt={(v) => Math.round(v * 100) + '%'} />
          <div className="text-slate-400 text-[14px] mt-2">Işın izleme bu sürümde yoktur (isteğe bağlı olarak planlandı). Düşük kalite: MSAA ve parlama kapanır, çözünürlük düşer.</div>
        </>}
      </Panel>
    </Shell>
  );
}

// ---------------------------------------------------------------- duraklat / ölüm / sonuç / test
export function PauseMenu() {
  const g = activeGame; const [res, setRes] = useState<TestResult[] | null>(null);
  return (
    <div className="absolute inset-0 bg-black/65 backdrop-blur-sm flex items-center justify-center overflow-auto p-4">
      <Panel title="Duraklatıldı" className="p-6 w-[520px]">
        <div className="flex flex-col gap-3">
          <Btn variant="gold" onClick={() => { setScreen('game'); g?.lock(); }}>Devam Et</Btn>
          {g?.mode === 'story' && <Btn onClick={() => setScreen('saves')}>Kaydet / Yükle</Btn>}
          {g?.mode === 'story' && <Btn variant="ghost" onClick={() => setScreen('map')}>Harita ve Görevler</Btn>}
          {g?.mode === 'practice' && <Btn variant="ghost" onClick={() => setScreen('panel')}>Pratik Paneli</Btn>}
          <Btn variant="ghost" onClick={() => { patchUI({ settingsBack: 'pause' }); setScreen('settings'); }}>Ayarlar</Btn>
          <Btn variant="ghost" onClick={() => { if (g) setRes(runLiveTests(g)); }}>Canlı Sistem Testi (E / C / Shift)</Btn>
          {res && <div className="text-[14px] space-y-1">{res.map((r) => <div key={r.name} className={r.ok ? 'text-emerald-300' : 'text-red-300'}>{r.ok ? '✓' : '✗'} {r.name} — {r.detail}</div>)}</div>}
          <Btn variant="danger" onClick={() => leaveGame()}>Ana Menü</Btn>
        </div>
        <div className="text-slate-500 text-[13px] mt-4 text-center">Esc: duraklat · İlerleme kontrol noktalarında otomatik kaydedilir.</div>
      </Panel>
    </div>
  );
}

export function DeadScreen() {
  const g = activeGame;
  return (
    <div className="absolute inset-0 bg-red-950/60 backdrop-blur-sm flex items-center justify-center">
      <Panel className="p-8 w-[560px] text-center">
        <div className="font-display text-5xl text-red-300 tracking-[0.2em] mb-2">GÖREV BAŞARISIZ</div>
        <div className="text-slate-300 text-lg mb-6">Zırh çöktü. Ufuk-1 geri çekiliyor… Selvi: "Yeniden dene, Ufuk-1. Kontrol noktasından devam ediyoruz."</div>
        <div className="flex flex-col gap-3"><Btn variant="gold" onClick={() => g?.respawnStory()}>Kontrol Noktasından Devam Et</Btn><Btn variant="danger" onClick={() => leaveGame()}>Ana Menü</Btn></div>
      </Panel>
    </div>
  );
}

export function ResultScreen() {
  const u = useUI(); const g = activeGame;
  if (!u.result) return null;
  return (
    <div className="absolute inset-0 bg-[#02060d]/88 backdrop-blur-sm flex items-center justify-center p-4">
      <Panel className="p-8 w-[640px]">
        <div className="font-display text-4xl text-amber-300 tracking-[0.15em] mb-4 text-center">{u.result.title}</div>
        <ul className="text-slate-200 text-[17px] space-y-2 mb-6">{u.result.lines.map((l, i) => <li key={i}>• {l}</li>)}</ul>
        <div className="flex gap-3 justify-center"><Btn variant="gold" onClick={() => { patchUI({ result: null }); setScreen('game'); g?.lock(); }}>Keşfe Devam Et</Btn><Btn variant="ghost" onClick={() => leaveGame()}>Ana Menü</Btn></div>
      </Panel>
    </div>
  );
}

export function TestsScreen() {
  const [res, setRes] = useState<TestResult[]>(() => runPureTests());
  const pass = res.filter((r) => r.ok).length;
  return (
    <Shell title="Sistem Testleri" back="main" right={<Btn small variant="gold" onClick={() => setRes(runPureTests())}>Yeniden Çalıştır</Btn>}>
      <Panel className="p-5 max-w-4xl">
        <div className="font-display text-xl mb-3 text-white">{pass}/{res.length} test geçti</div>
        <div className="space-y-1.5 text-[15px]">{res.map((r) => <div key={r.name} className="flex gap-3"><span className={r.ok ? 'text-emerald-300' : 'text-red-300'}>{r.ok ? '✓' : '✗'}</span><span className="text-slate-200 flex-1">{r.name}</span><span className="text-slate-400">{r.detail}</span></div>)}</div>
        <div className="text-slate-400 text-[14px] mt-4">Dönüşüm (E), kamera (C) ve takviye (Shift) için canlı testler oyun içinde: Duraklat → "Canlı Sistem Testi". Bu testler gerçek girdi yolunu çalıştırır.</div>
      </Panel>
    </Shell>
  );
}
