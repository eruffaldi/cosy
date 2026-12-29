import { HZ, QUARTER } from '../game/const.ts';
import type { Sim } from '../game/sim.ts';
import { type CompanionKind, type GameEvent, type NoteKind, type Piece } from '../game/types.ts';
import type { Renderer } from '../render/renderer.ts';

const NAMES: Readonly<Record<Piece, string>> = { timpano: 'Timpano, doppio salto', martelletto: 'Martelletto, rimbalzo', mantice: 'Mantice, planata' };
const BAND: Readonly<Record<CompanionKind, string>> = { tamburino: 'Tamburino, semicroma', violino: 'Violino, minima', trombone: 'Trombone, semibreve', flauto: 'Flauto, semiminima' };
const AIDS = { safe: 'Senza danni', rests: 'Pause infinite', energy: 'Note infinite' } as const;
const keysOf = <K extends string>(o: Readonly<Record<K, unknown>>): K[] => Object.keys(o) as K[];
const cap = (s: string): string => s[0]!.toUpperCase() + s.slice(1);

/** Barra delle postazioni, lettura delle note e opzioni di prova. Le scelte valgono per la sessione. */
export class GymView {
  speed = 1;
  private sim: Sim | null = null;
  private readonly select = document.createElement('select');
  private readonly read = document.createElement('div');
  private timing = ''; private shown = -1;
  private readonly pieces: Record<Piece, boolean> = { timpano: true, martelletto: true, mantice: true };
  private readonly band: Record<CompanionKind, boolean> = { tamburino: true, violino: true, trombone: true, flauto: true };
  private readonly aids = { safe: true, rests: true, energy: false };

  constructor(private readonly bar: HTMLElement, private readonly opts: HTMLElement, private readonly renderer: Renderer) {
    const btn = (label: string, text: string, fn: () => void): HTMLButtonElement => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.setAttribute('aria-label', label); b.onclick = () => { fn(); b.blur(); }; return b; };
    this.select.setAttribute('aria-label', 'Postazione');
    this.select.onchange = () => { this.go(this.select.selectedIndex); this.select.blur(); };
    this.read.className = 'read'; this.read.setAttribute('role', 'status');
    const row = document.createElement('div'); row.className = 'gymrow';
    row.append(btn('Postazione precedente', '‹', () => this.move(-1)), this.select, btn('Postazione seguente', '›', () => this.move(1)), btn('Rimetti a posto la postazione', '↺', () => this.move(0)));
    this.bar.append(row, this.read);
    this.build();
  }

  attach(sim: Sim | null): void {
    this.sim = sim; this.bar.hidden = this.opts.hidden = !sim; this.shown = -1;
    if (!sim) { this.renderer.boxes = false; this.build(); return; }
    this.select.replaceChildren(...sim.level.checkpoints.map((c) => new Option(c.name)));
    this.read.textContent = 'Suona una nota';
    this.apply();
  }
  private move(d: number): void { if (this.sim) { const n = this.sim.level.checkpoints.length; this.go((this.sim.checkpoint + d + n) % n); } }
  private go(i: number): void { this.sim?.visit(i); }

  private apply(): void {
    const s = this.sim; if (!s) return;
    Object.assign(s.pieces, this.pieces); Object.assign(s.aids, this.aids);
    for (const k of keysOf(this.band)) s.setCompanion(k, this.band[k]);
  }

  private build(): void {
    this.opts.replaceChildren();
    const check = (text: string, on: boolean, fn: (v: boolean) => void): HTMLElement => { const l = document.createElement('label'), i = document.createElement('input'); l.className = 'line'; l.textContent = text; i.type = 'checkbox'; i.checked = on; i.onchange = () => { fn(i.checked); this.apply(); }; l.append(i); return l; };
    const head = (t: string): HTMLElement => { const h = document.createElement('h3'); h.textContent = t; return h; };
    const seg = document.createElement('div'); seg.className = 'seg three';
    for (const v of [0.5, 0.75, 1]) { const b = document.createElement('button'); b.type = 'button'; b.textContent = `${v * 100}%`; b.setAttribute('aria-pressed', String(v === this.speed)); b.onclick = () => { this.speed = v; for (const q of seg.children) q.setAttribute('aria-pressed', String(q === b)); }; seg.append(b); }
    this.opts.append(
      head('Velocità'), seg,
      head('Aiuti'), ...keysOf(this.aids).map((k) => check(AIDS[k], this.aids[k], (v) => { this.aids[k] = v; })), check('Mostra sagome di contatto', this.renderer.boxes, (v) => { this.renderer.boxes = v; }),
      head('Pezzi'), ...keysOf(this.pieces).map((k) => check(NAMES[k], this.pieces[k], (v) => { this.pieces[k] = v; })),
      head('Orchestra'), ...keysOf(this.band).map((k) => check(BAND[k], this.band[k], (v) => { this.band[k] = v; })),
    );
  }

  /** dopo ogni tick: nota in corso, anticipo o ritardo sul tempo, effetto ottenuto */
  follow(sim: Sim): void {
    if (sim !== this.sim) return;
    if (sim.checkpoint !== this.shown) { this.shown = sim.checkpoint; this.select.selectedIndex = this.shown; }
    for (const e of sim.events) this.event(e, sim);
  }
  private event(e: GameEvent, sim: Sim): void {
    const say = (k: NoteKind): void => { this.read.textContent = `${cap(k)}, ${this.timing}`; };
    switch (e.t) {
      case 'noteStart': {
        const k = sim.beat % QUARTER, off = k <= QUARTER / 2 ? k : k - QUARTER, ms = Math.round((Math.abs(off) / HZ) * 1000);
        this.timing = e.onBeat ? 'a tempo' : `${ms} ms ${off > 0 ? 'in ritardo' : 'in anticipo'}`; say('semicroma'); break;
      }
      case 'noteGrow': say(e.kind); break;
      case 'clang': this.read.textContent = 'Senza effetto: nota o momento sbagliato'; break;
      case 'echo': this.read.textContent = 'Il Larsen ha restituito la nota'; break;
      case 'voice': this.read.textContent = `Voce ${e.n} di ${e.of}`; break;
      case 'seal': this.read.textContent = 'Sigillo aperto'; break;
      case 'silence': this.read.textContent = 'Il silenzio sale: colora per rallentarlo'; break;
      case 'chord': this.read.textContent = 'Accordo!'; break;
      case 'kill': this.read.textContent = `${cap(e.kind)} intonato`; break;
      case 'drum': this.read.textContent = e.strong ? 'Rimbalzo a tempo' : 'Rimbalzo semplice'; break;
      case 'hurt': this.read.textContent = 'Colpito'; break;
      case 'shrink': this.read.textContent = `La cascata la accorcia: ${e.kind}`; break;
      case 'douse': this.read.textContent = 'La cascata l’ha spenta'; break;
      case 'snap': this.read.textContent = 'Il pendolo ha ceduto: non fermarti'; break;
      case 'arenaEnd': this.read.textContent = 'Stanza piena'; break;
      default: break;
    }
  }
}
