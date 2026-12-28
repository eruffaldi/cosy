import { ACTIONS, FORBIDDEN, MENU_KEYS, PAD_MENU, readKeys, type Action, type Settings } from './bindings.ts';
import type { Input } from '../game/types.ts';

/** Tastiera, gamepad e touch ridotti alle azioni logiche. Il gioco non vede mai i tasti. */
export class InputManager {
  readonly held = new Set<string>();
  /** premuti dopo l'ultimo tick: un tocco più breve di un fotogramma non si perde */
  private readonly latch = new Set<string>();
  readonly touch = new Map<number, Action>();
  private readonly touchLatch = new Set<Action>();
  players: 1 | 2 = 1;
  playing = false;
  capture: ((code: string) => void) | null = null;
  onMenu: () => void = () => undefined;
  private menuPad = false;

  constructor(readonly settings: Settings) {
    addEventListener('keydown', (e) => {
      if (this.capture) {
        e.preventDefault();
        if (!e.repeat && !FORBIDDEN.test(e.code)) this.capture(e.code);
        return;
      }
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (MENU_KEYS.includes(e.code)) { if (!e.repeat) this.onMenu(); e.preventDefault(); return; }
      if (this.isBound(e.code)) {
        if (this.playing) e.preventDefault();
        if (!e.repeat) { this.held.add(e.code); this.latch.add(e.code); }
      }
    });
    addEventListener('keyup', (e) => this.held.delete(e.code));
  }
  private maps() { return this.players === 2 ? this.settings.duo : [this.settings.solo]; }
  private isBound(code: string): boolean { return [this.settings.solo, ...this.settings.duo].some((m) => ACTIONS.some((a) => m[a].includes(code))); }
  clear(): void { this.held.clear(); this.latch.clear(); this.touch.clear(); this.touchLatch.clear(); }
  pressTouch(id: number, a: Action | null): void {
    if (a === null) { this.touch.delete(id); return; }
    if (this.touch.get(id) !== a) { this.touch.set(id, a); this.touchLatch.add(a); }
  }

  pads(): Gamepad[] {
    try { return [...navigator.getGamepads()].filter((p): p is Gamepad => !!p && p.connected); } catch { return []; }
  }
  pollMenu(): void {
    const on = this.pads().some((p) => p.buttons[PAD_MENU]?.pressed);
    if (on && !this.menuPad) this.onMenu();
    this.menuPad = on;
  }

  read(): Input[] {
    const pads = this.pads(), keys = new Set([...this.held, ...[...this.latch].filter((c) => !this.held.has(c))]);
    const out = this.maps().map((map, i) => {
      const r = readKeys(map, keys);
      if (i === 0) {
        for (const a of [...this.touch.values(), ...this.touchLatch]) if (a !== 'left' && a !== 'right') r[a] = true;
        for (const a of this.touch.values()) if (a === 'left' || a === 'right') { r.left = a === 'left'; r.right = a === 'right'; }
      }
      const pad = pads[i], pm = this.settings.pads[i as 0 | 1];
      if (pad) {
        for (const a of ACTIONS) if (pad.buttons[pm[a]]?.pressed) r[a] = true;
        const ax = pad.axes[0] ?? 0; if (ax < -0.3) { r.left = true; r.right = false; } else if (ax > 0.3) { r.right = true; r.left = false; }
      }
      return r;
    });
    return out;
  }
  /** chiamato dopo il tick che ha consumato i comandi */
  consumed(): void { this.latch.clear(); this.touchLatch.clear(); }
}
