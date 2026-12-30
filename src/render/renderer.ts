import { BAR, CELL, CHORD_WINDOW, DETUNED, DUET_WINDOW, ENERGY_MAX, FP, HAND, FALLS_PERIOD, INVULN, MAX_HEALTH, OFFBEAT, SWING_HOLD, QUARTER, REST_TICKS, SPAWN_TICKS, TILE } from '../game/const.ts';
import { tileAt, type Giant, type HornDef } from '../game/level.ts';
import { drawBoss, drawHazards, litKey, type Brush } from './bosses.ts';
import { covered, flowing, hornRect, hornState, humOpen, type Sim } from '../game/sim.ts';
import {
  MONSTERS, NOTES, noteForHold, NOTE_ORDER, REPLIES, tintOf,
  type Companion, type CompanionKind, type GameEvent, type Monster, type NoteKind, type Piece, type Player,
} from '../game/types.ts';
import { Camera } from './camera.ts';

/** Famiglia di tinta per durata (gradi HSL), sfumata dall'altezza. */
const FAMILY: Readonly<Record<NoteKind, number>> = { semicroma: 44, semiminima: 8, minima: 166, semibreve: 256 };
const hsl = (h: number, s: number, l: number): [number, number, number] => {
  const f = (n: number): number => { const k = (n + h / 30) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  return [f(0), f(8), f(4)];
};
const RGB = NOTE_ORDER.flatMap((k) => [-14, -7, 0, 8, 16].map((d, i) => hsl((FAMILY[k] + d + 360) % 360, k === 'semicroma' ? 0.88 : 0.68, [0.44, 0.52, 0.48, 0.56, 0.5][i]!)));
const HUES = RGB.map((c) => `rgb(${c.join()})`);
const INK = '#232323', DARK = '#3a3a3a', MID = '#7d7d7d', PALE = '#c9c9c9', WHITE = '#f4f4f4';
const hue = (pitch: number, kind: NoteKind): string => HUES[tintOf(pitch, kind) - 1]!;
export const kindColour = (k: NoteKind): string => hue(2, k);

interface Bit { x: number; y: number; vx: number; vy: number; life: number; max: number; col: string; r: number }
interface Label { x: number; y: number; text: string; life: number }
interface Free { x: number; y: number; kind: NoteKind; col: string; life: number }

export class Renderer {
  readonly cam = new Camera();
  private readonly g: CanvasRenderingContext2D;
  private readonly wash = document.createElement('canvas');
  private readonly wg = this.wash.getContext('2d')!;
  private alpha = new Float32Array(0);
  private bits: Bit[] = [];
  private labels: Label[] = [];
  private free: Free[] = [];
  private readonly snow: HTMLCanvasElement[] = [];
  private noRest = 0;
  /** palestra: mostra le sagome di contatto */
  boxes = false;
  private shake = 0; private flash = 0; private t = 0;
  private giants = new Map<Giant, HTMLCanvasElement>();
  private freeze = 0;
  vw = 800; vh = 448; private scale = 1;
  reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.g = canvas.getContext('2d', { alpha: false })!;
    // neve televisiva: pochi fotogrammi riusati per tutti i rumori
    for (let f = 0; f < 6; f++) {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d')!, im = g.createImageData(64, 64);
      for (let i = 0; i < 4096; i++) { const v = Math.random() < 0.5 ? 30 + Math.random() * 50 : 120 + Math.random() * 125; im.data.set([v, v, v, 255], i * 4); }
      g.putImageData(im, 0, 0); this.snow.push(c);
    }
  }

  resize(): void {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    // riassegnare le dimensioni cancella il canvas: solo se cambiano davvero
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) { this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr); }
    // orizzontale: 14 tile in altezza; verticale: almeno 14 tile in larghezza
    const k = w >= h ? h / 448 : w / 448;
    this.vw = Math.min(1100, w / k); this.vh = h / k; this.scale = (w * dpr) / this.vw;
    this.vh = (h * dpr) / this.scale;
  }

  reset(sim: Sim): void {
    this.alpha = new Float32Array(sim.cw * sim.ch); this.bits = []; this.labels = []; this.free = []; this.cam.reset(); this.shake = 0; this.flash = 0;
  }

  onEvent(e: GameEvent): void {
    switch (e.t) {
      case 'kill': {
        const c = hue(e.pitch, e.note), big = e.kind === 'cacofonia';
        this.burst(e.x / FP, e.y / FP, c, big ? 90 : 22, big ? 11 : 6); this.shake = big ? 16 : 5;
        // il rumore non muore: diventa una nota e se ne va
        for (let i = 0; i < (big ? 9 : 1); i++) this.free.push({ x: e.x / FP + (Math.random() - 0.5) * (big ? 120 : 1), y: e.y / FP + (Math.random() - 0.5) * (big ? 90 : 1), kind: e.note, col: c, life: 90 });
        if (e.score) this.labels.push({ x: e.x / FP, y: e.y / FP - 20, text: `+${e.score}`, life: 50 });
        break;
      }
      case 'chord': for (const k of NOTE_ORDER) this.burst(e.x / FP, e.y / FP, kindColour(k), 14, 9); this.shake = 12; this.labels.push({ x: e.x / FP, y: e.y / FP - 90, text: 'Accordo!', life: 60 }); break;
      case 'voice': this.burst(e.x / FP, e.y / FP, WHITE, 6, 4); break;
      case 'companion': this.burst(e.x / FP, e.y / FP, e.how === 'scordato' ? INK : kindColour(REPLIES[e.kind]), 14, 4); break;
      case 'arenaEnd': this.shake = 10; break;
      case 'noRest': this.noRest = 40; break;
      case 'stomp': this.shake = 3; break;
      case 'seal': this.burst(e.x / FP, e.y / FP, kindColour(e.ask), 40, 8); this.shake = 6; this.labels.push({ x: e.x / FP, y: e.y / FP - 40, text: 'In due!', life: 50 }); break;
      case 'splash': this.burst(e.x / FP, e.y / FP, PALE, 14, 4); break;
      case 'shrink': this.burst(e.x / FP, e.y / FP, kindColour(e.kind), 10, 4); break;
      case 'douse': this.burst(e.x / FP, e.y / FP, MID, 12, 4); break;
      case 'snap': this.burst(e.x / FP, e.y / FP, INK, 16, 5); this.shake = 6; break;
      case 'frag': this.burst(e.x / FP, e.y / FP, WHITE, 16, 5); this.burst(e.x / FP, e.y / FP, INK, 6, 4); this.labels.push({ x: e.x / FP, y: e.y / FP - 24, text: e.n === e.of ? 'Spartito completo!' : `Spartito ${e.n} di ${e.of}`, life: 70 }); break;
      case 'theft': this.shake = 22; this.flash = 14; break;
      case 'silence': this.shake = 8; break;
      case 'clang': this.burst(e.x / FP, e.y / FP - 30, INK, 5, 3); break;
      case 'hurt': this.shake = 9; this.flash = 8; break;
      case 'piece': this.shake = 8; break;
      default: break;
    }
  }
  private burst(x: number, y: number, col: string, n: number, v: number): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, s = v * (0.3 + Math.random());
      this.bits.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 1, life: 30 + Math.random() * 20, max: 50, col, r: 2 + Math.random() * 4 });
    }
  }

  draw(sim: Sim, hud = true): void {
    const g = this.g, l = sim.level;
    this.t++;
    const alive = sim.players.filter((p) => sim.active(p));
    const focus = alive.length ? alive : sim.players.filter((p) => !p.out);
    const act = sim.arenas.findIndex((a) => a.phase === 'attiva'), room = act >= 0 ? { l: l.arenas[act]!.area.l - 48, r: l.arenas[act]!.area.r + 48 } : null;
    if (focus.length) {
      const n = focus.length, sum = (f: (p: Player) => number): number => focus.reduce((a, p) => a + f(p), 0) / n;
      if (alive.length || !this.cam.x) this.cam.update(l.rail, { x: sum((p) => p.x) / FP, y: sum((p) => p.y) / FP - 24 }, sum((p) => p.vx) / FP, this.vw, this.vh, l.w * TILE, l.h * TILE, room);
    }
    this.freeze += ((sim.frozen ? 1 : 0) - this.freeze) * 0.2;
    let ox = 0, oy = 0;
    if (this.shake > 0) { this.shake--; if (!this.reducedMotion) { ox = (Math.random() - 0.5) * this.shake; oy = (Math.random() - 0.5) * this.shake; } }
    const L = this.cam.x - this.vw / 2 + ox, U = this.cam.y - this.vh / 2 + oy;
    g.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    const sky = g.createLinearGradient(0, 0, 0, this.vh);
    sky.addColorStop(0, '#f0f0f0'); sky.addColorStop(1, '#d6d6d6');
    g.fillStyle = sky; g.fillRect(0, 0, this.vw, this.vh);

    this.drawGiants(sim);
    g.save(); g.translate(-L, -U);
    this.drawStaff(sim);
    g.restore();
    this.drawWash(sim, L, U);
    g.save(); g.translate(-L, -U);
    this.drawSilence(sim);
    this.drawSigns(sim);
    this.drawStrings(sim);
    this.drawTiles(sim, L, U);
    this.drawKeys(sim, L);
    this.drawStands(sim);
    this.drawDoors(sim);
    this.drawSeals(sim);
    this.drawHorns(sim);
    this.drawDrums(sim);
    this.drawSwings(sim);
    this.drawThings(sim);
    const brush: Brush = { t: this.t, snow: this.snow, colour: kindColour, note: (k, r, c) => this.noteShape(k, r, c), calm: this.reducedMotion };
    for (const m of sim.monsters) if (m.form === 'cacofonia') this.drawMonster(sim, m); else { drawBoss(g, sim, m, brush); drawHazards(g, m, brush); }
    for (const p of sim.players) if (sim.active(p)) this.drawPlayer(sim, p);
    for (const c of sim.companions) this.drawCompanion(c);
    this.drawShots(sim);
    this.drawWater(sim);
    this.drawRising(sim);
    this.drawBits();
    if (this.boxes) this.drawBoxes(sim);
    g.restore();
    if (this.freeze > 0.02) {
      g.fillStyle = `rgba(245,245,245,${0.42 * this.freeze})`; g.fillRect(0, 0, this.vw, this.vh);
      g.globalAlpha = this.freeze * 0.8; g.fillStyle = INK;
      g.fillRect(this.vw / 2 - 34, 58, 68, 2); g.fillRect(this.vw / 2 - 16, 46, 32, 12); g.globalAlpha = 1;
    }
    if (this.flash > 0) { this.flash--; g.fillStyle = `rgba(20,20,20,${this.flash * 0.035})`; g.fillRect(0, 0, this.vw, this.vh); }
    if (hud) this.drawHud(sim);
  }

  private drawBoxes(sim: Sim): void {
    const g = this.g, box = (r: { l: number; t: number; r: number; b: number }, c: string): void => { g.strokeStyle = c; g.strokeRect(r.l / FP, r.t / FP, (r.r - r.l) / FP, (r.b - r.t) / FP); };
    g.lineWidth = 2;
    for (const m of sim.monsters) box(sim.monsterRect(m), m.born ? '#999' : '#d1220f');
    for (const s of sim.shots) box(sim.shotRect(s), s.from === 'mostro' ? '#d1220f' : '#0a7d3c');
    for (const p of sim.players) { box(sim.playerRect(p), '#1747d1'); if (p.holding) box(sim.bladeRect(p), '#0a7d3c'); }
    for (const h of sim.level.horns) box(hornRect(h), hornState(h, sim.beat) === 'soffia' ? '#d1220f' : '#999');
  }

  // ------------------------------------------------------------ sfondo

  /** sagome a bassa risoluzione: ingrandite risultano sfocate e non si confondono col terreno */
  private giant(kind: Giant): HTMLCanvasElement {
    let c = this.giants.get(kind);
    if (c) return c;
    c = document.createElement('canvas'); c.width = 75; c.height = 75;
    const g = c.getContext('2d')!;
    g.scale(0.25, 0.25); g.translate(150, 150);
    const A = '#bdbdbd', B = '#cbcbcb', C = '#adadad';
    const el = (x: number, y: number, rx: number, ry: number, f: string): void => { g.fillStyle = f; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); };
    switch (kind) {
      case 'timpano':
        g.fillStyle = A; g.beginPath(); g.moveTo(-120, -50); g.bezierCurveTo(-115, 110, 115, 110, 120, -50); g.fill();
        el(0, -50, 124, 28, C); el(0, -54, 114, 22, B);
        g.strokeStyle = C; g.lineWidth = 9; for (const x of [-70, 0, 70]) { g.beginPath(); g.moveTo(x, 40); g.lineTo(x * 1.25, 135); g.stroke(); }
        break;
      case 'rullante':
        g.fillStyle = A; g.fillRect(-125, -40, 250, 95); el(0, 55, 125, 26, A); el(0, -40, 125, 26, C); el(0, -43, 114, 20, B);
        g.strokeStyle = C; g.lineWidth = 7; for (let x = -100; x <= 100; x += 40) { g.beginPath(); g.moveTo(x, -25); g.lineTo(x + 20, 70); g.lineTo(x + 40, -25); g.stroke(); }
        break;
      case 'tromba':
        g.fillStyle = A; g.beginPath(); g.moveTo(-145, -80); g.quadraticCurveTo(-90, -12, 40, -12); g.lineTo(140, -10); g.lineTo(140, 10); g.lineTo(40, 12); g.quadraticCurveTo(-90, 12, -145, 80); g.fill();
        el(-143, 0, 14, 82, C); g.strokeStyle = A; g.lineWidth = 17; g.beginPath(); g.roundRect(-35, -4, 130, 66, 33); g.stroke();
        g.fillStyle = C; for (const x of [0, 30, 60]) { g.fillRect(x - 10, -40, 20, 105); g.fillRect(x - 3, -58, 6, 20); }
        break;
      case 'violoncello':
        g.fillStyle = A; g.beginPath(); g.moveTo(0, -60); g.bezierCurveTo(80, -70, 85, -5, 48, 20); g.bezierCurveTo(48, 45, 110, 50, 96, 105); g.bezierCurveTo(80, 150, -80, 150, -96, 105);
        g.bezierCurveTo(-110, 50, -48, 45, -48, 20); g.bezierCurveTo(-85, -5, -80, -70, 0, -60); g.fill();
        g.fillStyle = C; g.fillRect(-10, -145, 20, 190); el(0, -143, 20, 14, C); g.fillRect(-26, 78, 52, 8);
        g.strokeStyle = C; g.lineWidth = 7; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(34 * s, 30); g.bezierCurveTo(52 * s, 45, 24 * s, 65, 44 * s, 82); g.stroke(); }
        g.strokeStyle = B; g.lineWidth = 3; for (const x of [-6, -2, 2, 6]) { g.beginPath(); g.moveTo(x, -140); g.lineTo(x * 1.4, 125); g.stroke(); }
        break;
      case 'pianoforte':
        g.fillStyle = A; g.beginPath(); g.moveTo(-140, 20); g.lineTo(-140, -30); g.bezierCurveTo(-60, -40, -70, -120, 20, -125); g.bezierCurveTo(110, -120, 130, -60, 140, 20); g.fill();
        g.fillStyle = C; g.fillRect(-145, 14, 290, 22); g.fillStyle = '#d6d6d6'; g.fillRect(-138, 36, 276, 26);
        g.fillStyle = C; for (let x = -130; x < 130; x += 19) if ((x + 130) % 133 > 5) g.fillRect(x, 36, 9, 15);
        g.fillRect(-120, 62, 13, 78); g.fillRect(107, 62, 13, 78); g.fillRect(-6, 62, 12, 78);
        break;
      case 'flauto':
        g.save(); g.rotate(-0.32); g.fillStyle = A; g.beginPath(); g.roundRect(-148, -24, 296, 48, 20); g.fill(); g.fillStyle = C; g.fillRect(-92, -29, 13, 58); g.fillRect(62, -29, 13, 58);
        for (let x = -60; x <= 40; x += 25) el(x, -4, 9, 9, B); el(-118, -4, 13, 8, C); g.restore();
        break;
      case 'canne':
        for (let i = 0; i < 7; i++) {
          const x = -132 + i * 38, h = 150 + Math.abs(3 - i) * -26;
          g.fillStyle = i % 2 ? A : B; g.fillRect(x, 130 - h * 1.7, 32, h * 1.7); g.fillStyle = C; g.beginPath(); g.moveTo(x + 5, 95); g.lineTo(x + 27, 95); g.lineTo(x + 16, 65); g.fill();
        }
        break;
    }
    this.giants.set(kind, c);
    return c;
  }
  private drawGiants(sim: Sim): void {
    const g = this.g;
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    for (const q of sim.level.giants) {
      const x = (q.x - this.cam.x) * 0.72 + this.vw / 2, y = (q.y - this.cam.y) * 0.72 + this.vh / 2, r = 150 * q.s;
      if (x + r < 0 || x - r > this.vw || y + r < 0 || y - r > this.vh) continue;
      g.drawImage(this.giant(q.kind), x - r, y - r, r * 2, r * 2);
    }
  }

  private drawStaff(sim: Sim): void {
    const g = this.g, r = sim.level.rail;
    g.strokeStyle = 'rgba(90,90,90,.28)'; g.lineWidth = 1.5; g.lineJoin = 'round';
    for (let k = -2; k <= 2; k++) {
      g.beginPath();
      r.forEach((p, i) => {
        const a = r[Math.max(0, i - 1)]!, b = r[Math.min(r.length - 1, i + 1)]!;
        const d = Math.hypot(b.x - a.x, b.y - a.y), nx = -(b.y - a.y) / d, ny = (b.x - a.x) / d;
        const q = { x: p.x + nx * k * 24, y: p.y + ny * k * 24 };
        if (i === 0) g.moveTo(q.x, q.y); else g.lineTo(q.x, q.y);
      });
      g.stroke();
    }
  }

  /** acquerello: una cella per pixel, ingrandita con interpolazione e moltiplicata sul grigio */
  private drawWash(sim: Sim, L: number, U: number): void {
    const x0 = Math.floor(L / CELL) - 1, y0 = Math.floor(U / CELL) - 1;
    const w = Math.ceil(this.vw / CELL) + 3, h = Math.ceil(this.vh / CELL) + 3;
    if (this.wash.width !== w || this.wash.height !== h) { this.wash.width = w; this.wash.height = h; }
    const im = this.wg.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const cx = x + x0, cy = y + y0;
      if (cx < 0 || cy < 0 || cx >= sim.cw || cy >= sim.ch) continue;
      const i = cy * sim.cw + cx, v = sim.paint[i]!;
      if (!v) continue;
      const a = (this.alpha[i] = Math.min(1, this.alpha[i]! + 0.07)), c = RGB[v - 1]!, o = (y * w + x) * 4;
      im.data[o] = c[0]; im.data[o + 1] = c[1]; im.data[o + 2] = c[2]; im.data[o + 3] = a * 150;
    }
    this.wg.putImageData(im, 0, 0);
    const g = this.g;
    g.globalCompositeOperation = 'multiply';
    g.drawImage(this.wash, x0 * CELL - L, y0 * CELL - U, w * CELL, h * CELL);
    g.globalCompositeOperation = 'source-over';
  }

  // ------------------------------------------------------------ terreno

  private drawTiles(sim: Sim, L: number, U: number): void {
    const g = this.g, l = sim.level;
    const x0 = Math.max(0, Math.floor(L / TILE)), x1 = Math.min(l.w - 1, Math.floor((L + this.vw) / TILE));
    const y0 = Math.max(0, Math.floor(U / TILE)), y1 = Math.min(l.h - 1, Math.floor((U + this.vh) / TILE));
    g.fillStyle = DARK; g.beginPath();
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (tileAt(l, x, y) === 1) g.rect(x * TILE, y * TILE, TILE + 0.5, TILE + 0.5);
    g.fill();
    // righe di pentagramma incise nella massa scura
    g.fillStyle = 'rgba(255,255,255,.055)';
    for (let y = y0; y <= y1; y++) if (y % 6 < 5) for (let x = x0; x <= x1; x++) if (tileAt(l, x, y) === 1 && tileAt(l, x, y - 1) === 1) g.fillRect(x * TILE, y * TILE + 15, TILE + 0.5, 2);
    // il piano calpestabile è una tastiera: ogni tasto è una cella di colore
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const t = tileAt(l, x, y);
      if (t === 0 || tileAt(l, x, y - 1) !== 0) continue;
      const X = x * TILE, Y = y * TILE;
      if (t === 2) { g.fillStyle = DARK; g.fillRect(X, Y, TILE + 0.5, 15); }
      for (let k = 0; k < 2; k++) {
        const i = y * 2 * sim.cw + x * 2 + k, v = sim.paint[i]!, a = this.alpha[i]!;
        g.fillStyle = '#e4e4e4'; g.fillRect(X + k * CELL + 1, Y + 1, CELL - 2, 11);
        if (v) { g.globalAlpha = a; g.fillStyle = HUES[v - 1]!; g.fillRect(X + k * CELL + 1, Y + 1, CELL - 2, 11); g.globalAlpha = 1; }
      }
      g.fillStyle = INK; g.fillRect(X, Y - 1, TILE + 0.5, 2.5);
      if ((x * 7) % 5 < 3) g.fillRect(X - 4, Y, 8, 7);
    }
  }

  private drawDrums(sim: Sim): void {
    const g = this.g;
    sim.level.drums.forEach((d, i) => {
      const hit = sim.drumHit[i]!, bend = hit > 0 ? Math.sin(hit * 0.9) * hit * 0.5 : 0;
      g.fillStyle = '#8d8d8d'; g.fillRect(d.x + 4, d.y + 6, d.w - 8, d.h);
      g.strokeStyle = '#dcdcdc'; g.lineWidth = 3; g.beginPath();
      const n = Math.round(d.w / 32), s = (d.w - 16) / n;
      for (let k = 0; k < n; k++) { g.moveTo(d.x + 8 + k * s, d.y + 14); g.lineTo(d.x + 8 + (k + 0.5) * s, d.y + Math.min(d.h, 90)); g.lineTo(d.x + 8 + (k + 1) * s, d.y + 14); }
      g.stroke();
      if (d.kind === 'rullante') { g.fillStyle = INK; g.fillRect(d.x, d.y + d.h, d.w, 8); }
      g.fillStyle = WHITE; g.strokeStyle = INK; g.lineWidth = 3;
      g.beginPath(); g.moveTo(d.x, d.y); g.quadraticCurveTo(d.x + d.w / 2, d.y + bend * 2, d.x + d.w, d.y); g.lineTo(d.x + d.w, d.y + 12); g.lineTo(d.x, d.y + 12); g.closePath(); g.fill(); g.stroke();
    });
  }

  private drawStrings(sim: Sim): void {
    const g = this.g;
    sim.level.strings.forEach((s, i) => {
      const vib = sim.stringVib[i]!, bend = sim.stringBend[i]!;
      const rider = sim.players.find((p) => p.ground === 'corda' && p.stringId === i);
      const n = 40, path = (amp: number): void => {
        g.beginPath();
        for (let k = 0; k <= n; k++) {
          const u = k / n, x = s.x1 + (s.x2 - s.x1) * u; let y = s.y1 + (s.y2 - s.y1) * u;
          y += Math.sin(u * Math.PI) * Math.sin(u * 25) * amp;
          if (rider && bend) y += Math.max(0, 1 - Math.abs(x - rider.x / FP) / 90) * bend * 0.7;
          if (k) g.lineTo(x, y); else g.moveTo(x, y);
        }
      };
      g.strokeStyle = INK; g.lineWidth = 5; path(0); if (vib === 0) g.stroke();
      if (vib > 0) for (const a of [-1, 1]) { path(a * vib * 0.22 * Math.cos(this.t * 1.7)); g.globalAlpha = 0.7; g.stroke(); g.globalAlpha = 1; }
      g.strokeStyle = PALE; g.lineWidth = 1.5; path(0); g.stroke();
      for (const [x, y] of [[s.x1, s.y1], [s.x2, s.y2]] as const) { g.fillStyle = INK; g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); g.fillStyle = PALE; g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
    });
  }

  /** pozze e cascate, sopra a chi ci sta dentro */
  private drawWater(sim: Sim): void {
    const g = this.g, t = sim.beat;
    for (const w of sim.level.waters) {
      const W = w.r - w.l, H = w.b - w.t;
      if (w.kind === 'pozza') {
        g.beginPath(); g.moveTo(w.l, w.b); g.lineTo(w.l, w.t);
        for (let x = 0; x <= W; x += 8) g.lineTo(w.l + x, w.t + Math.sin(x * 0.045 + t * 0.049) * 3);
        g.lineTo(w.r, w.b); g.closePath(); g.fillStyle = 'rgba(150,158,164,.4)'; g.fill();
        g.strokeStyle = WHITE; g.lineWidth = 3; g.beginPath();
        for (let x = 0; x <= W; x += 8) { const y = w.t + Math.sin(x * 0.045 + t * 0.049) * 3; if (x) g.lineTo(w.l + x, y); else g.moveTo(w.l, y); }
        g.stroke();
        g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 1.5;
        for (let k = 0; k < W / 40; k++) { const y = w.b - ((t * 0.6 + k * 53) % H); if (y > w.t + 8) { g.beginPath(); g.arc(w.l + 20 + k * 40 + Math.sin(y * 0.06) * 5, y, 3 + (k % 3), 0, 7); g.stroke(); } }
        if (w.flow) { g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 2; for (let k = 0; k < W / 60; k++) { const x = (((k * 97 + t * w.flow * 2) % W) + W) % W, y = w.t + 24 + ((k * 61) % (H - 36)); g.beginPath(); g.moveTo(w.l + x, y); g.lineTo(Math.min(w.r, w.l + x + 22), y); g.stroke(); } }
      } else if (!flowing(w, t)) {
        // ferma: gocciola, più fitto quando sta per ripartire
        const left = FALLS_PERIOD - ((t + (w.offset ?? 0)) % FALLS_PERIOD), n = left < 40 ? 9 : 3;
        g.fillStyle = 'rgba(70,76,80,.55)'; for (let k = 0; k < n; k++) g.fillRect(w.l + 3 + ((k * 13) % (W - 6)), w.t + ((t * 7 + k * 131) % H), 3, 9);
        g.strokeStyle = 'rgba(70,76,80,.25)'; g.lineWidth = 1; g.strokeRect(w.l, w.t, W, H);
      } else {
        g.fillStyle = 'rgba(214,220,224,.6)'; g.fillRect(w.l, w.t, W, H);
        g.fillStyle = 'rgba(255,255,255,.9)'; for (let k = 0; k < 14; k++) { const y = (t * 6 + k * 97) % H; g.fillRect(w.l + 2 + ((k * 11) % (W - 5)), w.t + y, 2.5, Math.min(34, H - y)); }
        g.fillStyle = 'rgba(70,76,80,.6)'; g.fillRect(w.l - 1, w.t, 2, H); g.fillRect(w.r - 1, w.t, 2, H);
        g.fillStyle = WHITE; for (let k = 0; k < 6; k++) { g.beginPath(); g.arc(w.l + (k * W) / 5, w.b - 3 - Math.abs(Math.sin(t * 0.15 + k * 2)) * 7, 5, 0, 7); g.fill(); }
      }
    }
  }

  private drawSwings(sim: Sim): void {
    const g = this.g;
    sim.level.swings.forEach((d, i) => {
      if (d.arena !== undefined) return;
      const load = sim.swingLoad[i]!, x = sim.swings[i]!.x / FP + (load > SWING_HOLD - 60 ? Math.sin(this.t * 1.9) * 2 : 0), y = sim.swings[i]!.y / FP;
      g.strokeStyle = 'rgba(35,35,35,.18)'; g.lineWidth = 2; g.setLineDash([3, 9]); g.beginPath();
      for (let k = -10; k <= 10; k++) { const q = (d.reach * k) / 10, v = d.y + Math.sqrt(d.len * d.len - q * q) + 7; if (k > -10) g.lineTo(d.x + q, v); else g.moveTo(d.x + q, v); }
      g.stroke(); g.setLineDash([]);
      if (load < 0) { g.fillStyle = MID; g.beginPath(); g.arc(d.x, d.y, 9, 0, 7); g.fill(); return; }
      g.strokeStyle = INK; g.lineWidth = d.frail ? 1.5 : 3; g.beginPath(); g.moveTo(x - d.w / 2 + 6, y); g.lineTo(d.x, d.y); g.lineTo(x + d.w / 2 - 6, y); g.stroke();
      g.fillStyle = INK; g.beginPath(); g.arc(d.x, d.y, 9, 0, 7); g.fill(); g.fillStyle = PALE; g.beginPath(); g.arc(d.x, d.y, 4, 0, 7); g.fill();
      g.fillStyle = d.frail ? PALE : WHITE; g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.roundRect(x - d.w / 2, y, d.w, 14, 6); g.fill(); g.stroke();
      // incrinature: quanto regge ancora
      if (d.frail) { g.fillStyle = INK; g.fillRect(x - d.w / 2 + 5, y + 5, (d.w - 10) * (load / SWING_HOLD), 4); }
    });
  }

  private drawHorns(sim: Sim): void { for (const h of sim.level.horns) this.drawHorn(sim, h); }
  private drawHorn(sim: Sim, h: HornDef): void {
    const g = this.g, st = hornState(h, sim.beat), k = (sim.beat + h.offset) % BAR;
    g.save(); g.translate(h.x, h.y); if (h.dir === 'sinistra') g.rotate(Math.PI / 2); if (h.dir === 'su') g.rotate(Math.PI);
    if (st === 'soffia') {
      const f = Math.min(1, (k - 88) / 5);
      g.fillStyle = h.dir === 'su' ? 'rgba(255,255,255,.6)' : 'rgba(35,35,35,.16)'; g.fillRect(-h.width / 2, 0, h.width, h.reach * f);
      g.strokeStyle = h.dir === 'su' ? MID : INK; g.lineWidth = 3; g.lineCap = 'round';
      for (let i = 0; i < 9; i++) { const x = -h.width / 2 + 5 + (i * h.width) / 9.4, y = ((i * 71 + k * 13) % h.reach) * f; g.beginPath(); g.moveTo(x, y); g.lineTo(x, Math.min(h.reach, y + 26)); g.stroke(); }
    }
    const sw = st === 'gonfia' ? 1 + ((k - 64) / 24) * 0.35 + Math.sin(k) * 0.05 : st === 'soffia' ? 1.12 : 1, r = 30 * sw;
    g.fillStyle = '#a8a8a8'; g.strokeStyle = INK; g.lineWidth = 3;
    g.beginPath(); g.moveTo(-r, 0); g.quadraticCurveTo(-9, -12, -8, -46); g.lineTo(8, -46); g.quadraticCurveTo(9, -12, r, 0); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = st === 'riposo' ? DARK : INK; g.beginPath(); g.ellipse(0, 0, r, 7 * sw, 0, 0, 7); g.fill(); g.stroke();
    g.restore();
  }

  private drawSigns(sim: Sim): void {
    const g = this.g;
    g.font = 'italic 600 17px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.fillStyle = '#4a4a4a';
    for (const s of sim.level.signs) {
      const words = s.text.split(' '), lines: string[] = [''];
      for (const w of words) { const c = lines[lines.length - 1]!; if ((c + ' ' + w).length > 26) lines.push(w); else lines[lines.length - 1] = c ? `${c} ${w}` : w; }
      lines.forEach((ln, i) => g.fillText(ln, s.x, s.y + (i - lines.length + 1) * 20));
    }
  }

  // ------------------------------------------------------------ oggetti

  private drawThings(sim: Sim): void {
    const g = this.g, l = sim.level, bob = Math.sin(this.t * 0.07) * 4;
    l.checkpoints.forEach((c, i) => {
      if (i === 0) return;
      const on = sim.checkpoint >= i; g.fillStyle = on ? INK : '#9a9a9a';
      // segno di ritornello
      g.fillRect(c.x - 12, c.y - 60, 6, 60); g.fillRect(c.x - 2, c.y - 60, 2, 60);
      for (const y of [-38, -22]) { g.beginPath(); g.arc(c.x + 9, c.y + y, 4, 0, 7); g.fill(); }
    });
    l.fermate.forEach((f, i) => {
      if (!sim.fermateLeft[i]) return;
      const y = f.y - 22 + bob; g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.arc(f.x, y, 13, Math.PI, 0); g.stroke();
      g.fillStyle = INK; g.beginPath(); g.arc(f.x, y - 3, 4, 0, 7); g.fill();
    });
    // frammenti di spartito: un angolo di carta strappata con una nota
    l.frags.forEach((f, i) => {
      if (!sim.fragsLeft[i]) return;
      g.save(); g.translate(f.x, f.y - 28 + bob); g.rotate(Math.sin(this.t * 0.04 + i) * 0.16);
      g.fillStyle = '#fffdf2'; g.strokeStyle = INK; g.lineWidth = 2.5; g.beginPath(); g.moveTo(-17, -15); g.lineTo(15, -17); g.lineTo(18, -5); g.lineTo(13, 3); g.lineTo(18, 14); g.lineTo(5, 17); g.lineTo(-4, 13); g.lineTo(-16, 17); g.closePath(); g.fill(); g.stroke();
      g.strokeStyle = MID; g.lineWidth = 1; for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(-13, k * 4.5); g.lineTo(12, k * 4.5); g.stroke(); }
      this.noteShape('semiminima', 6, kindColour(NOTE_ORDER[i % 4]!)); g.restore();
    });
    l.rests.forEach((f, i) => { if (sim.restsLeft[i]) { const y = f.y - 26 + bob; g.fillStyle = WHITE; g.strokeStyle = INK; g.lineWidth = 2.5; g.beginPath(); g.arc(f.x, y, 17, 0, 7); g.fill(); g.stroke(); this.restIcon(f.x, y, 1); } });
    if (l.piece && !sim.hasPiece) {
      const { x, y } = l.piece;
      g.strokeStyle = 'rgba(35,35,35,.35)'; g.lineWidth = 2; for (let k = 0; k < 8; k++) { const a = k * 0.785 + this.t * 0.01; g.beginPath(); g.moveTo(x + Math.cos(a) * 30, y - 30 + bob + Math.sin(a) * 30); g.lineTo(x + Math.cos(a) * 40, y - 30 + bob + Math.sin(a) * 40); g.stroke(); }
      this.pieceIcon(l.piece.kind, x, y - 34 + bob, 1.5);
    }
    // doppia stanghetta finale
    const { x, y } = l.exit, a = sim.hasPiece ? 1 : 0.35;
    g.globalAlpha = a; g.fillStyle = INK; g.fillRect(x - 6, y - 84, 4, 84); g.fillRect(x + 4, y - 84, 12, 84); g.globalAlpha = 1;
  }

  private restIcon(x: number, y: number, s: number): void { const g = this.g; g.fillStyle = INK; g.fillRect(x - 10 * s, y + 3 * s, 20 * s, 2 * s); g.fillRect(x - 6 * s, y - 5 * s, 12 * s, 8 * s); }

  private pieceIcon(k: Piece, x: number, y: number, s: number): void {
    const g = this.g;
    if (k === 'timpano') { this.timpano(x, y, s); return; }
    g.save(); g.translate(x, y); g.scale(s, s); g.strokeStyle = INK; g.lineWidth = 2; g.fillStyle = WHITE;
    if (k === 'martelletto') { g.rotate(0.5); g.fillStyle = MID; g.fillRect(-2, -4, 4, 18); g.strokeRect(-2, -4, 4, 18); g.fillStyle = WHITE; g.beginPath(); g.roundRect(-8, -12, 16, 10, 4); g.fill(); g.stroke(); }
    else { g.beginPath(); g.moveTo(-12, -9); for (let i = 0; i <= 4; i++) g.lineTo(-12 + i * 6, i % 2 ? -5 : -9); for (let i = 4; i >= 0; i--) g.lineTo(-12 + i * 6, i % 2 ? 6 : 10); g.closePath(); g.fill(); g.stroke(); g.fillStyle = MID; g.fillRect(-15, -10, 4, 21); g.strokeRect(-15, -10, 4, 21); g.fillRect(12, -10, 4, 21); g.strokeRect(12, -10, 4, 21); }
    g.restore();
  }

  private timpano(x: number, y: number, s: number): void {
    const g = this.g; g.save(); g.translate(x, y); g.scale(s, s);
    g.fillStyle = MID; g.strokeStyle = INK; g.lineWidth = 2;
    g.beginPath(); g.moveTo(-12, 0); g.bezierCurveTo(-12, 16, 12, 16, 12, 0); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = WHITE; g.beginPath(); g.ellipse(0, 0, 13, 4, 0, 0, 7); g.fill(); g.stroke(); g.restore();
  }

  // ------------------------------------------------------------ stanze, tasti, porte

  /** Il silenzio: puntini spenti sulle celle ancora mute. */
  private drawSilence(sim: Sim): void {
    const g = this.g;
    sim.level.arenas.forEach((a, i) => {
      const st = sim.arenas[i]!;
      if (st.phase === 'piena') return;
      const r = a.area;
      g.fillStyle = 'rgba(60,60,60,.13)';
      if (st.phase === 'attesa') { g.fillRect(r.l, r.t, r.r - r.l, r.b - r.t); return; }
      const cw = sim.cw; g.beginPath();
      for (const c of st.cells) g.rect((c % cw) * CELL, Math.floor(c / cw) * CELL, CELL, CELL);
      g.fill();
      g.fillStyle = 'rgba(35,35,35,.3)';
      for (const c of st.cells) if ((c * 7 + Math.floor(this.t / 14)) % 11 === 0) g.fillRect((c % cw) * CELL + 6, Math.floor(c / cw) * CELL + 6, 3, 3);
    });
  }

  private drawKeys(sim: Sim, L: number): void {
    const g = this.g;
    sim.level.keys.forEach((d, gi) => {
      if (d.x + d.n * d.w < L || d.x > L + this.vw) return;
      for (let k = 0; k < d.n; k++) {
        const x = d.x + k * d.w, y = d.y + sim.keyOff[gi]![k]! / FP, on = sim.keyDown[gi]!.includes(k);
        if (d.mode === 'foro') { this.drawLid(x, y, d.w, (sim.beat + (d.offset ?? 0)) % BAR, d.closed ?? 64); continue; }
        if (d.mode === 'tana') { const open = sim.lairOpen(d.arena!, d.x + d.w / 2); this.drawLid(x, y, d.w, open ? 100 : 20, 64); continue; }
        const boss = d.mode === 'bocca' ? litKey(sim, d.arena!, x + d.w / 2) : null;
        if (d.mode === 'zattera') {
          g.fillStyle = '#e4e4e4'; g.strokeStyle = INK; g.lineWidth = 3; g.fillRect(x, y, d.w, d.h); g.strokeRect(x, y, d.w, d.h);
          g.fillStyle = INK; for (let q = CELL; q < d.w; q += CELL) g.fillRect(x + q - 1, y + 2, 2, d.h - 4);
          g.lineWidth = 2; for (const q of [10, d.w - 10]) { g.beginPath(); g.moveTo(x + q, y); g.lineTo(x + q, d.y - 260); g.stroke(); }
          continue;
        }
        if (d.mode === 'ascensore') {
          const open = sim.arenas[d.arena ?? 0]!.phase === 'piena';
          g.fillStyle = open ? WHITE : MID; g.strokeStyle = INK; g.lineWidth = 3; g.fillRect(x + 1, y, d.w - 2, d.h); g.strokeRect(x + 1, y, d.w - 2, d.h);
          if (open) { g.fillStyle = kindColour('minima'); g.beginPath(); const u = y - 14 - (this.t % 40) * 0.4; g.moveTo(x + d.w / 2, u - 10); g.lineTo(x + d.w / 2 + 10, u); g.lineTo(x + d.w / 2 - 10, u); g.fill(); }
          continue;
        }
        const lit = boss === 'acceso' && this.t % 20 < 14 ? kindColour('semicroma') : boss === 'aspetta' ? '#f7e3a0' : on ? hue(k * 2, 'minima') : WHITE;
        const sh = g.createLinearGradient(0, y, 0, y + d.h); sh.addColorStop(0, lit); sh.addColorStop(0.35, on || boss ? lit : '#dedede'); sh.addColorStop(1, '#8c8c8c');
        g.fillStyle = sh; g.strokeStyle = INK; g.lineWidth = 2.5; g.beginPath(); g.roundRect(x + 1, y, d.w - 2, d.h, [4, 4, 0, 0]); g.fill(); g.stroke();
        g.fillStyle = INK; g.fillRect(x + 1, y - 1, d.w - 2, 3);
        if (k > 0 && (k + gi) % 7 !== 3) { const top = Math.max(y, d.y + sim.keyOff[gi]![k - 1]! / FP); g.fillRect(x - 9, top + 18, 18, 74); }
      }
    });
  }

  /** coperchio da chiave di flauto: trema prima di aprirsi, aperto si ribalta ai lati */
  private drawLid(x: number, y: number, w: number, k: number, closed: number): void {
    const g = this.g, open = k >= closed, warn = !open && k > closed - 26;
    g.strokeStyle = INK; g.lineWidth = 3;
    if (open) {
      const f = Math.min(1, (k - closed) / 6);
      for (const s of [0, 1]) { g.save(); g.translate(x + s * w, y + 3); g.rotate((s ? -1 : 1) * f * 1.4); g.fillStyle = MID; g.fillRect(s ? -w * 0.32 : 0, 0, w * 0.32, 9); g.strokeRect(s ? -w * 0.32 : 0, 0, w * 0.32, 9); g.restore(); }
      return;
    }
    const j = warn ? Math.sin(k * 1.9) * 1.8 : 0;
    g.fillStyle = warn ? '#a8a8a8' : WHITE; g.beginPath(); g.roundRect(x + 2, y + j, w - 4, 15, 7); g.fill(); g.stroke();
    g.lineWidth = 2; g.beginPath(); g.ellipse(x + w / 2, y + 7 + j, w * 0.26, 4, 0, 0, 7); g.stroke();
  }

  /** sigillo: colonna di rumore con le due note che chiede */
  private drawSeals(sim: Sim): void {
    const g = this.g;
    sim.level.seals.forEach((d, i) => {
      const q = sim.seals[i]!, c = kindColour(d.ask);
      if (q.open) { g.globalAlpha = 0.35; g.fillStyle = c; g.fillRect(d.x + 12, d.y - d.h, 8, d.h); g.globalAlpha = 1; return; }
      const lit = q.voices.some((v) => sim.tick - v.t <= 60);
      for (const [k, dy] of [-84, -30].entries()) {
        g.fillStyle = k === 1 && lit ? c : WHITE; g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.arc(d.x + 16, d.y + dy, 25, 0, 7); g.fill(); g.stroke();
        g.save(); g.translate(d.x + 13, d.y + dy + 8); this.noteShape(d.ask, 8, c); g.restore();
      }
    });
  }

  private drawStands(sim: Sim): void {
    const g = this.g;
    for (const s of sim.level.stands) {
      g.strokeStyle = INK; g.lineWidth = 3; g.fillStyle = WHITE;
      g.beginPath(); g.moveTo(s.x, s.y - 26); g.lineTo(s.x, s.y - 4); g.moveTo(s.x - 12, s.y); g.lineTo(s.x, s.y - 8); g.lineTo(s.x + 12, s.y); g.stroke();
      g.beginPath(); g.moveTo(s.x - 20, s.y - 46); g.lineTo(s.x + 20, s.y - 46); g.lineTo(s.x + 16, s.y - 26); g.lineTo(s.x - 16, s.y - 26); g.closePath(); g.fill(); g.stroke();
      const k = sim.bench[0];
      if (k) { g.save(); g.translate(s.x, s.y - 68 + Math.sin(this.t * 0.08) * 3); this.companionShape(k, false); g.restore(); }
    }
  }

  /** il silenzio: vuoto piatto, senza neve né colore */
  private drawRising(sim: Sim): void {
    const g = this.g;
    sim.level.chases.forEach((c, i) => {
      const s = sim.chases[i]!; if (s.state === 'fermo') return;
      const y = s.y / FP, w = c.r - c.l;
      g.fillStyle = 'rgba(24,24,24,.93)'; g.fillRect(c.l, y, w, Math.max(0, c.from + 10 * TILE - y));
      g.fillStyle = WHITE; g.fillRect(c.l, y, w, 3);
      g.fillStyle = 'rgba(244,244,244,.35)'; for (let q = 1; q < 5; q++) g.fillRect(c.l, y + q * 14, w, 1);
    });
  }

  private drawDoors(sim: Sim): void {
    const g = this.g;
    for (const d of sim.closedDoors()) {
      const x = d.l / FP, w = (d.r - d.l) / FP, y = d.t / FP, h = (d.b - d.t) / FP;
      g.save(); g.beginPath(); g.rect(x + 4, y, w - 8, h); g.clip(); g.globalAlpha = 0.85;
      const s = this.snow[Math.floor(this.t / 4) % 6]!; for (let q = 0; q < h; q += 64) g.drawImage(s, x, y + q);
      g.restore(); g.strokeStyle = INK; g.lineWidth = 3; g.strokeRect(x + 4, y, w - 8, h);
    }
  }

  // ------------------------------------------------------------ rumori

  /** Una macchia di neve dal bordo irregolare: ogni rumore è fatto così. */
  private static(w: number, h: number, seed: number, rough: number, spikes: number, bright = false): void {
    const g = this.g, f = Math.floor(this.t / 3);
    g.save(); g.beginPath();
    for (let i = 0; i < spikes; i++) {
      const a = (i / spikes) * Math.PI * 2, n = Math.sin(i * 12.9898 + seed * 78.2 + f * 3.7) * 43758.5, k = 1 - rough * (n - Math.floor(n));
      const x = Math.cos(a) * w * 0.5 * k, y = Math.sin(a) * h * 0.5 * k;
      if (i) g.lineTo(x, y); else g.moveTo(x, y);
    }
    g.closePath(); g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 5; g.stroke(); g.clip();
    const s = Math.max(w, h) > 100 ? 2 : 1; g.imageSmoothingEnabled = false;
    for (let y = -h / 2; y < h / 2; y += 64 * s) for (let x = -w / 2; x < w / 2; x += 64 * s) g.drawImage(this.snow[(f + seed) % 6]!, x, y, 64 * s, 64 * s);
    g.imageSmoothingEnabled = true;
    if (bright) { g.globalAlpha = 0.75; g.fillStyle = WHITE; g.fillRect(-w, -h, w * 2, h * 2); }
    g.restore();
  }
  private wave(w: number, amp: number, freq: number, col: string, lw: number): void {
    const g = this.g; g.strokeStyle = col; g.lineWidth = lw; g.lineCap = 'round'; g.beginPath();
    for (let i = 0; i <= 30; i++) { const u = i / 30, y = Math.sin(u * freq + this.t * 0.7) * amp * Math.sin(u * Math.PI); if (i) g.lineTo((u - 0.5) * w, y); else g.moveTo((u - 0.5) * w, y); }
    g.stroke();
  }

  private drawMonster(sim: Sim, m: Monster): void {
    const g = this.g, s = MONSTERS[m.kind], hurt = m.hurt > 0, id = m.id;
    g.save(); g.translate(m.x / FP, m.y / FP - s.h / 2);
    if (m.born > 0) {
      const k = 1 - Math.min(1, m.born / SPAWN_TICKS); g.globalAlpha = 0.35 + k * 0.4; g.strokeStyle = INK; g.lineWidth = 2;
      g.beginPath(); g.arc(0, 0, s.w * (1.3 - k * 0.6), 0, 7); g.stroke(); g.scale(Math.max(0.1, k), Math.max(0.1, k));
    }
    if (m.clang > 8) g.translate((m.clang % 4) - 2, 0);
    if (m.falling) g.rotate(m.falling * 0.12);
    switch (m.kind) {
      case 'crepitio': {
        const up = m.vy !== 0; g.scale(up ? 0.85 : 1.1, up ? 1.2 : 0.92); this.static(36, 32, id, 0.55, 14, hurt);
        g.strokeStyle = INK; g.lineWidth = 2; for (let i = 0; i < 3; i++) { const a = i * 2.1 + Math.floor(this.t / 5); g.beginPath(); g.moveTo(Math.cos(a) * 20, Math.sin(a) * 18); g.lineTo(Math.cos(a) * 27, Math.sin(a) * 25); g.stroke(); }
        break;
      }
      case 'ronzio': {
        // spesso quando è chiuso, sottile e col nucleo scoperto quando è vulnerabile
        const open = humOpen(sim.beat, m.phase), k = (sim.beat + m.phase) % 64, thick = open ? 0.35 : 0.75 + 0.3 * Math.sin(((k - 12) / 40) * Math.PI);
        this.static(48, 48 * thick, id, open ? 0.15 : 0.3, 26, hurt);
        if (open) { g.fillStyle = WHITE; g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 8, 0, 7); g.fill(); g.stroke(); }
        for (const q of [-1, 1]) { g.save(); g.translate(0, q * (24 * thick + 5)); this.wave(56, 3 + thick * 3, 22, INK, 2); g.restore(); }
        break;
      }
      case 'fischio': {
        const k = (sim.beat + m.phase) % 192, warn = k >= 110 && k < 134, dive = k >= 134 && k < 174;
        if (dive) g.rotate(Math.atan2(m.vy, m.vx)); else g.scale(m.face, 1);
        if (warn) g.translate((this.t % 4) - 2, 0);
        this.wave(warn ? 30 : 74, warn ? 9 : 4, 40, INK, 2.5);
        g.scale(dive ? 1.5 : 1, dive ? 0.7 : 1); this.static(38, 20, id, 0.2, 12, hurt || warn);
        g.fillStyle = INK; g.beginPath(); g.moveTo(16, -6); g.lineTo(30, 0); g.lineTo(16, 6); g.fill();
        break;
      }
      case 'larsen': {
        // anelli che si allargano: quando ha assorbito una nota ne mostra il colore
        const load = m.echoIn > 0 ? 1 - m.echoIn / 48 : 0;
        for (let i = 0; i < 3; i++) { const q = ((this.t * 0.012 + i / 3) % 1); g.globalAlpha = (1 - q) * (m.born ? 0.4 : 0.8); g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 18 + q * 20, 0, 7); g.stroke(); }
        g.globalAlpha = 1; this.static(40, 40, id, 0.12, 20, hurt);
        g.fillStyle = load ? hue(m.echoPitch, m.echoKind) : INK; g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 7 + load * 7, 0, 7); g.fill(); g.stroke();
        break;
      }
      case 'bianco': {
        // schermo senza segnale, a strisce sfasate
        g.strokeStyle = INK; g.lineWidth = 5; g.strokeRect(-28, -40, 56, 80); g.imageSmoothingEnabled = false;
        const f = Math.floor(this.t / 3);
        for (let i = 0; i < 8; i++) { const o = Math.sin(i * 9.1 + f * 1.7) * (hurt ? 14 : 5); g.drawImage(this.snow[(f + i) % 6]!, 0, i * 8, 56, 10, -28 + o, -40 + i * 10, 56, 10.5); }
        g.imageSmoothingEnabled = true; g.fillStyle = 'rgba(20,20,20,.55)'; g.fillRect(-28, ((this.t * 1.3) % 90) - 45, 56, 7);
        break;
      }
      case 'cacofonia': {
        if (m.escort) g.globalAlpha = 0.5;
        const st = m.stun > 0, q = st ? 0.78 : 1 + 0.05 * Math.sin(this.t * 0.2), k = (sim.beat + m.phase) % 224;
        g.save(); g.scale(q, q); this.static(150, 156, id, st ? 0.6 : 0.42, 34, hurt); g.restore();
        for (let i = 0; i < 5; i++) { g.save(); g.translate(0, -52 + i * 26); this.wave(130, (st ? 3 : 9) + i * 1.5, 14 + i * 13, i % 2 ? WHITE : INK, 4); g.restore(); }
        if (!st && k > 180 && m.escort) { g.globalAlpha = (k - 180) / 44; g.fillStyle = INK; g.beginPath(); g.arc(0, 0, 18, 0, 7); g.fill(); g.globalAlpha = 1; }
        else if (!st && k > 180) { g.globalAlpha = (k - 180) / 44; g.fillStyle = INK; g.beginPath(); g.arc(m.face * 58, 58, 16, 0, 7); g.arc(m.face * 58, -64, 16, 0, 7); g.fill(); g.globalAlpha = 1; }
        // voci richieste per l'accordo, accese da quelle arrivate
        const ask = sim.askOf(m), live = m.voices.filter((v) => sim.tick - v.t <= (ask ? DUET_WINDOW : CHORD_WINDOW)).length;
        if (ask) {
          const got = covered(m.voices.filter((v) => sim.tick - v.t <= DUET_WINDOW), ask);
          ask.forEach((k2, i) => {
            g.fillStyle = i < got ? kindColour(k2) : WHITE; g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.arc((i - (ask.length - 1) / 2) * 54, -112, 24, 0, 7); g.fill(); g.stroke();
            g.save(); g.translate((i - (ask.length - 1) / 2) * 54 - 3, -104); this.noteShape(k2, 8, kindColour(k2)); g.restore();
          });
          break;
        }
        for (let i = 0; i < m.need; i++) { g.fillStyle = i < live ? kindColour('minima') : WHITE; g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.arc((i - (m.need - 1) / 2) * 30, -104, 10, 0, 7); g.fill(); g.stroke(); }
        break;
      }
    }
    g.restore();
  }

  // ------------------------------------------------------------ orchestra

  private drawCompanion(c: Companion): void {
    const g = this.g, off = c.state === 'scordato' || c.mute > 0, bob = off ? 0 : Math.sin(this.t * 0.12 + c.kind.length) * 3;
    if (c.invuln > 0 && this.t % 6 < 2) return;
    g.save(); g.translate(c.x / FP, c.y / FP + bob); g.scale(c.face, 1); if (c.state === 'scordato') g.rotate(0.6 + Math.sin(this.t * 0.4) * 0.08);
    if (c.reply > 0) { g.fillStyle = kindColour(REPLIES[c.kind]); g.globalAlpha = 0.35; g.beginPath(); g.arc(0, 0, 30 - c.reply * 0.45, 0, 7); g.fill(); g.globalAlpha = 1; }
    this.companionShape(c.kind, off); g.restore();
    // zittito: una pausa sopra la testa
    if (c.mute > 0) { g.fillStyle = INK; g.fillRect(c.x / FP - 12, c.y / FP - 30, 24, 2.5); g.fillRect(c.x / FP - 6, c.y / FP - 28, 12, 6); }
    if (c.state === 'scordato') { g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.arc(c.x / FP, c.y / FP, 23, -Math.PI / 2, -Math.PI / 2 + (c.t / DETUNED) * Math.PI * 2); g.stroke(); }
  }
  private companionShape(k: CompanionKind, off: boolean): void {
    const g = this.g, col = off ? '#a9a9a9' : kindColour(REPLIES[k]); g.strokeStyle = INK; g.lineWidth = 2.5; g.lineJoin = 'round'; g.lineCap = 'round'; g.fillStyle = col;
    switch (k) {
      case 'tamburino':
        g.beginPath(); g.moveTo(-6, 10); g.lineTo(-8, 16); g.moveTo(6, 10); g.lineTo(8, 16); g.stroke(); g.fillRect(-13, -7, 26, 17); g.strokeRect(-13, -7, 26, 17);
        g.fillStyle = WHITE; g.beginPath(); g.ellipse(0, -7, 13, 4.5, 0, 0, 7); g.fill(); g.stroke(); break;
      case 'violino':
        g.fillStyle = INK; g.fillRect(-2, -22, 4, 16); g.fillStyle = col; g.beginPath(); g.arc(0, -5, 8, 2.6, 6.8); g.arc(0, 8, 11, -0.9, 4.05); g.closePath(); g.fill(); g.stroke(); break;
      case 'flauto':
        g.save(); g.rotate(-0.5); g.beginPath(); g.roundRect(-20, -5, 40, 10, 4); g.fill(); g.stroke(); g.fillStyle = INK; for (const q of [-13, 9, 14]) { g.beginPath(); g.arc(q, 0, 1.7, 0, 7); g.fill(); } g.restore(); break;
      case 'trombone':
        g.beginPath(); g.moveTo(18, -13); g.quadraticCurveTo(12, -3, -4, -3); g.lineTo(-4, 5); g.quadraticCurveTo(12, 5, 18, 15); g.closePath(); g.fill(); g.stroke(); g.lineWidth = 4; g.beginPath(); g.moveTo(-4, 1); g.lineTo(-18, 1); g.lineTo(-18, 10); g.lineTo(2, 10); g.stroke(); break;
    }
    g.fillStyle = INK; for (const x of [-3, 4]) { if (off) { g.lineWidth = 1.5; g.beginPath(); g.moveTo(x - 1.5, -1); g.lineTo(x + 1.5, 2); g.stroke(); } else g.fillRect(x - 1, -1, 2.4, 5); }
  }

  private drawPlayer(sim: Sim, p: Player): void {
    const g = this.g, x = p.x / FP, y = p.y / FP;
    if (p.invuln > 0 && p.invuln < INVULN - 10 && this.t % 8 < 3) return;
    const run = p.ground !== 'aria' && Math.abs(p.vx) > 100, ph = x * 0.11, col = p.holding ? hue(p.pitch, noteForHold(p.hold)) : p.id ? '#9a9a9a' : INK;
    g.save(); g.translate(x, y); g.scale(p.face, 1);
    g.strokeStyle = INK; g.lineCap = 'round'; g.lineJoin = 'round';
    // gambe
    g.lineWidth = 5; const a = run ? Math.sin(ph) * 9 : 3, up = p.ground === 'aria';
    g.beginPath(); g.moveTo(-3, -13); g.lineTo(up ? -8 : -3 - a, up ? -4 : -2); g.moveTo(3, -13); g.lineTo(up ? 7 : 3 + a, up ? -7 : -2); g.stroke();
    // mantello a coda di croma, prende il colore della nota
    const fl = Math.sin(this.t * 0.18) * 3 - Math.min(10, Math.abs(p.vx / FP) * 2.5);
    g.fillStyle = col; g.beginPath(); g.moveTo(-2, -31); g.quadraticCurveTo(-16, -28, -20 + fl, -12 - p.vy / FP); g.quadraticCurveTo(-10, -16, -4, -10); g.closePath(); g.fill(); g.lineWidth = 2; g.stroke();
    // corpo
    g.fillStyle = p.id ? '#8a8a8a' : DARK; g.beginPath(); g.roundRect(-8, -30, 16, 20, 7); g.fill(); g.stroke();
    // lo strumento si costruisce addosso, un pezzo alla volta
    if (sim.pieces.timpano) this.timpano(-9, -26, 0.8);
    if (sim.pieces.martelletto) this.pieceIcon('martelletto', -13, -36, 0.6);
    if (sim.pieces.mantice) this.pieceIcon('mantice', -14, -15, 0.5);
    // testa: una testa di nota inclinata
    g.save(); g.translate(1, -35); g.rotate(-0.25); g.fillStyle = WHITE; g.lineWidth = 2.5; g.beginPath(); g.ellipse(0, 0, 12, 9.5, 0, 0, 7); g.fill(); g.stroke(); g.restore();
    g.fillStyle = INK; const blink = this.t % 170 < 6; for (const ex of [3, 9]) g.fillRect(ex - 1, blink ? -35 : -38, 2.6, blink ? 1.5 : 5.5);
    // braccio e strumento appena abbozzato: un'ancia
    g.lineWidth = 4; g.beginPath(); g.moveTo(2, -25); g.lineTo(11, -HAND); g.stroke(); g.fillStyle = PALE; g.lineWidth = 2; g.beginPath(); g.rect(10, -HAND - 3, 9, 6); g.fill(); g.stroke();
    if (p.holding) {
      const k = noteForHold(p.hold); g.translate(14, -HAND); this.bladeShape(k, NOTES[k].blade - 8, p.pitch, p.onBeat);
    }
    g.restore();
  }

  private bladeShape(k: NoteKind, len: number, pitch: number, onBeat: boolean): void {
    const g = this.g, n = NOTES[k], c = hue(pitch, k), half = n.half * 0.62;
    g.beginPath(); g.moveTo(0, 0);
    const N = 22, amp = (u: number): number => half * Math.min(1, (1 - u) * 2.4) * (0.86 + 0.14 * Math.sin(u * 16 - this.t * 0.9));
    for (let i = 0; i <= N; i++) g.lineTo((i / N) * len, -amp(i / N));
    for (let i = N; i >= 0; i--) g.lineTo((i / N) * len, amp(i / N));
    g.closePath(); g.fillStyle = c; g.fill(); g.strokeStyle = INK; g.lineWidth = 2.5; g.stroke();
    g.strokeStyle = WHITE; g.lineWidth = onBeat ? 4 : 2; g.beginPath(); g.moveTo(4, 0); g.lineTo(len * 0.8, 0); g.stroke();
  }

  /** Notazione vera: la durata si legge dalla forma, non solo dal colore. */
  private noteShape(k: NoteKind, r: number, c: string): void {
    const g = this.g; g.strokeStyle = INK; g.lineWidth = 2.5; g.lineCap = 'round';
    if (k !== 'semibreve') { g.beginPath(); g.moveTo(r * 0.95, -1); g.lineTo(r * 0.95, -r * 3.2); g.stroke(); }
    if (k === 'semicroma') for (const o of [0, 0.8]) { g.beginPath(); g.moveTo(r * 0.95, -r * (3.2 - o)); g.quadraticCurveTo(r * 1.4, -r * (2.4 - o), r * 2, -r * (1.9 - o)); g.stroke(); }
    g.save(); g.rotate(-0.35); g.fillStyle = c; g.beginPath(); g.ellipse(0, 0, r * 1.15, r * 0.82, 0, 0, 7); g.fill(); g.stroke();
    if (k === 'minima' || k === 'semibreve') { g.fillStyle = WHITE; g.beginPath(); g.ellipse(0, 0, r * 0.7, r * 0.34, k === 'semibreve' ? 0.9 : 0, 0, 7); g.fill(); g.lineWidth = 1.5; g.stroke(); }
    g.restore();
  }

  private drawShots(sim: Sim): void {
    const g = this.g;
    for (const s of sim.shots) {
      const x = s.x / FP, y = s.y / FP + (s.from === 'mostro' ? 0 : Math.sin(this.t * 0.35) * 3), r = NOTES[s.kind].half;
      g.save(); g.translate(x, y);
      if (s.from === 'mostro') { g.fillStyle = INK; g.beginPath(); for (let k = 0; k < 16; k++) { const a = k * 0.3927 + this.t * 0.08, q = r * (k % 2 ? 1.2 : 1.8); g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); g.fill(); }
      this.noteShape(s.kind, r, s.from === 'mostro' ? WHITE : hue(s.pitch, s.kind));
      g.restore();
      if (s.from !== 'mostro' && this.t % 2 === 0) this.bits.push({ x: x - Math.sign(s.vx) * r, y: y + (Math.random() - 0.5) * r * 2, vx: 0, vy: 0.3, life: 22, max: 22, col: hue(s.pitch, s.kind), r: 2 + Math.random() * r * 0.25 });
    }
  }

  private drawBits(): void {
    const g = this.g;
    for (const b of this.bits) { b.x += b.vx; b.y += b.vy; b.vy += 0.12; b.vx *= 0.97; b.life--; g.globalAlpha = Math.min(1, b.life / (b.max * 0.5)); g.fillStyle = b.col; g.beginPath(); g.arc(b.x, b.y, b.r, 0, 7); g.fill(); }
    g.globalAlpha = 1; this.bits = this.bits.filter((b) => b.life > 0);
    for (const f of this.free) { f.y -= 1.3; f.x += Math.sin(f.life * 0.12) * 0.8; f.life--; g.save(); g.globalAlpha = Math.min(1, f.life / 40); g.translate(f.x, f.y); this.noteShape(f.kind, 11, f.col); g.restore(); }
    this.free = this.free.filter((f) => f.life > 0);
    g.textAlign = 'center'; g.font = 'italic 700 20px Georgia, serif';
    for (const l of this.labels) { l.y -= 0.7; l.life--; g.globalAlpha = Math.min(1, l.life / 20); g.lineWidth = 4; g.strokeStyle = WHITE; g.strokeText(l.text, l.x, l.y); g.fillStyle = INK; g.fillText(l.text, l.x, l.y); }
    g.globalAlpha = 1; this.labels = this.labels.filter((l) => l.life > 0);
  }

  // ------------------------------------------------------------ stato

  private drawHud(sim: Sim): void {
    const g = this.g;
    sim.players.forEach((p, i) => {
      const x = 16, y = 14 + i * 60, w = 176; g.globalAlpha = p.out ? 0.3 : 1;
      // battuta di 4/4: riserva di note e pause
      g.fillStyle = 'rgba(248,248,248,.9)'; g.fillRect(x, y, w, 18);
      const e = p.energy / ENERGY_MAX;
      g.fillStyle = p.holding ? hue(p.pitch, noteForHold(p.hold)) : p.resting > 0 ? MID : INK; g.fillRect(x, y, w * e, 18);
      g.strokeStyle = INK; g.lineWidth = 2; g.strokeRect(x, y, w, 18);
      for (let k = 1; k < 4; k++) { g.fillStyle = e > k / 4 ? WHITE : INK; g.fillRect(x + (w * k) / 4 - 0.75, y + 3, 1.5, 12); }
      // tempo corrente
      const b = Math.floor((sim.beat % BAR) / QUARTER), on = sim.beat % QUARTER < 6;
      g.fillStyle = INK; g.beginPath(); g.arc(x + (w * (b + 0.5)) / 4, y + 24, on ? 3.5 : 2, 0, 7); g.fill();
      if (sim.level.shuffle) { g.globalAlpha = 0.6; g.beginPath(); g.arc(x + (w * (b + 0.5 + OFFBEAT / QUARTER)) / 4, y + 24, Math.abs((sim.beat % QUARTER) - OFFBEAT) < 5 ? 3.5 : 1.5, 0, 7); g.fill(); g.globalAlpha = p.out ? 0.3 : 1; }
      // vita in quarti
      for (let k = 0; k < MAX_HEALTH; k++) {
        g.save(); g.translate(x + 9 + k * 18, y + 40); g.globalAlpha = k < p.health ? 1 : 0.22; g.scale(0.8, 0.8);
        g.fillStyle = INK; g.save(); g.rotate(-0.35); g.beginPath(); g.ellipse(0, 0, 6.5, 4.8, 0, 0, 7); g.fill(); g.restore(); g.fillRect(4.6, -17, 2, 17); g.restore();
      }
      g.globalAlpha = p.out ? 0.3 : 1; g.textAlign = 'left'; g.font = '700 14px system-ui, sans-serif'; g.fillStyle = INK; g.fillText(`×${p.lives}`, x + 86, y + 43);
      if (this.noRest > 0) this.noRest--;
      for (let k = 0; k < 2; k++) { g.globalAlpha = k < p.rests ? 1 : this.noRest % 10 > 5 ? 0.8 : 0.2; this.restIcon(x + 130 + k * 26, y + 37, 0.9); }
      g.globalAlpha = 1;
      if (p.resting > 0) { g.fillStyle = INK; g.fillRect(x, y - 6, (w * p.resting) / REST_TICKS, 4); }
    });
    g.globalAlpha = 1; g.textAlign = 'right'; g.fillStyle = INK;
    const rx = this.vw - (66 * this.canvas.width) / (this.canvas.clientWidth || 1) / this.scale; g.font = '700 17px system-ui, sans-serif'; if (!sim.level.gym) { g.fillText(sim.score.toLocaleString('it-IT'), rx, 27);
    g.font = '600 13px system-ui, sans-serif'; g.fillText(`colore ${Math.floor(sim.colour * 100)}%   spartito ${sim.frags}/${sim.level.frags.length}`, rx, 45); }
    const act = sim.arenas.findIndex((a) => a.phase === 'attiva');
    if (act >= 0) { const q = sim.arenas[act]!; g.font = '700 14px system-ui, sans-serif'; g.fillText(sim.level.arenas[act]!.boss ? `accordi ${q.done} di ${sim.level.arenas[act]!.need}` : `stanza ${Math.round((q.done / sim.level.arenas[act]!.need) * 100)}%`, rx, 65); }
  }

}
