import { useEffect } from 'react';
import { audio } from './game/audio';
import { useUI } from './game/store';
import { GameView } from './ui/GameView';
import { Hangar } from './ui/hangar';
import { MapScreen } from './ui/mapscreen';
import {
  About, Campaign, DeadScreen, MainMenu, PauseMenu, PracticeMenu, PracticePanel, ResultScreen, SavesScreen, SettingsScreen, TestsScreen,
} from './ui/screens';

export default function App() {
  const u = useUI();
  useEffect(() => {
    // Türkçe karakter desteği olan yazı tiplerini önceden yükle
    ['500 16px Rajdhani', '600 16px Rajdhani', '700 16px Rajdhani', '800 16px "Exo 2"'].forEach((f) => { void document.fonts?.load(f, 'çğıİöşüÇĞÖŞÜ'); });
    const first = () => { audio.init(); };
    window.addEventListener('pointerdown', first, { once: true });
    window.addEventListener('keydown', first, { once: true });
    return () => { window.removeEventListener('pointerdown', first); window.removeEventListener('keydown', first); };
  }, []);
  useEffect(() => { audio.setMusic(u.launch ? 'explore' : 'menu'); }, [u.launch]);
  return (
    <div className="fixed inset-0 bg-black overflow-hidden font-body text-slate-100 select-none">
      {u.launch && <GameView key={u.gameKey} />}
      {u.screen === 'main' && <MainMenu />}
      {u.screen === 'campaign' && <Campaign />}
      {u.screen === 'practice' && <PracticeMenu />}
      {u.screen === 'settings' && <SettingsScreen />}
      {u.screen === 'saves' && <SavesScreen />}
      {u.screen === 'tests' && <TestsScreen />}
      {u.screen === 'about' && <About />}
      {u.screen === 'hangar' && <Hangar />}
      {u.screen === 'map' && <MapScreen />}
      {u.screen === 'panel' && <PracticePanel />}
      {u.screen === 'pause' && !u.choice && <PauseMenu />}
      {u.screen === 'dead' && <DeadScreen />}
      {u.screen === 'result' && <ResultScreen />}
    </div>
  );
}
