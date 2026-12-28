import { CELL, FP, TILE } from './const.ts';
import type { CompanionKind, MonsterKind, Piece, Vec } from './types.ts';

/** 0 vuoto, 1 pieno, 2 passerella (solida solo dall'alto) */
export type Tile = 0 | 1 | 2;
export interface DrumDef { x: number; y: number; w: number; h: number; kind: 'cassa' | 'rullante' }
export interface StringDef { x1: number; y1: number; x2: number; y2: number }
export interface HornDef { x: number; y: number; dir: 'giu' | 'sinistra' | 'su'; reach: number; width: number; offset: number }
export interface MonsterDef { kind: MonsterKind; x: number; y: number; min: number; max: number; phase: number; perch?: number; again?: boolean }
/** Tasti: altalena (giù quello premuto, su gli altri), tempo (alternati sul ritmo), ascensore (sale se premuto, dopo l'arena). */
export interface KeysDef { mode: 'altalena' | 'tempo' | 'ascensore'; x: number; y: number; n: number; w: number; h: number; travel: number; arena?: number }
export interface Rect { l: number; t: number; r: number; b: number }
export interface ArenaDef {
  /** area da riempire, px */
  area: Rect; need: number; waves: MonsterKind[]; atOnce: number; spawns: Vec[]; floor: number;
  boss?: { voices: number; hp: number };
  reward?: CompanionKind;
  /** porte chiuse durante l'arena, e porta d'uscita chiusa finché non è piena */
  doors: Rect[]; exits: Rect[]; cp: number;
}
export interface Checkpoint { x: number; y: number; name: string }
export interface Sign { x: number; y: number; text: string }
export type Giant = 'timpano' | 'rullante' | 'tromba' | 'violoncello' | 'canne' | 'pianoforte';
/** percorso del bot, usato da test e demo */
export type How = 'cammina' | 'salta' | 'ritmo' | 'plana' | 'soffio' | 'attendi';
export interface Way { x: number; y: number; how: How; cp: number }

export interface Level {
  name: string; theme: string; w: number; h: number; tiles: Uint8Array;
  drums: DrumDef[]; strings: StringDef[]; horns: HornDef[]; keys: KeysDef[]; monsters: MonsterDef[]; arenas: ArenaDef[];
  checkpoints: Checkpoint[]; fermate: Vec[]; rests: Vec[];
  piece: Vec & { kind: Piece; cp: number }; exit: Vec;
  start: { pieces: Piece[]; companions: CompanionKind[] };
  signs: Sign[]; giants: { kind: Giant; x: number; y: number; s: number }[];
  /** asse del pentagramma: binario della camera, direzione arbitraria */
  rail: Vec[];
  route: Way[];
  /** palestra: niente fine, rumori che ricompaiono, aiuti attivabili */
  gym?: true;
}

const T = TILE;

export function tileAt(l: Level, tx: number, ty: number): Tile {
  if (tx < 0 || tx >= l.w) return 1;
  if (ty < 0 || ty >= l.h) return 0;
  return l.tiles[ty * l.w + tx] as Tile;
}

/** y della corda (FP) alla x data (FP) */
export function stringY(s: StringDef, x: number): number {
  const x1 = s.x1 * FP, x2 = s.x2 * FP, y1 = s.y1 * FP, y2 = s.y2 * FP;
  return y1 + Math.trunc(((y2 - y1) * (x - x1)) / (x2 - x1));
}

/** celle da colorare: bordo superiore calpestabile dei tile */
export function surfaceCells(l: Level): Uint8Array {
  const cw = (l.w * T) / CELL, ch = (l.h * T) / CELL;
  const out = new Uint8Array(cw * ch);
  for (let ty = 1; ty < l.h; ty++) for (let tx = 0; tx < l.w; tx++) {
    if (tileAt(l, tx, ty) === 0 || tileAt(l, tx, ty - 1) !== 0) continue;
    out[ty * 2 * cw + tx * 2] = 1;
    out[ty * 2 * cw + tx * 2 + 1] = 1;
  }
  return out;
}

const W = 340, H = 110, DEPTH = 10;

/** Penna: disegna lo schema avanzando. Ogni elemento è relativo al punto corrente, in tile. */
class Pen {
  x = 0; y: number;
  private readonly tiles = new Uint8Array(W * H);
  private readonly l: Omit<Level, 'w' | 'h' | 'tiles' | 'name' | 'theme' | 'start' | 'piece' | 'exit'> = {
    drums: [], strings: [], horns: [], keys: [], monsters: [], arenas: [], checkpoints: [], fermate: [], rests: [], signs: [], giants: [], rail: [], route: [],
  };
  private pc: Level['piece'] | null = null;
  constructor(y: number) { this.y = y; }

  private p(dx: number, dy: number): Vec { return { x: (this.x + dx) * T, y: (this.y + dy) * T }; }
  private railTo(dx: number, dy = -3): void {
    const q = this.p(dx, dy), a = this.l.rail[this.l.rail.length - 1];
    if (!a || Math.abs(a.x - q.x) + Math.abs(a.y - q.y) > 40) this.l.rail.push(q);
  }
  fill(dx0: number, dy0: number, dx1: number, dy1: number, v: Tile = 1): this {
    for (let y = this.y + dy0; y <= this.y + dy1; y++) for (let x = this.x + dx0; x <= this.x + dx1; x++) if (x >= 0 && x < W && y >= 0 && y < H) this.tiles[y * W + x] = v;
    return this;
  }
  ledge(dx0: number, dx1: number, dy: number): this { return this.fill(dx0, dy, dx1, dy, 2); }
  ground(n: number): this { this.railTo(Math.min(2, n / 2)); this.fill(0, 0, n - 1, DEPTH - 1); this.x += n; this.railTo(-Math.min(2, n / 2)); return this; }
  gap(n: number): this { this.x += n; return this; }
  up(n: number): this { this.y -= n; return this; }
  down(n: number): this { this.y += n; return this; }
  rail(dx: number, dy: number): this { this.railTo(dx, dy); return this; }
  cp(name: string, dx: number, dy = 0): this { this.l.checkpoints.push({ ...this.p(dx, dy), name }); return this.way(dx, dy); }
  way(dx: number, dy = 0, how: How = 'cammina'): this { this.l.route.push({ ...this.p(dx, dy), how, cp: this.l.checkpoints.length - 1 }); return this; }
  sign(dx: number, dy: number, text: string): this { this.l.signs.push({ ...this.p(dx, dy), text }); return this; }
  giant(kind: Giant, dx: number, dy: number, s: number): this { this.l.giants.push({ kind, ...this.p(dx, dy), s }); return this; }
  fermata(dx: number, dy = 0): this { this.l.fermate.push(this.p(dx, dy)); return this; }
  rest(dx: number, dy = 0): this { this.l.rests.push(this.p(dx, dy)); return this; }
  mon(kind: MonsterKind, dx: number, dy = 0, o: { min?: number; max?: number; phase?: number; perch?: number; again?: boolean } = {}): this {
    this.l.monsters.push({
      kind, ...this.p(dx, dy), min: (this.x + (o.min ?? dx)) * T, max: (this.x + (o.max ?? dx)) * T, phase: o.phase ?? 0,
      ...(o.perch === undefined ? {} : { perch: o.perch }), ...(o.again ? { again: true } : {}),
    });
    return this;
  }
  drum(kind: DrumDef['kind'], dx: number, dy: number, w: number, h: number): this { this.l.drums.push({ ...this.p(dx, dy), w: w * T, h: h * T, kind }); return this; }
  horn(dir: HornDef['dir'], dx: number, dy: number, reach: number, offset = 0, width = 52): this { this.l.horns.push({ ...this.p(dx, dy), dir, reach: reach * T, width, offset }); return this; }
  keys(mode: KeysDef['mode'], n: number, w: number, travel: number, o: { dx?: number; dy?: number; h?: number; arena?: number } = {}): this {
    this.l.keys.push({ mode, ...this.p(o.dx ?? 0, o.dy ?? 0), n, w: w * T, h: (o.h ?? DEPTH) * T, travel, ...(o.arena === undefined ? {} : { arena: o.arena }) });
    return this;
  }
  /** corda dal punto corrente, che avanza alla sua fine */
  string(dx: number, dy: number): this {
    const a = this.p(0, 0), b = this.p(dx, dy);
    this.l.strings.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
    this.x += dx; this.y += dy; return this;
  }
  piece(kind: Piece, dx: number, dy = 0): this { this.pc = { kind, ...this.p(dx, dy), cp: this.l.checkpoints.length - 1 }; return this; }
  get strings(): number { return this.l.strings.length; }
  get arenas(): number { return this.l.arenas.length; }

  /** Stanza silenziosa di 28 tile. `closed`: a destra c'è un muro, si esce dall'alto. */
  arena(name: string, o: { need: number; waves: MonsterKind[]; atOnce: number; boss?: ArenaDef['boss']; reward?: CompanionKind; closed?: boolean }): this {
    const h = 11, r = (dx0: number, dy0: number, dx1: number, dy1: number): Rect => { const a = this.p(dx0, dy0), b = this.p(dx1, dy1); return { l: a.x, t: a.y, r: b.x, b: b.y }; };
    this.cp(name, 3);
    this.l.arenas.push({
      area: r(1, -h, 27, 0.5), need: o.need, waves: o.waves, atOnce: o.atOnce, floor: this.y * T,
      spawns: [this.p(21, 0), this.p(9, 0), this.p(16, 0), this.p(24, 0), this.p(6, 0)],
      doors: [r(0, -h, 1, 0)], exits: o.closed ? [] : [r(27, -h, 28, 0)], cp: this.l.checkpoints.length - 1,
      ...(o.boss ? { boss: o.boss } : {}), ...(o.reward ? { reward: o.reward } : {}),
    });
    this.way(14, 0, 'attendi');
    if (!o.closed) return this.ground(28);
    this.railTo(2); this.fill(0, 0, 27, DEPTH - 1); this.x += 27; this.railTo(-3); return this;
  }

  done(name: string, theme: string, start: Level['start']): Level {
    this.way(-3); // doppia stanghetta
    const exit = this.p(-3, 0), w = this.x;
    let h = 0;
    for (let i = 0; i < W * H; i++) if (this.tiles[i]) h = Math.floor(i / W) + 1;
    const tiles = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) tiles.set(this.tiles.subarray(y * W, y * W + w), y * w);
    if (!this.pc) throw new Error(`${name}: manca il pezzo`);
    return { ...this.l, name, theme, start, w, h, tiles, piece: this.pc, exit };
  }
}

/** 1. Percussioni: le regole di base, il tamburino, il doppio salto. */
export function ouverture(): Level {
  const p = new Pen(60);
  p.cp('Inizio', 2.5).sign(6, -4.4, 'Tieni premuto NOTA: più dura, più taglia').mon('crepitio', 11, 0, { min: 9, max: 13 }).ground(14)
    .up(2).giant('timpano', 2, -4, 1.5).ground(4).down(2).ground(3).gap(3)
    .giant('rullante', 12, -6, 1.4).sign(8, -5, 'Ronzio: colpiscilo quando si assottiglia').mon('ronzio', 9, 0, { min: 5, max: 14 }).ledge(12, 16, -3).fermata(14, -3).cp('Grancassa', 16.5).ground(18)
    .sign(1.4, -4.6, 'Premi SALTO mentre tocchi la pelle').drum('cassa', 0, 1, 6, 8).gap(6).up(6)
    .cp('Larsen', 2).giant('timpano', 5, -3, 1.9).sign(6, -5.2, 'Larsen: assorbe una nota. Una di durata diversa, subito dopo, lo satura').mon('larsen', 8.5, -0.7).ground(12)
    .drum('rullante', 1, 1, 4, 2.5).gap(6)
    .rest(2.5).sign(4, -4.4, 'PAUSA: ferma il mondo per una battuta. Si usa una volta').mon('ronzio', 7, 0, { min: 5, max: 8, phase: 64 }).ground(10)
    .drum('cassa', 0, 2, 9, 7).mon('larsen', 4.5, -3.4, { phase: 30 }).gap(9)
    .cp('Rumore bianco', 2).giant('rullante', 8, -4, 1.8).sign(1.2, -5, 'Rumore bianco: solo una semibreve lo copre').fill(5, -14, 17, -4).mon('bianco', 13, 0, { min: 7, max: 17 }).fermata(18.5).ground(20)
    .giant('timpano', 14, -5, 2.4).sign(14, -5.8, 'Troppo silenzio: ogni rumore intonato riempie un pezzo della stanza')
    .ledge(6, 9, -3).ledge(18, 21, -3)
    .arena('Il silenzio', { need: 6, waves: ['crepitio', 'crepitio', 'fischio', 'crepitio', 'ronzio', 'fischio'], atOnce: 2, reward: 'tamburino' });
  // torre: il pezzo, poi mensole a 4 tile
  p.cp('La torre', 1.5).giant('timpano', 8, -11, 2).fill(0, -24, 0, -6).ledge(9, 13, -3).ledge(1, 7, -7).ledge(8, 13, -11).fill(14, -15, 15, 0)
    .way(10).way(11.5, -3, 'salta').piece('timpano', 11.5, -3).way(9.6, -3).way(5.5, -7, 'salta').mon('larsen', 11.6, -6.6)
    .way(6.6, -7).way(9.6, -11, 'salta').way(12.8, -11).sign(6.5, -9.2, 'Timpano: salta di nuovo in aria').sign(5, -4.2, 'Lui risponde alle note brevi, un tempo dopo').ground(14);
  p.up(15).rail(-7, 4).way(1.5, 0, 'salta').rest(5).sign(6, -5, 'Serve un accordo: due voci insieme. Suona breve, a tempo col tamburino').ground(10)
    .giant('rullante', 14, -5, 2.6).ledge(5, 8, -3).ledge(20, 23, -3)
    .arena('Cacofonia', { need: 3, waves: ['crepitio'], atOnce: 1, boss: { voices: 2, hp: 3 } }).ground(9);
  return p.done('Ouverture', 'Percussioni', { pieces: [], companions: [] });
}

/** 2. Pianoforte: tasti che si alzano e si abbassano, il violino, il rimbalzo sui rumori. */
export function ottantotto(): Level {
  const p = new Pen(70);
  p.cp('Inizio', 2.5).giant('pianoforte', 10, -5, 2.2).mon('crepitio', 7, 0, { min: 5, max: 9 }).ground(10)
    .sign(6, -5, 'Salta da un tasto all’altro, a tempo').keys('tempo', 6, 2, 4 * T);
  for (let i = 0; i < 6; i++) p.way(i * 2 + 1, 0, 'ritmo');
  p.gap(12).way(1.5, 0, 'salta').sign(5, -5.6, 'Fischio: troppo acuto per le note lunghe, usa quelle brevi').mon('fischio', 6, -4, { min: 1, max: 11 }).cp('Altalena', 10).ground(12)
    .sign(3, -5.4, 'Un tasto giù, gli altri su').keys('altalena', 4, 2, 60).way(1, 0, 'salta').way(5, 0, 'salta').rail(4, -3).gap(8).up(6).way(1.2, 0, 'salta')
    .giant('pianoforte', 8, -4, 2).rest(3).mon('ronzio', 8, 0, { min: 5, max: 10 }).cp('Fuori tempo', 11).ground(13)
    .keys('tempo', 5, 2, 4 * T).mon('fischio', 5, -4.6, { min: 0, max: 10, phase: 60 });
  for (let i = 0; i < 5; i++) p.way(i * 2 + 1, 0, 'ritmo');
  p.gap(10).way(1.5, 0, 'salta').fermata(4).ground(7);
  const id = p.arenas;
  p.giant('pianoforte', 14, -5, 2.6).sign(14, -5.8, 'Riempi il silenzio: il tasto grande ti porterà su').ledge(6, 9, -3)
    .keys('ascensore', 1, 3, 10.6 * T, { dx: 24, dy: -0.4, h: 0.4, arena: id })
    .arena('Il silenzio', { need: 8, waves: ['crepitio', 'fischio', 'crepitio', 'ronzio', 'fischio', 'crepitio', 'larsen'], atOnce: 3, reward: 'violino', closed: true })
    .way(-1.5, -0.4).way(-1.5, -11, 'attendi').up(11).rail(-3, -2)
    .cp('Martelletto', 2).giant('canne', 8, -4, 2).piece('martelletto', 5).way(5).sign(6, -5, 'Martelletto: ora rimbalzi sopra i rumori').way(8.4).ground(9);
  for (const [i, dx] of [3.5, 7.5, 11.5].entries()) p.mon('larsen', dx, 1.4, { phase: i * 40, again: true });
  p.way(3.5, 0.2, 'salta').way(7.5, 0.2, 'salta').way(11.5, 0.2, 'salta').gap(15).way(1.5, 0, 'salta')
    .rest(3).mon('ronzio', 8, 0, { min: 6, max: 10 }).cp('Altalena doppia', 11).ground(13)
    .keys('altalena', 4, 2, 60).mon('fischio', 5, -6, { min: 0, max: 8, phase: 20 }).way(1, 0, 'salta').way(5, 0, 'salta').gap(8).up(6).way(1.2, 0, 'salta')
    .sign(5, -5, 'Tre voci: tieni una lunga per il violino, poi due brevi').fermata(6).ground(10)
    .giant('pianoforte', 14, -5, 2.8).ledge(5, 8, -3).ledge(20, 23, -3)
    .arena('Cacofonia', { need: 3, waves: ['crepitio', 'fischio'], atOnce: 1, boss: { voices: 3, hp: 3 } }).ground(9);
  return p.done('Ottantotto', 'Pianoforte', { pieces: ['timpano'], companions: ['tamburino'] });
}

/** 3. Corde e ottoni: salite e discese, sbuffi, il trombone, la planata. */
export function fanfara(): Level {
  const p = new Pen(70);
  p.cp('Inizio', 2.5).giant('violoncello', 14, -7, 2.4).mon('crepitio', 7, 0, { min: 5, max: 8 }).sign(6, -4.6, 'Falla vibrare con una nota').ground(11);
  p.mon('ronzio', 9, (-10 * 9) / 17, { perch: p.strings }).string(17, -10)
    .cp('Ottoni', 2).giant('tromba', 9, -5, 1.9).fill(5, -15, 8, -7).horn('giu', 7, -6, 6).fill(12, -15, 15, -7).horn('giu', 14, -6, 6, 64)
    .sign(10.5, -4.6, 'Gli sbuffi vanno a tempo').rest(10.5).ground(18)
    .fill(8, -7, 10, -3).horn('giu', 9.5, -2, 6, 32).string(16, 8)
    .cp('La salita', 2).giant('tromba', 6, -6, 2.1).mon('ronzio', 6, 0, { min: 4, max: 7 }).horn('su', 11, 0, 12).sign(6, -5, 'Questa tromba ti solleva').way(11).ground(13).up(10)
    .way(1.5, 0, 'soffio').rail(-3, 3).giant('violoncello', 8, -5, 2).mon('larsen', 7, -0.7).fermata(3).ground(11)
    .giant('tromba', 14, -5, 2.6).ledge(5, 8, -3).ledge(12, 15, -5).ledge(19, 22, -3)
    .arena('Il silenzio', { need: 9, waves: ['crepitio', 'fischio', 'ronzio', 'crepitio', 'larsen', 'fischio', 'bianco'], atOnce: 3, reward: 'trombone' })
    .cp('Mantice', 2).piece('mantice', 5).way(5).sign(6, -5, 'Mantice: tieni SALTO per planare').way(9.4).ground(10)
    .giant('canne', 7, -4, 2).gap(14).way(1.5, 0, 'plana').cp('Correnti', 3).rest(5).way(6.4).ground(7)
    .ledge(9, 12, 4).way(11, 4, 'plana').horn('su', 11, 4, 14, 0, 64).mon('fischio', 6, -4, { min: 0, max: 20 }).rail(10, 0).gap(21).way(1.5, 0, 'soffio')
    .mon('bianco', 11, 0, { min: 8, max: 13 }).ground(16);
  p.mon('ronzio', 8, (-7 * 8) / 13, { perch: p.strings, phase: 64 }).string(13, -7)
    .cp('Tutti', 2).fermata(5).sign(6, -5, 'Tutta l’orchestra: lunga, breve, breve').ground(10)
    .giant('violoncello', 14, -5, 3).ledge(5, 8, -3).ledge(20, 23, -3)
    .arena('Cacofonia', { need: 4, waves: ['crepitio', 'fischio', 'crepitio'], atOnce: 1, boss: { voices: 3, hp: 4 } }).ground(9);
  return p.done('Fanfara', 'Corde e ottoni', { pieces: ['timpano', 'martelletto'], companions: ['tamburino', 'violino'] });
}

/** Palestra: una postazione per ogni elemento del gioco. Non fa parte della sequenza. */
export function palestra(): Level {
  const p = new Pen(90), again = true;
  p.cp('Note', 3).sign(8, -3.5, 'Tocco breve o lungo: guarda in alto quale nota esce').mon('crepitio', 11, 0, { min: 9, max: 15, again }).ledge(13, 16, -4).ground(18)
    .cp('Ronzio', 2).sign(7, -3.5, 'Colpiscilo quando si assottiglia').mon('ronzio', 9, 0, { min: 7, max: 11, again }).ground(14)
    .cp('Fischio', 2).sign(8, -3.5, 'Note brevi, meglio dopo la picchiata').mon('fischio', 10, -4, { min: 6, max: 14, again }).ground(17)
    .cp('Larsen', 2).sign(7, -3.5, 'Una breve, poi subito una più lunga. Oppure nota e PAUSA').mon('larsen', 8.5, -0.7, { again }).ground(14)
    .cp('Rumore bianco', 2).sign(7, -3.5, 'Solo la semibreve').mon('bianco', 13, 0, { min: 9, max: 15, again }).ground(18)
    .cp('Accordo', 2).sign(7, -3.5, 'Due voci: breve, breve a tempo. Tre voci: lunga, breve, breve').mon('cacofonia', 18, 0, { min: 14, max: 21, again }).ground(25)
    .cp('Tamburi', 2).giant('timpano', 9, -4, 2).ground(5).sign(3, -3.5, 'SALTO mentre tocchi la pelle').drum('cassa', 0, 1, 6, 8).gap(6)
    .ledge(0, 3, -6).ground(5).drum('rullante', 1, 1, 4, 2.5).gap(6)
    .cp('Altalena', 2.5).giant('pianoforte', 9, -5, 2).ground(6).sign(3, -3.5, 'Un tasto giù, gli altri su').keys('altalena', 4, 2, 60).gap(8).up(6)
    .cp('Tasti a tempo', 3).ground(6).sign(6, -3.5, 'Salta quando il vicino sale').keys('tempo', 6, 2, 4 * T).gap(12)
    .cp('Corda', 3).giant('violoncello', 12, -7, 2).sign(3, -3.5, 'Una nota la fa vibrare').ground(7);
  p.mon('ronzio', 8, (-7 * 8) / 13, { perch: p.strings, again }).string(13, -7)
    .cp('Sbuffi', 2).giant('tromba', 9, -5, 1.9).sign(10.5, -3.5, 'Si gonfiano, poi soffiano').fill(5, -15, 8, -7).horn('giu', 7, -6, 6).fill(12, -15, 15, -7).horn('giu', 14, -6, 6, 64).ground(18)
    .cp('Tromba che solleva', 2).sign(4, -3.5, 'Entra e aspetta il soffio').horn('su', 9, 0, 12).ground(11).up(10)
    .cp('Rimbalzo', 3).sign(4, -3.5, 'Martelletto: salta sopra i rumori').ground(7);
  for (const [i, dx] of [3.5, 7.5, 11.5].entries()) p.mon('larsen', dx, 1.4, { phase: i * 40, again });
  p.gap(15).cp('Planata', 2.5).sign(4, -3.5, 'Mantice: tieni SALTO in caduta').ground(7).gap(14).ground(8)
    .ledge(6, 9, -3).ledge(18, 21, -3).sign(14, -4.4, 'La stanza si riempie a ogni rumore intonato')
    .arena('Stanza', { need: 6, waves: ['crepitio', 'fischio', 'ronzio', 'crepitio', 'larsen'], atOnce: 2 }).ground(6).piece('timpano', -900);
  const l = p.done('Palestra', 'prove', { pieces: ['timpano', 'martelletto', 'mantice'], companions: ['tamburino', 'violino', 'trombone'] });
  return { ...l, exit: { x: -9999, y: -9999 }, gym: true };
}

export const LEVELS: readonly (() => Level)[] = [ouverture, ottantotto, fanfara];
