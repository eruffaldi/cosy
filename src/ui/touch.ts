import { ACTIONS, ACTION_NAMES, type Action } from '../input/bindings.ts';
import type { InputManager } from '../input/input.ts';

const ICON: Readonly<Record<Action, string>> = {
  left: '<path d="M15 5 7 12l8 7z"/>', right: '<path d="m9 5 8 7-8 7z"/>', jump: '<path d="M5 15 12 6l7 9z"/><path d="M6 18h12v2H6z"/>',
  note: '<ellipse cx="9" cy="18" rx="4.5" ry="3.3" transform="rotate(-20 9 18)"/><path d="M12 4h2v13h-2z"/><path d="M13 4c1 3 5 4 5 8-1-2-3-3-5-3z"/>',
  rest: '<path d="M4 14h16v2H4z"/><path d="M8 8h8v6H8z"/>',
};

/** Pulsanti a schermo. I puntatori si seguono sul contenitore: il dito può scorrere da un tasto all'altro. */
export class TouchPad {
  private readonly btn = {} as Record<Action, HTMLButtonElement>;
  private drag: { id: number; a: Action; x: number; y: number } | null = null;
  editing = false;
  constructor(private readonly root: HTMLElement, private readonly input: InputManager, private readonly save: () => void) {
    for (const a of ACTIONS) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = `tb tb-${a}`; b.tabIndex = -1; b.setAttribute('aria-label', ACTION_NAMES[a]);
      b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[a]}</svg>`; this.btn[a] = b; root.append(b);
    }
    const o = { passive: false } as const;
    root.addEventListener('pointerdown', (e) => { e.preventDefault(); root.setPointerCapture(e.pointerId); this.move(e, true); }, o);
    root.addEventListener('pointermove', (e) => this.move(e, false), o);
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) root.addEventListener(t, (e) => { if (this.drag?.id === e.pointerId) { this.drag = null; this.save(); } this.input.pressTouch(e.pointerId, null); this.light(); });
    root.addEventListener('contextmenu', (e) => e.preventDefault());
    this.apply();
  }
  private hit(x: number, y: number): Action | null {
    let best: Action | null = null, bd = Infinity;
    for (const a of ACTIONS) {
      const r = this.btn[a].getBoundingClientRect(), d = Math.hypot(x - (r.left + r.right) / 2, y - (r.top + r.bottom) / 2) / r.width;
      if (d < 0.72 && d < bd) { bd = d; best = a; }
    }
    return best;
  }
  private move(e: PointerEvent, down: boolean): void {
    if (this.editing) {
      if (down) { const a = this.hit(e.clientX, e.clientY); if (a) this.drag = { id: e.pointerId, a, x: e.clientX, y: e.clientY }; }
      else if (this.drag?.id === e.pointerId) {
        const t = this.input.settings.touch, o = t.offset[this.drag.a] ?? { x: 0, y: 0 };
        t.offset[this.drag.a] = { x: o.x + e.clientX - this.drag.x, y: o.y + e.clientY - this.drag.y };
        this.drag.x = e.clientX; this.drag.y = e.clientY; this.apply();
      }
      return;
    }
    if (!down && !this.input.touch.has(e.pointerId) && e.buttons === 0) return;
    this.input.pressTouch(e.pointerId, this.hit(e.clientX, e.clientY)); this.light();
  }
  private light(): void { const on = new Set(this.input.touch.values()); for (const a of ACTIONS) this.btn[a].classList.toggle('on', on.has(a)); }
  apply(): void {
    const t = this.input.settings.touch;
    this.root.classList.toggle('mirror', t.mirror); this.root.style.setProperty('--k', String(t.size));
    for (const a of ACTIONS) { const o = t.offset[a]; this.btn[a].style.transform = o ? `translate(${o.x}px,${o.y}px)` : ''; }
  }
}
