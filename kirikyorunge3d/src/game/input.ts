import { ActionId, settings } from './store';

// Klavye + fare + oyun kumandası girdi katmanı. Tüm tuşlar yeniden atanabilir.
const PAD_BUTTONS: Partial<Record<ActionId, number[]>> = {
  transform: [3], camera: [1], interact: [2], reload: [2], ability: [4], boost: [5], up: [0], down: [10], squad: [14], map: [8],
};

export class Input {
  down = new Set<string>();
  edge = new Set<string>();
  mdx = 0; mdy = 0;
  padDown = new Set<ActionId>();
  padEdge = new Set<ActionId>();
  padPrev = new Set<ActionId>();
  ax = 0; ay = 0; lx = 0; ly = 0;     // sol çubuk (ax: yatay, ay: dikey), sağ çubuk (lx, ly)
  usingPad = false;
  enabled = true;
  private el: HTMLElement;
  private cleanup: (() => void)[] = [];

  constructor(el: HTMLElement) {
    this.el = el;
    const kd = (e: KeyboardEvent) => {
      if (!this.enabled) return;
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (!this.down.has(e.code)) this.edge.add(e.code);
      this.down.add(e.code);
      this.usingPad = false;
    };
    const ku = (e: KeyboardEvent) => { this.down.delete(e.code); };
    const md = (e: MouseEvent) => {
      if (!this.enabled || document.pointerLockElement !== this.el) return;
      const c = 'Mouse' + e.button;
      if (!this.down.has(c)) this.edge.add(c);
      this.down.add(c);
      e.preventDefault();
    };
    const mu = (e: MouseEvent) => { this.down.delete('Mouse' + e.button); };
    const mm = (e: MouseEvent) => {
      if (document.pointerLockElement !== this.el) return;
      this.mdx += e.movementX; this.mdy += e.movementY;
      this.usingPad = false;
    };
    const cm = (e: Event) => e.preventDefault();
    const blur = () => { this.down.clear(); };
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);
    window.addEventListener('mousedown', md); window.addEventListener('mouseup', mu); window.addEventListener('mousemove', mm);
    el.addEventListener('contextmenu', cm); window.addEventListener('blur', blur);
    this.cleanup.push(() => {
      window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku);
      window.removeEventListener('mousedown', md); window.removeEventListener('mouseup', mu); window.removeEventListener('mousemove', mm);
      el.removeEventListener('contextmenu', cm); window.removeEventListener('blur', blur);
    });
  }

  dispose() { this.cleanup.forEach((f) => f()); }

  /** Her karenin başında çağrılır: kumandayı okur */
  poll() {
    this.padDown.clear(); this.padEdge.clear();
    this.ax = 0; this.ay = 0; this.lx = 0; this.ly = 0;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const p = pads && Array.from(pads).find((g) => g && g.connected);
    if (!p) return;
    const dz = (v: number) => (Math.abs(v) < 0.14 ? 0 : v);
    this.ax = dz(p.axes[0] || 0); this.ay = -dz(p.axes[1] || 0);
    this.lx = dz(p.axes[2] || 0); this.ly = dz(p.axes[3] || 0);
    const b = (i: number) => !!p.buttons[i]?.pressed;
    (Object.keys(PAD_BUTTONS) as ActionId[]).forEach((a) => { if ((PAD_BUTTONS[a] || []).some(b)) this.padDown.add(a); });
    if ((p.buttons[7]?.value || 0) > 0.4) this.padDown.add('fire');
    if ((p.buttons[6]?.value || 0) > 0.4) this.padDown.add('aim');
    this.padDown.forEach((a) => { if (!this.padPrev.has(a)) this.padEdge.add(a); });
    this.padPrev = new Set(this.padDown);
    if (this.padDown.size || Math.abs(this.ax) + Math.abs(this.ay) + Math.abs(this.lx) + Math.abs(this.ly) > 0.2) this.usingPad = true;
    if (settings.vibration && this.padEdge.has('fire') === false) { /* titreşim olay bazlı tetiklenir */ }
  }

  rumble(strong: number, dur = 120) {
    if (!settings.vibration || !this.usingPad) return;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const p = pads && Array.from(pads).find((g) => g && g.connected) as (Gamepad & { vibrationActuator?: { playEffect: (t: string, o: object) => void } }) | undefined;
    try { p?.vibrationActuator?.playEffect('dual-rumble', { duration: dur, strongMagnitude: strong, weakMagnitude: strong * 0.6 }); } catch { /* yoksay */ }
  }

  isDown(a: ActionId): boolean {
    return settings.bindings[a].some((c) => this.down.has(c)) || this.padDown.has(a);
  }
  pressed(a: ActionId): boolean {
    return settings.bindings[a].some((c) => this.edge.has(c)) || this.padEdge.has(a);
  }
  /** -1..1 eksen: negatif ve pozitif eylem çifti */
  axis(neg: ActionId, pos: ActionId): number {
    return (this.isDown(pos) ? 1 : 0) - (this.isDown(neg) ? 1 : 0);
  }
  takeMouse() { const r = { x: this.mdx, y: this.mdy }; this.mdx = 0; this.mdy = 0; return r; }
  endFrame() { this.edge.clear(); }
  key(code: string) { return this.down.has(code); }
  keyPressed(code: string) { return this.edge.has(code); }
}

export function keyLabel(code: string): string {
  const map: Record<string, string> = {
    Space: 'Boşluk', ControlLeft: 'Ctrl', ShiftLeft: 'Shift', Tab: 'Tab', Mouse0: 'Sol Tık', Mouse2: 'Sağ Tık', Mouse1: 'Orta Tık',
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc', AltLeft: 'Alt', Enter: 'Enter',
  };
  if (map[code]) return map[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code;
}
export const bindLabel = (a: ActionId) => keyLabel(settings.bindings[a][0] || '?');
