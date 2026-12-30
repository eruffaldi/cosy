import { FP, QUARTER, TILE } from './const.ts';
import type { ArenaDef, Rect } from './level.ts';
import type { Sim } from './sim.ts';
import { REPLIES, type Monster, type NoteKind, type Player } from './types.ts';

/** I mostri finali: uno per titolo. La Cacofonia non ha ancora forma, gli altri prendono quella dello strumento. */
export type Form = 'cacofonia' | 'piano' | 'ottoni' | 'flauto' | 'organo' | 'riflesso' | 'metronomo' | 'tacet';
export type Formed = Exclude<Form, 'cacofonia'>;

/** Copia del Riflesso: quella vera segue il secondo giocatore, la falsa va nel tuo verso. */
export interface Twin { x: number; y: number; fake: boolean; gone: number }
export interface BossState {
  form: Formed; arena: ArenaDef;
  /** fase, tick nella fase, tick nel giro, giri compiuti */
  ph: number; k: number; u: number; n: number;
  /** bersagli annunciati, in px (centro) */
  marks: number[];
  /** tasto acceso, foro della testa e della coda */
  lit: number; hole: number; tail: number; moved: boolean;
  side: 1 | -1;
  twins: Twin[]; hist: { x: number; y: number }[];
  echo: number; lastNote: number;
  /** meta della camminata di Tacet */
  goal: number;
}
/** Zona pericolosa in px. `on` falso: è solo annunciata. */
export interface Hazard { r: Rect; on: boolean; look: 'martello' | 'soffio' | 'pezzo' | 'fischio' | 'polvere' | 'colonna' | 'asta' | 'onda' | 'coda'; q: number }

export const PIANO_KEYS = 7;
/** fori dell'Affanno, in tile dal bordo della stanza */
export const HOLES = [6, 12, 17, 22] as const;
export const ROD = 288;
export const PIVOT = 84;
/** Ciò che cade: avviso di 1,2 s, un colpo ogni due battiti (tre quarti dello Scordato, più fitti gli altri). */
export const DROP_WARN = 72;
const DROP = 12, KEY_GAP = QUARTER * 2, PIECE_GAP = 48, COLUMN = 26, COLUMN_WARN = 64;
/** corsa dell'asta: accelera a ogni punto */
const RUNS = [96, 80, 64, 48, 40];
/** quanto resta zittito un gregario dopo un accordo di Tacet */
export const HUSH = 600;

const smooth = (q: number): number => q * q * (3 - 2 * q);
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
export const hitsOf = (m: Monster): number => m.full - m.hp;
export const strikes = (m: Monster): number => 3 + Math.min(2, hitsOf(m));

/** martelli dello Scordato: 2, poi 3, poi 4 */
export const hammers = (m: Monster): number => 2 + Math.min(2, hitsOf(m));

export function phases(m: Monster): readonly number[] {
  switch (m.boss!.form) {
    case 'piano': return [DROP_WARN, hammers(m) * KEY_GAP, 128, 192];
    case 'ottoni': return [32, 160, 48, 96, 64];
    case 'flauto': return [64, 32, 64, 112, 48];
    case 'organo': return [COLUMN_WARN, strikes(m) * QUARTER, 160, 32];
    case 'riflesso': return [256];
    case 'metronomo': return [RUNS[Math.min(4, hitsOf(m))]!, 96];
    case 'tacet': return [96, 32, 96, 160];
  }
}
/** centro della stanza e pavimento, px */
const mid = (b: BossState): number => (b.arena.area.l + b.arena.area.r) / 2;
export const roomX = (b: BossState, dx: number): number => b.arena.area.l + (dx - 1) * TILE;
export const keyX = (b: BossState, k: number): number => roomX(b, 5 + k * 2);
export const holeX = (b: BossState, i: number): number => roomX(b, HOLES[i]! + 1.5);

export function newBoss(form: Formed, arena: ArenaDef): BossState {
  return { form, arena, ph: 0, k: 0, u: 0, n: 0, marks: [], lit: 0, hole: 2, tail: -1, moved: false, side: 1, twins: [], hist: [], echo: 0, lastNote: 0, goal: 0 };
}
export const startX = (form: Form, a: ArenaDef): number => {
  const at = (dx: number): number => a.area.l + (dx - 1) * TILE;
  switch (form) {
    case 'piano': case 'ottoni': case 'organo': return at(23);
    case 'flauto': return at(HOLES[2] + 1.5);
    case 'riflesso': return at(24);
    case 'metronomo': return at(19);
    case 'tacet': return at(20);
    default: return a.area.r - 170;
  }
};

/** quanto è fuori dal foro, 0..1 */
export function rise(b: BossState): number {
  return b.ph === 0 ? 0 : b.ph === 1 ? smooth(b.k / 32) : b.ph === 4 ? 1 - smooth(b.k / 48) : 1;
}
/** Asta del metronomo: verso dal perno alla punta, senza trigonometria. */
export function rod(m: Monster): { x: number; y: number } {
  const b = m.boss!, run = phases(m)[0]!, q = b.ph === 0 ? smooth(clamp(b.k / run, 0, 1)) : 1, dir = b.ph === 0 ? -b.side + 2 * b.side * q : b.side;
  const t = dir * (dir > 0 ? 0.95 : 1.28); // a destra c'è il muro: si ferma prima
  return { x: (2 * t) / (1 + t * t), y: -(1 - t * t) / (1 + t * t) };
}
/** quanto è scesa la massa lungo l'asta */
export const weightAt = (m: Monster): number => 1 - 0.08 * Math.min(4, hitsOf(m));
export function weight(m: Monster): { x: number; y: number } { const d = rod(m), w = ROD * weightAt(m); return { x: m.x / FP + d.x * w, y: m.y / FP - PIVOT + d.y * w }; }

/** Altezza chiesta dal Ripieno: 0 terra, 1 prima mensola, 2 seconda. */
export const litLevel = (m: Monster): number => [1, 0, 2][hitsOf(m) % 3]!;
export const LEVEL_Y = [22, 118, 214] as const;

/** Corpo del mostro in px: ciò che si colpisce e ciò che fa male a toccarlo. */
export function body(m: Monster): Rect {
  const x = m.x / FP, y = m.y / FP, box = (w: number, h: number): Rect => ({ l: x - w / 2, r: x + w / 2, t: y - h, b: y });
  if (!m.boss) return box(110, m.form === 'organo' ? 200 : 150);
  switch (m.boss.form) {
    case 'piano': return box(230, 170);
    case 'ottoni': return box(200, 205);
    case 'flauto': { const h = 215 * rise(m.boss); return h < 4 ? { l: x, r: x, t: y, b: y } : box(76, h); }
    case 'organo': return box(200, 245);
    case 'riflesso': return box(32, 54);
    case 'metronomo': return box(112, 205);
    case 'tacet': return box(124, 200);
  }
}
/** punto da cui il corpo si vede colpito, e verso cui rispondono i gregari */
export function heart(m: Monster): { x: number; y: number } {
  const x = m.x / FP, y = m.y / FP;
  if (!m.boss) return { x, y: y - 75 };
  switch (m.boss.form) {
    case 'organo': return { x, y: y - LEVEL_Y[litLevel(m)]! };
    case 'riflesso': return { x, y: y - 26 };
    case 'metronomo': return { x, y: y - 50 };
    case 'flauto': return { x, y: y - 110 };
    default: return { x, y: y - 90 };
  }
}

/** tick di apertura rimasti, 0 se adesso l'accordo non passa */
export function openFor(s: Sim, m: Monster): number {
  if (m.stun > 0 || m.born > 0) return 0;
  const b = m.boss;
  if (!b) return 999;
  const left = phases(m)[b.ph]! - b.k;
  switch (b.form) {
    case 'piano': return b.ph === 3 ? left : 0;
    case 'ottoni': return b.ph === 1 ? left : 0;
    case 'flauto': return b.ph === 3 ? left : 0;
    case 'organo': return b.ph === 2 ? left : 0;
    case 'riflesso': return s.fallsStop();
    case 'metronomo': return b.ph === 1 ? left : 0;
    case 'tacet': return b.ph === 3 && s.coloured(m) ? left : 0;
  }
}

/** Metronomo e Affanno sentono la prima voce anche poco prima di aprirsi: l'accordo si chiude poi a cassa aperta. */
export function soonOpen(m: Monster): boolean {
  const b = m.boss;
  if (!b || m.stun > 0) return false;
  const left = phases(m)[b.ph]! - b.k;
  return left <= 40 && ((b.form === 'metronomo' && b.ph === 0) || (b.form === 'flauto' && b.ph === 2));
}

/** Ciò che cade a tempo: annunciato un battito prima, `j`-esimo colpo al tick `DROP_WARN + j * gap`. */
function drops(b: BossState, u: number, gap: number, n: number, w: number, look: Hazard['look'], out: Hazard[]): void {
  const floor = b.arena.floor, top = b.arena.area.t;
  for (let j = 0; j < n; j++) {
    const k = u - DROP_WARN - j * gap, x = b.marks[j];
    if (x === undefined || k < -DROP_WARN || k >= DROP) continue;
    out.push({ r: { l: x - w / 2, r: x + w / 2, t: top, b: floor + 8 }, on: k >= 0, look, q: k < 0 ? 1 + k / DROP_WARN : k / DROP });
  }
}
function columns(b: BossState, u: number, n: number, out: Hazard[]): void {
  for (let j = 0; j < n; j++) {
    const k = u - COLUMN_WARN - j * QUARTER, x = b.marks[j];
    if (x === undefined || k < -COLUMN_WARN || k >= COLUMN) continue;
    out.push({ r: { l: x - 21, r: x + 21, t: b.arena.area.t, b: b.arena.floor + 4 }, on: k >= 0, look: 'colonna', q: k < 0 ? 1 + k / COLUMN_WARN : k / COLUMN });
  }
}

/** Tutto ciò che in questo tick fa male, o sta per farlo. */
export function hazards(m: Monster): Hazard[] {
  const b = m.boss, out: Hazard[] = [];
  if (!b || m.stun > 0 || m.born > 0) return out;
  const a = b.arena.area, floor = b.arena.floor, x = m.x / FP, hits = hitsOf(m);
  const blow = (low: boolean, on: boolean, q: number, l = a.l, r = x - 60): void => { out.push({ r: { l, r, t: floor - (low ? 72 : 206), b: floor - (low ? 0 : 84) }, on, look: 'soffio', q }); };
  switch (b.form) {
    case 'piano': if (b.ph < 2) drops(b, b.u, KEY_GAP, hammers(m), 58, 'martello', out); break;
    case 'ottoni': {
      const bell = hits < 3 ? hits : b.n % 3, trem = b.ph === 2, on = b.ph === 3;
      if (!trem && !on) break;
      if (bell < 2) blow(bell === 0, on, trem ? b.k / 48 : b.k / 96); else drops(b, trem ? b.k : 48 + b.k, PIECE_GAP, 2, 46, 'pezzo', out);
      break;
    }
    case 'flauto': {
      const hx = holeX(b, b.hole);
      if (b.ph === 0) out.push({ r: { l: hx - 48, r: hx + 48, t: floor - 40, b: floor + 8 }, on: false, look: 'polvere', q: b.k / 64 });
      if (b.ph === 1 || b.ph === 2) for (const y of [92, 142]) out.push({ r: { l: a.l, r: a.r, t: floor - y - 12, b: floor - y + 12 }, on: b.ph === 2, look: 'fischio', q: b.ph === 1 ? b.k / 32 : b.k / 64 });
      if (b.tail >= 0) {
        const tx = holeX(b, b.tail), h = 150 * rise(b);
        out.push(b.ph === 0 ? { r: { l: tx - 48, r: tx + 48, t: floor - 40, b: floor + 8 }, on: false, look: 'polvere', q: b.k / 64 } : { r: { l: tx - 20, r: tx + 20, t: floor - h, b: floor }, on: h > 8, look: 'coda', q: rise(b) });
      }
      break;
    }
    case 'organo': if (b.ph < 2) columns(b, b.u, strikes(m), out); break;
    case 'metronomo': {
      const w = weight(m), d = rod(m), py = m.y / FP - PIVOT;
      if (b.ph === 0) {
        for (let i = 2; i <= 9; i++) { const q = (ROD * weightAt(m) * i) / 10, X = x + d.x * q, Y = py + d.y * q; out.push({ r: { l: X - 9, r: X + 9, t: Y - 9, b: Y + 9 }, on: true, look: 'asta', q: i / 10 }); }
        out.push({ r: { l: w.x - 24, r: w.x + 24, t: w.y - 16, b: w.y + 20 }, on: true, look: 'asta', q: 1 });
      } else {
        const tip = x + d.x * ROD, X = tip + b.side * (20 + b.k * 4);
        if (X > a.l + 10 && X < a.r - 10) out.push({ r: { l: X - 13, r: X + 13, t: floor - 26, b: floor }, on: true, look: 'onda', q: b.k / 96 });
      }
      break;
    }
    case 'tacet': {
      const g = b.n % 4, u = b.ph === 1 ? b.k : b.ph === 2 ? 32 + b.k : -1;
      if (u < 0) break;
      if (g === 0) drops(b, u, PIECE_GAP, 2, 58, 'martello', out);
      else if (g === 1) { for (const side of [-1, 1]) blow(true, u >= 32, u < 32 ? u / 32 : (u - 32) / 96, side < 0 ? a.l : x + 62, side < 0 ? x - 62 : a.r); }
      else if (g === 2) columns(b, u, 2, out);
      break;
    }
    case 'riflesso': break;
  }
  return out;
}

/** l'accordo chiesto adesso: sempre uno che chi c'è sa suonare */
export function askNow(s: Sim, m: Monster): NoteKind[] | null {
  const B: NoteKind = 'semicroma', M: NoteKind = 'semiminima';
  if (!m.asks) return null;
  const asks = m.boss?.form === 'tacet' ? (hitsOf(m) === 0 ? [[B, M]] : hitsOf(m) === 1 ? [[M, M]] : hitsOf(m) === 2 ? [[B, B]] : [[M, B]]) : m.asks;
  const want = asks[hitsOf(m) % asks.length]!;
  if (!m.boss) return want;
  const can = (k: NoteKind): boolean => s.companions.some((c) => REPLIES[c.kind] === k && c.mute === 0);
  const ok = (q: NoteKind[]): boolean => s.players.length > 1 || q.some((k, i) => can(k) && (q[1 - i] !== undefined));
  return [want, [B, B], [M, M], [M, B]].find(ok) ?? null;
}

const target = (s: Sim, m: Monster): Player | undefined => {
  const p = s.players.filter((q) => s.active(q)); return p.sort((a, b) => Math.abs(a.x - m.x) - Math.abs(b.x - m.x))[0];
};

/** un nuovo giro: chi si accende, da dove esce, dove cadono le colonne */
function begin(s: Sim, m: Monster): void {
  const b = m.boss!, p = target(s, m), x = p ? p.x / FP : mid(b);
  b.ph = 0; b.k = 0; b.u = 0; b.marks = []; b.moved = false;
  switch (b.form) {
    case 'piano': { const on = Math.floor((x - roomX(b, 4)) / 64); b.lit = (b.n * 3 + 5) % PIANO_KEYS; if (b.lit === on) b.lit = (b.lit + 2) % PIANO_KEYS; break; }
    case 'flauto': {
      // esce vicino, mai due volte di fila dallo stesso foro; la coda non sta mai fra te e la testa
      const near = HOLES.map((_, i) => i).filter((i) => i !== b.hole).sort((i, j) => Math.abs(holeX(b, i) - x) - Math.abs(holeX(b, j) - x));
      b.hole = near[0]!; m.x = Math.round(holeX(b, b.hole) * FP);
      const hx = holeX(b, b.hole), side = Math.sign(hx - x) || 1;
      const far = HOLES.map((_, i) => i).filter((i) => i !== b.hole && ((holeX(b, i) - hx) * side > 0 || (x - holeX(b, i)) * side > 0)).sort((i, j) => Math.abs(holeX(b, j) - x) - Math.abs(holeX(b, i) - x));
      b.tail = hitsOf(m) > 0 ? far[0] ?? -1 : -1;
      break;
    }
    case 'organo': scale(b, x, strikes(m), 3, 18); break;
    case 'metronomo': b.side = b.side === 1 ? -1 : 1; break;
    case 'tacet': b.goal = x < m.x / FP ? clamp(x + 230, roomX(b, 5), roomX(b, 23)) : clamp(x - 230, roomX(b, 5), roomX(b, 23)); break;
    default: break;
  }
}
/** colonne in fila come una scala, una sul giocatore, almeno tre passi liberi fra l'una e l'altra */
function scale(b: BossState, x: number, n: number, from: number, to: number): void {
  const gap = ((to - from) * TILE) / (n - 1), l = roomX(b, from), off = clamp(((x - l) % gap + gap) % gap, 0, gap);
  b.marks = Array.from({ length: n }, (_, j) => { const v = l - (off > gap / 2 ? gap - off : -off) + j * gap; return clamp(v, roomX(b, 1.8), roomX(b, 26)); });
  if (b.n % 2) b.marks.reverse();
}

export function stepBoss(s: Sim, m: Monster): void {
  const b = m.boss!, a = b.arena.area;
  if (b.form === 'riflesso') { mirror(s, m); if (m.stun > 0) m.stun--; return; }
  if (m.stun > 0) { if (--m.stun === 0) { b.n++; begin(s, m); } return; }
  if (b.u === 0 && b.k === 0 && b.n === 0 && b.ph === 0) { b.n = 1; begin(s, m); if (b.form === 'metronomo') b.side = -1; }
  const p = target(s, m), px = p ? p.x / FP : mid(b);
  m.face = px < m.x / FP ? -1 : 1;
  // i colpi a tempo scelgono il bersaglio quando si annunciano
  const told = (): void => { s.events.push({ t: 'boss', form: b.form, cue: 'mira' }); };
  const aim = (u: number, n: number, w: number): void => { const j = u / PIECE_GAP; if (Number.isInteger(j) && j >= 0 && j < n) { b.marks[j] = clamp(px + (j % 2) * (b.n % 2 ? 40 : -40), a.l + w, a.r - w); told(); } };
  switch (b.form) {
    case 'piano':
      if (b.u % KEY_GAP === 0 && b.u / KEY_GAP < hammers(m) && b.ph < 2) {
        const j = b.u / KEY_GAP, on = clamp(Math.floor((px - roomX(b, 4)) / 64), 0, PIANO_KEYS - 1);
        let k = j % 2 === 0 ? on : (on + (b.n + j) % 3 + 1) % PIANO_KEYS;
        if (k === b.lit) k = (k + 1) % PIANO_KEYS;
        b.marks[j] = keyX(b, k); told();
      }
      if (b.ph === 2) {
        // all'ultimo accordo il tasto scappa una volta
        const close = Math.abs(px - keyX(b, b.lit)) < 74;
        if (m.hp === 1 && !b.moved && close && b.k < 90) { b.moved = true; b.lit = (b.lit + (b.lit < 3 ? 3 : -3) + PIANO_KEYS) % PIANO_KEYS; } else if (s.players.some((q) => s.active(q) && q.ground === 'tasto' && Math.abs(q.x / FP - keyX(b, b.lit)) < 32)) { b.ph = 3; b.k = 0; s.events.push({ t: 'boss', form: b.form, cue: 'apre' }); return; }
      }
      break;
    case 'ottoni':
      if (b.ph === 2 || b.ph === 3) aim(b.ph === 2 ? b.k : 48 + b.k, 2, 30);
      break;
    case 'tacet':
      if (b.ph === 0) { m.x += Math.round(clamp(b.goal - m.x / FP, -2.2, 2.2) * FP); s.erase(m.x / FP, 96); }
      if ((b.ph === 1 || b.ph === 2) && b.n % 4 === 0) aim(b.ph === 1 ? b.k : 32 + b.k, 2, 30);
      if (b.ph === 1 && b.k === 0 && b.n % 4 === 2) scale(b, px, 2, 5, 23);
      if (b.ph === 2 && b.n % 4 === 3 && b.k % 40 === 0) s.blackNote(m.x / FP, m.y / FP - 22, m.face);
      break;
    default: break;
  }
  b.u++; b.k++;
  // un suono per ogni colpo, nel tick in cui cade
  const beatAt = (u: number, from: number, n: number, cue: string, gap = QUARTER): void => { const j = (u - from) / gap; if (Number.isInteger(j) && j >= 0 && j < n) s.events.push({ t: 'boss', form: b.form, cue, n: j }); };
  if (b.form === 'piano') beatAt(b.u, DROP_WARN, hammers(m), 'martello', KEY_GAP);
  if (b.form === 'organo') beatAt(b.u, COLUMN_WARN, strikes(m), 'colonna');
  if (b.form === 'ottoni' && b.ph === 3 && (hitsOf(m) < 3 ? hitsOf(m) : b.n % 3) === 2) beatAt(48 + b.k, DROP_WARN, 2, 'pezzo', PIECE_GAP);
  if (b.form === 'tacet' && b.ph > 0 && b.ph < 3) { const u = b.ph === 1 ? b.k : 32 + b.k; if (b.n % 4 === 0) beatAt(u, DROP_WARN, 2, 'martello', PIECE_GAP); if (b.n % 4 === 2) beatAt(u, COLUMN_WARN, 2, 'colonna'); if (b.n % 4 === 1) beatAt(u, 32, 1, 'soffia'); }
  const d = phases(m);
  if (b.k < d[b.ph]!) return;
  b.k = 0; b.ph++;
  if (b.ph >= d.length) { b.n++; begin(s, m); return; }
  const cue = { piano: ['', '', 'aspetta', 'apre'], ottoni: ['', 'inspira', 'trema', 'soffia', ''], flauto: ['', 'esce', 'fischia', 'inspira', 'rientra'], organo: ['', 'colonne', 'apre', ''], metronomo: ['', 'batte'], tacet: ['', 'gesto', 'colpo', 'apre'], riflesso: [''] }[b.form][b.ph];
  if (cue) s.events.push({ t: 'boss', form: b.form, cue });
}

const LAG = 8;
/** Il Riflesso: specchio di chi gli sta davanti, con un ottavo di secondo di ritardo, e la sua nota indietro. */
function mirror(s: Sim, m: Monster): void {
  const b = m.boss!, c = mid(b), a = b.arena.area, floor = b.arena.floor, p = s.players.find((q) => s.active(q));
  if (s.fallsStop() === 106) s.events.push({ t: 'boss', form: b.form, cue: 'apre' });
  if (p) { b.hist.push({ x: p.x / FP, y: p.y / FP }); if (b.hist.length > LAG) b.hist.shift(); }
  const at = b.hist[0];
  const want = (s.players.length > 1 ? 1 : 0) + (hitsOf(m) >= 2 ? 1 : 0);
  while (b.twins.length < want) b.twins.push({ x: c + 260, y: floor, fake: s.players.length < 2 || b.twins.length > 0, gone: 60 });
  if (at) { m.x = Math.round(clamp(2 * c - at.x, a.l + 20, a.r - 20) * FP); m.y = Math.round(Math.min(floor, at.y) * FP); m.face = at.x < m.x / FP ? -1 : 1; }
  const second = s.players[1];
  for (const t of b.twins) {
    if (t.gone > 0) t.gone--;
    if (t.fake && at) { const half = (a.r - a.l) / 2; t.x = clamp(at.x + (at.x < c ? half : -half), a.l + 20, a.r - 20); t.y = Math.min(floor, at.y); }
    else if (!t.fake && second && s.active(second)) { t.x = clamp(2 * c - second.x / FP, a.l + 20, a.r - 20); t.y = Math.min(floor, second.y / FP); }
  }
  // la nota torna un battito dopo, una per volta
  const mine = s.shots.filter((q) => q.from === 'giocatore').reverse()[0];
  if (mine && mine.noteId !== b.lastNote) { b.lastNote = mine.noteId; if (b.echo === 0 && !s.shots.some((q) => q.from === 'mostro')) b.echo = QUARTER; }
  if (b.echo > 0 && --b.echo === 0 && m.stun === 0) s.blackNote(m.x / FP + m.face * 18, m.y / FP - 22, m.face);
}
export const twinRect = (t: Twin): Rect => ({ l: t.x - 16, r: t.x + 16, t: t.y - 54, b: t.y });
