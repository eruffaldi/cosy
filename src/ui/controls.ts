import {
  ACTIONS, ACTION_NAMES, bind, cloneKeys, defaults, findConflict, MAX_KEYS, PAD_DEFAULT, PRESETS,
  type Action, type KeyMap, type PresetId,
} from '../input/bindings.ts';
import type { InputManager } from '../input/input.ts';
import type { TouchPad } from './touch.ts';

const SHORT: Readonly<Record<string, string>> = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Space: 'Spazio', Period: '.', Slash: '/', Comma: ',' };
let layout: { get(c: string): string | undefined } | null = null;
export async function loadLayout(): Promise<void> {
  try { layout = await (navigator as unknown as { keyboard?: { getLayoutMap(): Promise<typeof layout> } }).keyboard?.getLayoutMap() ?? null; } catch { layout = null; }
}
export const keyLabel = (c: string): string => (c.startsWith('Arrow') ? SHORT[c]! : layout?.get(c)?.toUpperCase() ?? SHORT[c] ?? c.replace(/^(Key|Digit)/, ''));

const el = <K extends keyof HTMLElementTagNameMap>(t: K, cls = '', text = ''): HTMLElementTagNameMap[K] => { const e = document.createElement(t); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const button = (text: string, fn: () => void, cls = ''): HTMLButtonElement => { const b = el('button', cls, text); b.type = 'button'; b.onclick = fn; return b; };

/** Schermata comandi: preset, rimappatura, gamepad, touch, prova dal vivo. */
export class ControlsView {
  private duo = false;
  private msg = '';
  private confirm: { text: string; yes: () => void; label: string } | null = null;
  private wait: { player: number; action: Action; slot: number; pad: boolean } | null = null;
  private padSeen = new Set<number>();
  private lamps: HTMLElement[][] = [];
  private raf = 0;
  onEditTouch: () => void = () => undefined;
  constructor(private readonly root: HTMLElement, private readonly input: InputManager, private readonly touch: TouchPad, private readonly save: () => void, private readonly setVolume: (v: number) => void) {}

  open(duo: boolean): void { this.duo = duo; this.msg = ''; this.confirm = null; this.input.clear(); this.render(); this.tick(); }
  close(): void { cancelAnimationFrame(this.raf); this.input.capture = null; this.wait = null; this.input.clear(); }
  private maps(): KeyMap[] { return this.duo ? this.input.settings.duo : [this.input.settings.solo]; }

  private listen(player: number, action: Action, slot: number, pad: boolean): void {
    this.wait = { player, action, slot, pad }; this.confirm = null; this.msg = pad ? 'Premi un pulsante del gamepad, Esc annulla' : 'Premi un tasto, Esc annulla';
    this.padSeen = new Set(this.pressedPad(player));
    this.input.capture = (code) => {
      if (code === 'Escape') { this.end(''); return; }
      if (pad) return;
      const c = findConflict(this.maps(), player, action, code);
      const apply = (): void => { bind(this.maps(), player, action, slot, code); this.save(); this.end(''); };
      if (!c) { apply(); return; }
      this.input.capture = null; this.wait = null;
      this.confirm = { text: `${keyLabel(code)} è già ${ACTION_NAMES[c.action]}${this.duo ? ` del giocatore ${c.player + 1}` : ''}.`, yes: apply, label: 'Scambia' };
      this.render();
    };
    this.render();
  }
  private end(msg: string): void { this.input.capture = null; this.wait = null; this.confirm = null; this.msg = msg; this.input.clear(); this.render(); }
  private pressedPad(player: number): number[] { return (this.input.pads()[player]?.buttons ?? []).flatMap((b, i) => (b.pressed ? [i] : [])); }

  private tick = (): void => {
    this.raf = requestAnimationFrame(this.tick);
    if (this.wait?.pad) {
      const { player, action } = this.wait, now = this.pressedPad(player), fresh = now.find((b) => !this.padSeen.has(b));
      this.padSeen = new Set(now);
      if (fresh !== undefined) {
        const m = this.input.settings.pads[player as 0 | 1], other = ACTIONS.find((a) => a !== action && m[a] === fresh);
        const apply = (): void => { if (other) m[other] = m[action]; m[action] = fresh; this.save(); this.end(''); };
        if (!other) apply(); else { this.wait = null; this.input.capture = null; this.confirm = { text: `Pulsante ${fresh} è già ${ACTION_NAMES[other]}.`, yes: apply, label: 'Scambia' }; this.render(); }
      }
    }
    this.input.players = this.duo ? 2 : 1;
    this.input.read().forEach((r, p) => ACTIONS.forEach((a, i) => this.lamps[p]?.[i]?.classList.toggle('on', r[a])));
    this.input.consumed();
  };

  private render(): void {
    const s = this.input.settings, r = this.root; r.replaceChildren();
    const tabs = el('div', 'seg');
    for (const [d, n] of [[false, 'Un giocatore'], [true, 'Due giocatori']] as const) { const b = button(n, () => { this.close(); this.open(d); this.raf || this.tick(); }); b.setAttribute('aria-pressed', String(d === this.duo)); tabs.append(b); }
    r.append(tabs);

    const pre = el('div', 'row');
    for (const id of Object.keys(PRESETS) as PresetId[]) {
      if ((id === 'due') !== this.duo) continue;
      pre.append(button(PRESETS[id].name, () => {
        this.confirm = { text: 'Sostituisce i tasti attuali.', label: 'Usa', yes: () => { if (this.duo) s.duo = [cloneKeys(PRESETS[id].keys[0]), cloneKeys(PRESETS[id].keys[1])]; else s.solo = cloneKeys(PRESETS[id].keys[0]); this.save(); this.end(''); } };
        this.render();
      }, 'small'));
    }
    r.append(pre);

    const note = el('div', 'note'); note.setAttribute('role', 'status');
    if (this.confirm) { note.append(el('span', '', this.confirm.text), button(this.confirm.label, this.confirm.yes, 'small'), button('Annulla', () => this.end(''), 'small')); }
    else note.textContent = this.msg;
    r.append(note);

    this.lamps = [];
    this.maps().forEach((map, p) => {
      if (this.duo) r.append(el('h3', '', `Giocatore ${p + 1}`));
      const lamps: HTMLElement[] = []; this.lamps.push(lamps);
      const pad = this.input.pads()[p];
      for (const a of ACTIONS) {
        const row = el('div', 'bind'), lamp = el('span', 'lamp', ACTION_NAMES[a]); lamps.push(lamp); row.append(lamp);
        const keys = el('span', 'keys'), on = (slot: number, isPad: boolean): boolean => !!this.wait && this.wait.player === p && this.wait.action === a && this.wait.slot === slot && this.wait.pad === isPad;
        map[a].forEach((k, i) => { const b = button(on(i, false) ? '…' : keyLabel(k), () => this.listen(p, a, i, false), 'key'); b.setAttribute('aria-label', `${ACTION_NAMES[a]}: cambia ${keyLabel(k)}`); keys.append(b); });
        if (map[a].length < MAX_KEYS) { const b = button(on(map[a].length, false) ? '…' : '+', () => this.listen(p, a, map[a].length, false), 'key add'); b.setAttribute('aria-label', `${ACTION_NAMES[a]}: aggiungi un tasto`); keys.append(b); }
        if (pad) keys.append(button(on(0, true) ? '…' : `pad ${s.pads[p as 0 | 1][a]}`, () => this.listen(p, a, 0, true), 'key pad'));
        row.append(keys); r.append(row);
      }
      if (pad) r.append(el('p', 'dim', pad.id));
      r.append(button(this.duo ? `Ripristina giocatore ${p + 1}` : 'Ripristina tasti', () => {
        const d = defaults(); if (this.duo) s.duo[p as 0 | 1] = d.duo[p as 0 | 1]; else s.solo = d.solo; s.pads[p as 0 | 1] = { ...PAD_DEFAULT }; this.save(); this.end('');
      }, 'small'));
    });

    r.append(el('h3', '', 'Pulsanti a schermo'));
    const mir = el('label', 'line', 'Specchiati'), cb = el('input'); cb.type = 'checkbox'; cb.checked = s.touch.mirror; cb.onchange = () => { s.touch.mirror = cb.checked; s.touch.offset = {}; this.touch.apply(); this.save(); }; mir.append(cb);
    const slider = (name: string, min: number, max: number, val: number, fn: (v: number) => void): HTMLElement => { const l = el('label', 'line', name), i = el('input'); i.type = 'range'; i.min = String(min); i.max = String(max); i.step = '0.05'; i.value = String(val); i.oninput = () => { fn(Number(i.value)); this.save(); }; l.append(i); return l; };
    r.append(mir, slider('Dimensione', 0.7, 1.5, s.touch.size, (v) => { s.touch.size = v; this.touch.apply(); }));
    const tr = el('div', 'row'); tr.append(button('Sposta', () => this.onEditTouch(), 'small'), button('Ripristina posizioni', () => { s.touch.offset = {}; s.touch.size = 1; s.touch.mirror = false; this.touch.apply(); this.save(); this.render(); }, 'small')); r.append(tr);
    r.append(el('h3', '', 'Audio'), slider('Volume', 0, 1, s.volume, (v) => { s.volume = v; this.setVolume(v); }));
    r.append(button('Ripristina tutto', () => { this.confirm = { text: 'Riporta tutti i comandi ai predefiniti.', label: 'Ripristina', yes: () => { Object.assign(s, defaults()); this.touch.apply(); this.setVolume(s.volume); this.save(); this.end(''); } }; this.render(); this.root.scrollTo?.(0, 0); }, 'small'));
  }
}
