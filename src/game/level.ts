import { BAR, CELL, FP, TILE } from './const.ts';
import { HOLES, PIANO_KEYS, type Form } from './bosses.ts';
import type { CompanionKind, MonsterKind, NoteKind, Piece, Vec } from './types.ts';

/** 0 vuoto, 1 pieno, 2 passerella (solida solo dall'alto) */
export type Tile = 0 | 1 | 2;
export interface DrumDef { x: number; y: number; w: number; h: number; kind: 'cassa' | 'rullante' }
export interface StringDef { x1: number; y1: number; x2: number; y2: number }
export interface HornDef { x: number; y: number; dir: 'giu' | 'sinistra' | 'su'; reach: number; width: number; offset: number }
export interface MonsterDef { kind: MonsterKind; x: number; y: number; min: number; max: number; phase: number; perch?: number; again?: boolean }
/** Fori e zattera usano la stessa meccanica dei tasti: `foro` si apre a tempo, `zattera` scende con la sua stanza.
 *  Tasti: altalena (giù quello premuto, su gli altri), tempo (alternati sul ritmo), ascensore (sale se premuto, dopo l'arena). */
export interface KeysDef { mode: 'altalena' | 'tempo' | 'ascensore' | 'foro' | 'zattera' | 'bocca' | 'tana'; offset?: number;
  /** fori: tick di chiusura per battuta, 64 se assente */
  closed?: number; x: number; y: number; n: number; w: number; h: number; travel: number; arena?: number }
export interface Rect { l: number; t: number; r: number; b: number }
export interface ArenaDef {
  /** area da riempire, px */
  area: Rect; need: number; waves: MonsterKind[]; atOnce: number; spawns: Vec[]; floor: number;
  boss?: { voices: number; hp: number; form?: Form; asks?: NoteKind[][] };
  reward?: CompanionKind;
  /** porte chiuse durante l'arena, e porta d'uscita chiusa finché non è piena */
  doors: Rect[]; exits: Rect[]; cp: number;
}
/** Sigillo: porta che cede a due voci della stessa durata, cioè tu e il gregario giusto. */
export interface SealDef { x: number; y: number; h: number; ask: NoteKind; cp: number }
/** Pozza: ci si nuota, e tira giù le note che ci passano sopra. `flow` è la corrente in px/tick. Cascata: accorcia di un valore le note che la attraversano e spegne le brevi; con `offset` va a intermittenza. */
export interface WaterDef extends Rect { kind: 'pozza' | 'cascata'; flow?: number; offset?: number }
/** Pendolo: pedana appesa a (x, y), dondola di `reach` px per lato, `side` tick per lato (una battuta). `frail`: cede a chi si ferma. */
export interface SwingDef { x: number; y: number; len: number; reach: number; w: number; phase: number; side?: number; frail?: boolean;
  /** massa dell'asta di un metronomo: la muove il mostro di questa stanza */
  arena?: number }
/** Silenzio che sale fra due pareti, da `from` a `top`. */
export interface ChaseDef { l: number; r: number; from: number; top: number; cp: number; escort: boolean }
export interface Checkpoint { x: number; y: number; name: string }
export interface Sign { x: number; y: number; text: string }
export type Giant = 'timpano' | 'rullante' | 'tromba' | 'violoncello' | 'canne' | 'pianoforte' | 'flauto';
/** percorso del bot, usato da test e demo */
export type How = 'cammina' | 'salta' | 'ritmo' | 'plana' | 'soffio' | 'attendi' | 'foro' | 'zattera' | 'dondola' | 'nuota';
export interface Way { x: number; y: number; how: How; cp: number }

export interface Level {
  name: string; theme: string; w: number; h: number; tiles: Uint8Array;
  drums: DrumDef[]; strings: StringDef[]; horns: HornDef[]; keys: KeysDef[]; monsters: MonsterDef[]; arenas: ArenaDef[];
  waters: WaterDef[]; swings: SwingDef[];
  /** frammenti di spartito: punti in più per chi devia */
  frags: Vec[];
  /** tempo swing: battere lungo, levare corto, e il bonus sta in levare */
  shuffle?: true;
  seals: SealDef[]; stands: Vec[]; chases: ChaseDef[];
  /** x oltre cui la Cacofonia porta via l'orchestra */
  theft?: number;
  /** tutta l'orchestra insieme, senza il limite di tre */
  tutti?: true;
  checkpoints: Checkpoint[]; fermate: Vec[]; rests: Vec[];
  piece?: Vec & { kind: Piece; cp: number }; exit: Vec;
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

const W = 760, H = 150, DEPTH = 10;

/** Penna: disegna lo schema avanzando. Ogni elemento è relativo al punto corrente, in tile. */
class Pen {
  x = 0; y: number;
  private readonly tiles = new Uint8Array(W * H);
  private readonly l: Omit<Level, 'w' | 'h' | 'tiles' | 'name' | 'theme' | 'start' | 'piece' | 'exit'> = {
    drums: [], strings: [], horns: [], keys: [], monsters: [], arenas: [], waters: [], swings: [], frags: [], seals: [], stands: [], chases: [], checkpoints: [], fermate: [], rests: [], signs: [], giants: [], rail: [], route: [],
  };
  private pc: Level['piece'];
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
  /** frammento e tappa del bot per andarlo a prendere */
  frag(dx: number, dy: number, how: How = 'salta'): this { this.l.frags.push(this.p(dx, dy)); return this.way(dx, dy, how); }
  /** pozza larga w e profonda d, che avanza alla riva opposta */
  pool(w: number, d: number, flow = 0): this {
    this.fill(0, d, w - 1, DEPTH + 1).fill(-1, 0, -1, DEPTH + 1); const a = this.p(0, 0.5), b = this.p(w, d);
    this.l.waters.push({ kind: 'pozza', l: a.x, t: a.y, r: b.x, b: b.y, flow }); this.x += w; this.fill(0, 0, 0, DEPTH + 1); return this;
  }
  falls(dx: number, offset?: number, h = 14): this { const a = this.p(dx, -h), b = this.p(dx + 1.2, 0); this.l.waters.push({ kind: 'cascata', l: a.x, t: a.y, r: b.x, b: b.y, ...(offset === undefined ? {} : { offset }) }); return this; }
  /** pendolo con la pedana a `dy` quando è fermo al centro */
  swing(dx: number, dy: number, phase = 0, len = 9, reach = 4, o: { w?: number; side?: number; frail?: boolean } = {}): this { const a = this.p(dx, dy - len); this.l.swings.push({ x: a.x, y: a.y, len: len * T, reach: reach * T, side: o.side ?? BAR, frail: !!o.frail, w: (o.w ?? 3) * T, phase }); return this; }
  /** coperchio che si apre per mezza battuta */
  foro(dx: number, dy: number, w: number, offset = 0, closed = 64): this { this.l.keys.push({ mode: 'foro', ...this.p(dx, dy), n: 1, w: w * T, h: 0.5 * T, travel: 0, offset, closed }); return this; }
  seal(dx: number, ask: NoteKind): this { this.l.seals.push({ ...this.p(dx, 0), h: 12 * T, ask, cp: this.l.checkpoints.length - 1 }); return this; }
  stand(dx: number, dy: number): this { this.l.stands.push(this.p(dx, dy)); return this; }
  chase(dx0: number, dx1: number, from: number, top: number, escort = false): this {
    this.l.chases.push({ l: this.p(dx0, 0).x, r: this.p(dx1, 0).x, from: this.p(0, from).y, top: this.p(0, top).y, cp: this.l.checkpoints.length - 1, escort }); return this;
  }
  /** Torre larga 14 con mensole alternate ogni 4 tile; si esce in alto a destra. `lids`: mensole che sono fori. */
  tower(n: number, lids: number[] = [], mid = 0, midName = '', frags: number[] = []): this {
    this.fill(0, 0, 13, DEPTH - 1).fill(0, -4 * n - 8, 0, -6).fill(14, -4 * n, 15, DEPTH - 1);
    for (let i = 1; i < n; i++) {
      const right = i % 2 === 1, a = right ? 7 : 1;
      if (lids.includes(i)) this.foro(a, -4 * i, 6, (i * 40) % 128, 88); else this.ledge(a, right ? 13 : 6, -4 * i);
      this.way(right ? 9 : 5, -4 * i, 'salta');
      if (frags.includes(i)) this.frag(right ? 12.6 : 1.7, -4 * i, 'cammina').way(right ? 9 : 5, -4 * i);
      if (i === mid) this.cp(midName, right ? 11 : 3, -4 * i).way(right ? 9 : 5, -4 * i);
    }
    this.railTo(7, -3); this.railTo(7, -4 * n + 3); this.x += 14; this.y -= 4 * n;
    return this.way(1.5, 0, 'salta');
  }
  /** Stanza che scende: il pavimento cala di un gradino a ogni rumore intonato. Pozzo largo 16. */
  raft(name: string, dx: number, top: number, start: number, end: number, o: { need: number; waves: MonsterKind[]; reward: CompanionKind }): this {
    this.cp(name, dx > 8 ? 4 : 12, top);
    const a = this.p(0, top + 1), b = this.p(16, end + 0.5), id = this.l.arenas.length;
    this.l.keys.push({ mode: 'zattera', ...this.p(0, start), n: 1, w: 16 * T, h: 0.5 * T, travel: (end - start) * T, arena: id });
    const e = this.p(16, end - 11), f = this.p(17, end);
    this.l.arenas.push({
      area: { l: a.x, t: a.y, r: b.x, b: b.y }, need: o.need, waves: o.waves, atOnce: 2, floor: this.p(0, start).y,
      spawns: [this.p(13, 0), this.p(3, 0), this.p(8, 0)], doors: [], exits: [{ l: e.x, t: e.y, r: f.x, b: f.y }], cp: this.l.checkpoints.length - 1, reward: o.reward,
    });
    return this.way(dx, top).way(dx, end, 'zattera');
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
    const id = this.l.arenas.length - 1;
    if (o.boss?.form === 'piano') {
      // sette tasti fra il giocatore e il mostro
      this.ground(4).keys('bocca', PIANO_KEYS, 2, 14, { arena: id }).gap(PIANO_KEYS * 2); return this.ground(24 - PIANO_KEYS * 2);
    }
    if (o.boss?.form === 'flauto') {
      let at = 0;
      for (const h of HOLES) { this.ground(h - at); this.keys('tana', 1, 3, 0, { h: 0.5, arena: id }).gap(3); at = h + 3; }
      return this.ground(28 - at);
    }
    if (o.boss?.form === 'metronomo') this.l.swings.push({ x: -999, y: -999, len: 1, reach: 0, w: 52, phase: 0, arena: id });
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
    return { ...this.l, name, theme, start, w, h, tiles, exit, ...(this.pc ? { piece: this.pc } : {}) };
  }
}

/** 1. Percussioni: le regole di base, il tamburino, il doppio salto. */
export function ouverture(): Level {
  const p = new Pen(60);
  p.cp('Inizio', 2.5).sign(6, -4.4, 'Tieni premuto NOTA: più dura, più taglia').mon('crepitio', 11, 0, { min: 9, max: 13 }).ground(14)
    .up(2).giant('timpano', 2, -4, 1.5).ground(4).down(2).ground(3).gap(3)
    .giant('rullante', 12, -6, 1.4).sign(4.5, -5, 'Ronzio: colpiscilo quando si assottiglia').mon('ronzio', 9, 0, { min: 5, max: 14 }).ledge(12, 16, -3).fermata(14, -3).ledge(8, 10, -6).way(12.8, -3, 'salta').frag(9.6, -6).cp('Grancassa', 16.5).ground(18)
    .sign(1.4, -4.6, 'Premi SALTO mentre tocchi la pelle').drum('cassa', 0, 1, 6, 8).gap(6).up(6)
    .cp('Larsen', 2).giant('timpano', 5, -3, 1.9).sign(6, -5.2, 'Larsen: assorbe una nota. Una di durata diversa, subito dopo, lo satura').mon('larsen', 8.5, -0.7).ground(12)
    .drum('rullante', 1, 1, 4, 2.5).gap(6)
    .rest(2.5).sign(1.8, -7.4, 'PAUSA: ferma il mondo per una battuta. Si usa una volta').mon('ronzio', 7, 0, { min: 5, max: 8, phase: 64 }).ledge(1, 3, -3).ledge(5, 7, -6).way(1.5).way(2.6, -3, 'salta').frag(6, -6).ground(10)
    .drum('cassa', 0, 2, 9, 7).mon('larsen', 4.5, -3.4, { phase: 30 }).gap(9)
    .cp('Rumore bianco', 2).giant('rullante', 8, -4, 1.8).sign(1.2, -5, 'Rumore bianco: solo una semibreve lo copre').fill(5, -14, 17, -4).mon('bianco', 13, 0, { min: 7, max: 17 }).fermata(18.5).ground(20)
    .giant('timpano', 14, -5, 2.4).sign(14, -5.8, 'Troppo silenzio: ogni rumore intonato riempie un pezzo della stanza')
    .ledge(6, 9, -3).ledge(18, 21, -3)
    .arena('Il silenzio', { need: 6, waves: ['crepitio', 'crepitio', 'fischio', 'crepitio', 'ronzio', 'fischio'], atOnce: 2, reward: 'tamburino' }).frag(-8.5, -3);
  // torre: il pezzo, poi mensole a 4 tile
  p.cp('La torre', 1.5).giant('timpano', 8, -11, 2).fill(0, -24, 0, -6).ledge(9, 13, -3).ledge(1, 7, -7).ledge(8, 13, -11).fill(14, -15, 15, 0)
    .way(10).way(11.5, -3, 'salta').piece('timpano', 11.5, -3).way(9.6, -3).way(5.5, -7, 'salta').mon('larsen', 11.6, -6.6)
    .ledge(2, 5, -14).way(6.6, -7).way(9.6, -11, 'salta').way(8.7, -11).frag(4.6, -14).way(9.8, -11, 'salta').way(12.8, -11).sign(6.5, -9.2, 'Timpano: salta di nuovo in aria').sign(5, -4.2, 'Lui risponde alle note brevi, un tempo dopo').ground(14);
  p.up(15).rail(-7, 4).way(1.5, 0, 'salta').rest(5).sign(3.4, -5, 'Serve un accordo: due voci insieme. Suona breve, a tempo col tamburino').ledge(7, 9, -4).frag(8, -4).ground(10)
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
  p.gap(12).way(1.5, 0, 'salta').sign(5, -5.6, 'Fischio: troppo acuto per le note lunghe, usa quelle brevi').mon('fischio', 6, -4, { min: 1, max: 11 }).ledge(3, 5, -4).ledge(7, 9, -8).way(4.6, -4, 'salta').frag(8, -8).cp('Altalena', 10).ground(12)
    .sign(3, -5.4, 'Un tasto giù, gli altri su').keys('altalena', 4, 2, 60).way(1, 0, 'salta').way(5, 0, 'salta').rail(4, -3).gap(8).up(6).way(1.2, 0, 'salta')
    .giant('pianoforte', 8, -4, 2).ledge(2, 4, -4).frag(3, -4).rest(3).mon('ronzio', 8, 0, { min: 5, max: 10 }).cp('Fuori tempo', 11).ground(13)
    .keys('tempo', 5, 2, 4 * T).mon('fischio', 5, -4.6, { min: 0, max: 10, phase: 60 });
  for (let i = 0; i < 5; i++) p.way(i * 2 + 1, 0, 'ritmo');
  p.gap(10).way(1.5, 0, 'salta').fermata(4).ground(7);
  const id = p.arenas;
  p.giant('pianoforte', 14, -5, 2.6).sign(14, -5.8, 'Riempi il silenzio: il tasto grande ti porterà su').ledge(6, 9, -3)
    .keys('ascensore', 1, 3, 10.6 * T, { dx: 24, dy: -0.4, h: 0.4, arena: id })
    .arena('Il silenzio', { need: 8, waves: ['crepitio', 'fischio', 'crepitio', 'ronzio', 'fischio', 'crepitio', 'larsen'], atOnce: 3, reward: 'violino', closed: true })
    .frag(-19.5, -3).way(-1.5, -0.4).way(-1.5, -11, 'attendi').up(11).rail(-3, -2)
    .cp('Martelletto', 2).giant('canne', 8, -4, 2).piece('martelletto', 5).way(5).sign(6, -5, 'Martelletto: ora rimbalzi sopra i rumori').way(8.4).ground(9);
  for (const [i, dx] of [3.5, 7.5, 11.5].entries()) p.mon('larsen', dx, 1.4, { phase: i * 40, again: true });
  p.way(3.5, 0.2, 'salta').way(7.5, 0.2, 'salta').way(11.5, 0.2, 'salta').gap(15).way(1.5, 0, 'salta')
    .ledge(1, 3, -4).ledge(5, 7, -8).way(2.6, -4, 'salta').frag(6, -8).rest(3).mon('ronzio', 8, 0, { min: 6, max: 10 }).cp('Altalena doppia', 11).ground(13)
    .keys('altalena', 4, 2, 60).mon('fischio', 5, -6, { min: 0, max: 8, phase: 20 }).way(1, 0, 'salta').way(5, 0, 'salta').gap(8).up(6).way(1.2, 0, 'salta')
    .sign(3.6, -5, 'Pesta il tasto acceso: si apre. Poi due brevi').fermata(6).ledge(7, 9, -4).frag(8, -4).ground(10)
    .giant('pianoforte', 14, -5, 2.8).ledge(6, 9, -4)
    .arena('Lo Scordato', { need: 3, waves: ['crepitio', 'fischio'], atOnce: 1, boss: { voices: 2, hp: 3, form: 'piano', asks: [['semicroma', 'semicroma']] } }).ground(9);
  return p.done('Ottantotto', 'Pianoforte', { pieces: ['timpano'], companions: ['tamburino'] });
}

/** 3. Corde e ottoni: salite e discese, sbuffi, il trombone, la planata. */
export function fanfara(): Level {
  const p = new Pen(70);
  p.cp('Inizio', 2.5).giant('violoncello', 14, -7, 2.4).mon('crepitio', 7, 0, { min: 5, max: 8 }).sign(4.6, -4.6, 'Falla vibrare con una nota').ledge(8, 10, -4).frag(9, -4).ground(11);
  p.mon('ronzio', 9, (-10 * 9) / 17, { perch: p.strings }).string(17, -10)
    .cp('Ottoni', 2).giant('tromba', 9, -5, 1.9).fill(5, -15, 8, -7).horn('giu', 7, -6, 6).fill(12, -15, 15, -7).horn('giu', 14, -6, 6, 64)
    .sign(10.5, -4.6, 'Gli sbuffi vanno a tempo').rest(10.5).ground(18)
    .fill(8, -7, 10, -3).horn('giu', 9.5, -2, 6, 32).string(16, 8)
    .cp('La salita', 2).giant('tromba', 6, -6, 2.1).mon('ronzio', 6, 0, { min: 4, max: 7 }).horn('su', 11, 0, 12).sign(6, -5, 'Questa tromba ti solleva').ledge(1, 3, -4).ledge(4, 6, -8).way(2.6, -4, 'salta').frag(5, -8).way(11).ground(13).up(10)
    .way(1.5, 0, 'soffio').rail(-3, 3).giant('violoncello', 8, -5, 2).mon('larsen', 7, -0.7).fermata(3).ledge(8, 10, -4).frag(9, -4).ground(11)
    .giant('tromba', 14, -5, 2.6).ledge(5, 8, -3).ledge(12, 15, -5).ledge(19, 22, -3)
    .arena('Il silenzio', { need: 9, waves: ['crepitio', 'fischio', 'ronzio', 'crepitio', 'larsen', 'fischio', 'bianco'], atOnce: 3, reward: 'trombone' }).frag(-14.5, -5)
    .cp('Mantice', 2).piece('mantice', 5).way(5).sign(6, -5, 'Mantice: tieni SALTO per planare').way(9.4).ground(10)
    .giant('canne', 7, -4, 2).gap(14).way(1.5, 0, 'plana').cp('Correnti', 3).rest(5).way(6.4).ground(7)
    .ledge(9, 12, 4).way(11, 4, 'plana').horn('su', 11, 4, 14, 0, 64).mon('fischio', 6, -4, { min: 0, max: 20 }).rail(10, 0).gap(21).way(1.5, 0, 'soffio')
    .mon('bianco', 11, 0, { min: 8, max: 13 }).ledge(13, 15, -4).way(12).frag(14.4, -4).ground(16);
  p.mon('ronzio', 8, (-7 * 8) / 13, { perch: p.strings, phase: 64 }).string(13, -7)
    .cp('Tutti', 2).fermata(5).sign(6, -5, 'Quando prende fiato: due brevi. Poi guarda quale campana trema').ground(10)
    .giant('tromba', 14, -5, 3).ledge(3, 6, -3).ledge(11, 14, -3)
    .arena('Il Bombardone', { need: 4, waves: ['crepitio', 'fischio'], atOnce: 1, boss: { voices: 2, hp: 4, form: 'ottoni', asks: [['semicroma', 'semicroma']] } }).ground(9);
  return p.done('Fanfara', 'Corde e ottoni', { pieces: ['timpano', 'martelletto'], companions: ['tamburino', 'violino'] });
}

/** 4. Legni: si scende dentro un flauto, la stanza cala con te, un quarto musicista da scegliere. */
export function respiro(): Level {
  const p = new Pen(16), B = 54;
  p.cp('Inizio', 2.5).giant('flauto', 9, -4, 2).sign(6, -4.6, 'I fori si aprono a tempo: aspetta e lasciati cadere').mon('crepitio', 8, 0, { min: 6, max: 10 }).ground(12);
  // canna: pozzo largo 16 fra due pareti
  p.fill(-2, 10, -1, B + 8).fill(16, -12, 17, B - 12).fill(0, B + 1, 17, B + 8);
  const holes: [number, number][] = [[0, 11], [6, 3], [12, 11], [18, 3], [24, 7]];
  for (const [i, [dy, dx]] of holes.entries()) p.fill(0, dy, 15, dy).fill(dx, dy, dx + 2, dy, 0).foro(dx, dy, 3, i % 2 ? 64 : 0);
  p.rail(8, -3).rail(8, B - 5).giant('flauto', 8, 14, 2.4).giant('flauto', 8, 40, 2.8)
    .way(12.5).way(12.5, 6, 'foro').frag(14.8, 6, 'cammina').mon('ronzio', 8, 6, { min: 6, max: 10 }).way(4.5, 6).way(4.5, 12, 'foro').frag(1.2, 12, 'cammina').cp('Mezza canna', 6.5, 12)
    .mon('fischio', 10, 8.6, { min: 5, max: 14 }).way(12.5, 12).way(12.5, 18, 'foro').rest(14.5, 18).horn('giu', 8, 13, 5).way(4.5, 18).way(4.5, 24, 'foro').fermata(1.5, 24)
    .raft('La discesa', 8.5, 24, 30, B, { need: 8, waves: ['crepitio', 'fischio', 'crepitio', 'ronzio', 'fischio', 'larsen'], reward: 'flauto' });
  p.gap(16).down(B).ledge(1, 3, -4).frag(2, -4).cp('Il leggio', 4).sign(6.5, -6, 'Al massimo tre: sul leggio scambi l’ultimo della fila').ledge(6, 9, -3).stand(8, -3)
    .sign(12.6, -4, 'Sigillo: due voci uguali. Una media, e il flauto risponde').seal(16, 'semiminima').rail(8, -3).ground(20).way(-1.5)
    .giant('flauto', 9, -5, 2.2).foro(0.5, 0, 3, 0).foro(4.5, 0, 3, 64).foro(8.5, 0, 3, 0).foro(12.5, 0, 3, 64).mon('fischio', 8, -4.6, { min: 0, max: 16, phase: 50 })
    .way(2, 0, 'ritmo').way(6, 0, 'ritmo').way(10, 0, 'ritmo').way(14, 0, 'ritmo').gap(16).way(1.5, 0, 'salta')
    .cp('Correnti', 3).mon('larsen', 9, -0.7).ledge(4, 6, -4).frag(5, -4).ground(13).sign(3, -4.6, 'Il foro si apre, il soffio ti alza')
    .horn('su', 3, 5, 14, 80, 88).foro(1.5, 0, 3, 64).way(3, 0, 'salta').gap(7).up(5).way(1.5, 0, 'soffio').rail(-4, 3)
    .rest(4).sign(4.4, -5, 'La polvere dice da dove esce. Suona quando si gonfia').ledge(8, 10, -4).frag(9, -4).ground(11)
    .giant('flauto', 14, -5, 2.8).ledge(2, 5, -4).stand(3.5, -4)
    .arena('L’Affanno', { need: 3, waves: ['crepitio', 'fischio'], atOnce: 1, boss: { voices: 2, hp: 3, form: 'flauto', asks: [['semiminima', 'semiminima'], ['semiminima', 'semicroma'], ['semicroma', 'semicroma']] } }).ground(9);
  return p.done('Respiro', 'Legni', { pieces: ['timpano', 'martelletto', 'mantice'], companions: ['trombone', 'violino', 'tamburino'] });
}

/** 5. Organo: il silenzio sale e il colore lo rallenta; la Cacofonia ti segue per tutta la salita. */
export function canne(): Level {
  const p = new Pen(126);
  p.cp('Inizio', 2.5).giant('canne', 7, -5, 2).mon('crepitio', 8, 0, { min: 6, max: 9 }).ground(11)
    .cp('Il silenzio sale', 2).giant('canne', 7, -9, 2.4).sign(4.5, -4.6, 'Il silenzio sale. Dove hai colorato, rallenta').chase(0, 14, 5, -13).tower(4, [], 0, '', [2])
    .sign(8, -5, 'Pedaliera').mon('ronzio', 8, 0, { min: 6, max: 10 }).cp('Pedaliera', 2.5).ground(12).keys('tempo', 6, 2, 4 * T).mon('fischio', 6, -4.6, { min: 0, max: 12, phase: 60 });
  for (let i = 0; i < 6; i++) p.way(i * 2 + 1, 0, 'ritmo');
  p.gap(12).way(1.5, 0, 'salta').cp('Il sigillo', 3).giant('canne', 9, -5, 2.4).ledge(4, 7, -3).stand(5.5, -3).rest(8).sign(5, -5, 'Una lunga: il violino risponde').ledge(8, 10, -4).frag(9, -4).seal(13, 'minima').ground(17).way(-1.5)
    .fermata(2).horn('su', 6, 0, 13).way(6).ground(8).up(10).way(1.5, 0, 'soffio').rail(-3, 3).mon('larsen', 8, -0.7).ground(12)
    .cp('La salita', 2).giant('canne', 7, -14, 3).giant('canne', 7, -34, 3).sign(4.5, -4.6, 'Ti segue. Un accordo la stordisce e fa arretrare il silenzio')
    .chase(0, 14, 5, -37, true).rest(10, -12).fermata(3, -24).tower(10, [4, 7], 5, 'A metà', [3, 6])
    .cp('Vetta', 3).ledge(6, 8, -4).frag(7, -4).fermata(5).rest(7).ground(10)
    .giant('canne', 14, -5, 3).ledge(4, 7, -3).ledge(13, 16, -3).ledge(13, 16, -6).stand(5.5, -3)
    .sign(9.5, -6.2, 'Suona dall’altezza della canna accesa')
    .arena('Il Ripieno', { need: 3, waves: ['fischio', 'crepitio'], atOnce: 1, boss: { voices: 2, hp: 3, form: 'organo', asks: [['semiminima', 'semicroma']] } }).ground(9);
  return p.done('Canne', 'Organo', { pieces: ['timpano', 'martelletto', 'mantice'], companions: ['trombone', 'violino', 'tamburino', 'flauto'] });
}

/** 6. Acqua: ostacola. Le cascate accorciano le note, le pozze tolgono fiato e gregari. */
export function riflessi(): Level {
  const p = new Pen(60);
  p.cp('Inizio', 2.5).giant('flauto', 7, -6, 2).sign(6.5, -4.6, 'Sott’acqua perdi fiato e i gregari non ti sentono').mon('crepitio', 7, 0, { min: 5, max: 9 }).ground(12)
    .mon('fischio', 8, -4, { min: 2, max: 14, phase: 60 }).mon('crepitio', 8, 5, { min: 4, max: 10 }).frag(5, 5, 'cammina').pool(14, 5, -0.6).way(1.5)
    .cp('La cascata', 3).sign(4.4, -5, 'La cascata accorcia le note e spegne le brevi').falls(8).mon('fischio', 14, -3.4, { min: 9, max: 19, phase: 40 }).mon('crepitio', 16, 0, { min: 13, max: 19 }).ledge(16, 18, -4).way(14).frag(17, -4).ground(22)
    .cp('A intermittenza', 3).sign(4.4, -5, 'Dall’altra parte serve una semibreve intera: aspetta che smetta').falls(8, 0).mon('bianco', 16, 0, { min: 14, max: 18 }).rest(20).ground(22);
  // passaggio sommerso: la roccia obbliga a scendere, la corrente spinge indietro
  p.fill(6, -14, 9, 3).giant('violoncello', 7, -5, 2.4).mon('larsen', 13, 5.4, { phase: 20 }).way(3, 5, 'nuota').way(7.5, 6.4, 'nuota').frag(11.5, 7.6, 'nuota').way(14, 3, 'nuota').pool(17, 8, -0.7).way(1.5)
    .cp('Riemersi', 3).fermata(4).ledge(4, 6, -4).ledge(8, 10, -8).way(5.4, -4, 'salta').frag(9, -8).mon('ronzio', 9, 0, { min: 6, max: 11 }).ground(13)
    .giant('flauto', 14, -5, 2.6).ledge(5, 8, -3).ledge(20, 23, -3).falls(10, 0).falls(17, 128)
    .arena('La grotta', { need: 9, waves: ['crepitio', 'fischio', 'larsen', 'crepitio', 'ronzio', 'fischio', 'larsen'], atOnce: 3 })
    .cp('Le vasche', 3).ground(8)
    .mon('fischio', 7, -4, { min: 0, max: 14, phase: 100 }).pool(8, 4, -0.6).way(1.5).ground(3)
    .fill(4, -14, 6, 2).mon('crepitio', 8, 7, { min: 6, max: 10 }).way(2.5, 4, 'nuota').way(5.5, 5.4, 'nuota').way(9, 3, 'nuota').pool(12, 7, -0.6).up(3).way(1.5, 0, 'salta').mon('larsen', 8, -0.7).ground(11)
    .rest(4).falls(5.5, 60).mon('fischio', 9, -4, { min: 6, max: 13, phase: 30 }).ledge(8, 10, -4).frag(9, -4).ground(13)
    .giant('canne', 14, -5, 2.8).ledge(5, 8, -3).ledge(19, 22, -3).stand(6.5, -3).falls(13.4, 0)
    .sign(9.8, -5.6, 'Ti imita. L’accordo passa quando la cascata si ferma')
    .arena('Il Riflesso', { need: 4, waves: [], atOnce: 0, boss: { voices: 2, hp: 4, form: 'riflesso', asks: [['semiminima', 'semicroma'], ['semiminima', 'semiminima']] } }).ground(9);
  return p.done('Riflessi', 'Acqua', { pieces: ['timpano', 'martelletto', 'mantice'], companions: ['trombone', 'violino', 'flauto', 'tamburino'] });
}

/** 7. Swing: si dondola, il tempo è lungo e corto, conta il levare, e i pendoli cedono a chi si ferma. */
export function swing(): Level {
  const p = new Pen(76), frail = { w: 2.4, frail: true }, quick = { w: 2.6, side: 96 };
  p.cp('Inizio', 2.5).giant('violoncello', 10, -6, 2.4).sign(6.5, -4.6, 'Sali quando il pendolo arriva').mon('crepitio', 8, 0, { min: 6, max: 9 }).ground(11)
    .swing(5, -0.5).swing(12, -0.5, 128, 9, 4, frail).mon('fischio', 9, -5, { min: 3, max: 15, phase: 90 }).way(5, -0.5, 'dondola').way(12, -0.5, 'dondola').gap(17).way(1.5, 0, 'salta')
    .cp('Lungo, corto', 3).giant('rullante', 8, -5, 1.8).sign(7, -5, 'Lungo, corto. Chi si ferma sul pendolo, cade').mon('ronzio', 9, 0, { min: 6, max: 11 }).ledge(3, 5, -4).ledge(7, 9, -8).way(4.6, -4, 'salta').frag(8, -8).ground(14)
    .keys('tempo', 7, 2, 3 * T).mon('fischio', 7, -5, { min: 0, max: 14, phase: 20 });
  for (let i = 0; i < 7; i++) p.way(i * 2 + 1, 0, 'ritmo');
  p.gap(14).way(1.5, 0, 'salta').cp('In salita', 3).fermata(5).giant('violoncello', 14, -10, 2.8).sign(6, -4.8, 'Di pendolo in pendolo, sempre più su').ground(11)
    .swing(5, -2, 0, 9, 4, frail).swing(12, -5, 128, 9, 4, frail).swing(19, -8, 0, 9, 4, frail).mon('fischio', 14, -10, { min: 8, max: 20, phase: 50 })
    .way(5, -2, 'dondola').way(12, -5, 'dondola').way(19, -8, 'dondola').rail(8, -4).gap(24).up(10).way(1.5, 0, 'salta')
    .cp('In levare', 3).sign(9.6, -5, 'Suona fra un battito e l’altro: il levare vale doppio').mon('larsen', 8, -0.7).mon('ronzio', 12, 0, { min: 10, max: 13, phase: 64 }).ledge(4, 6, -4).frag(5, -4).ground(16)
    .giant('timpano', 14, -5, 2.6).ledge(5, 8, -3).ledge(20, 23, -3).swing(14, -4, 0, 8, 5, quick)
    .arena('La sala', { need: 10, waves: ['crepitio', 'ronzio', 'fischio', 'larsen', 'crepitio', 'fischio', 'larsen'], atOnce: 3 }).frag(-6.5, -3)
    .cp('Vuoto', 3).ground(8)
    .swing(5, -0.5, 0, 9, 4, quick).mon('fischio', 9, -5, { min: 2, max: 16, phase: 70 }).way(5, -0.5, 'dondola').ledge(10, 14, 0).way(11, 0, 'salta').ledge(11, 12, -4).frag(12, -4).way(13.8)
    .swing(20, -0.5, 60, 9, 4, quick).way(20, -0.5, 'dondola').gap(25).way(1.5, 0, 'salta')
    .keys('tempo', 6, 2, 3 * T, { dx: 8 }).mon('fischio', 14, -5, { min: 8, max: 20 }).ground(8);
  for (let i = 0; i < 6; i++) p.way(i * 2 + 1, 0, 'ritmo');
  p.gap(12).way(1.5, 0, 'salta').rest(4).sign(3.8, -5, 'Quando l’asta si ferma si apre. In levare vale due').ledge(7, 9, -4).frag(8, -4).ground(11)
    .giant('violoncello', 14, -5, 3).ledge(3, 6, -4).stand(4.5, -4)
    .arena('Il Metronomo storto', { need: 5, waves: ['crepitio', 'fischio'], atOnce: 1, boss: { voices: 2, hp: 5, form: 'metronomo', asks: [['semiminima', 'semicroma']] } }).ground(9);
  const l = p.done('Swing', 'Contrabbasso', { pieces: ['timpano', 'martelletto', 'mantice'], companions: ['violino', 'trombone', 'flauto', 'tamburino'] });
  return { ...l, shuffle: true };
}

/** 8. Finale: l'orchestra viene portata via, e si ritrova un musicista alla volta. */
export function tacet(): Level {
  const p = new Pen(70);
  p.cp('Inizio', 2.5).giant('timpano', 12, -5, 2).sign(13, -4.8, 'Tacet').ground(18);
  const l0 = 8 * T;
  p.drum('cassa', 0, 1, 6, 8).gap(6).up(6).way(1.5).ground(3)
    .ledge(6, 9, -3).ledge(18, 21, -3).arena('Tamburino', { need: 4, waves: ['crepitio', 'ronzio', 'crepitio'], atOnce: 2, reward: 'tamburino' }).frag(-8.5, -3)
    .cp('Primo sigillo', 1.5).sign(3, -5, 'Una breve').seal(6, 'semicroma').ground(10).way(-1.5)
    .giant('pianoforte', 6, -5, 2.2).keys('tempo', 5, 2, 4 * T).mon('fischio', 5, -4.6, { min: 0, max: 10 });
  for (let i = 0; i < 5; i++) p.way(i * 2 + 1, 0, 'ritmo');
  p.gap(10).way(1.5, 0, 'salta').rest(3).ground(5)
    .giant('pianoforte', 14, -5, 2.6).ledge(6, 9, -3).arena('Violino', { need: 5, waves: ['fischio', 'crepitio', 'larsen', 'ronzio'], atOnce: 2, reward: 'violino' }).frag(-20.5, -3)
    .cp('Secondo sigillo', 1.5).sign(3, -5, 'Una lunga').seal(6, 'minima').ground(10).way(-1.5).giant('violoncello', 10, -8, 2.4);
  p.mon('ronzio', 7, (-8 * 7) / 14, { perch: p.strings }).string(14, -8)
    .way(1.5).fill(5, -15, 8, -7).horn('giu', 7, -6, 6).fermata(11).way(9.6).ledge(10, 12, -4).frag(11, -4).ground(13)
    .giant('tromba', 14, -5, 2.6).ledge(12, 15, -4).arena('Trombone', { need: 5, waves: ['bianco', 'crepitio', 'fischio', 'crepitio'], atOnce: 2, reward: 'trombone' })
    .cp('Terzo sigillo', 1.5).sign(3, -5, 'Una semibreve').seal(6, 'semibreve').ground(10).way(-1.5)
    .giant('flauto', 7, -5, 2.2).foro(0.5, 0, 3, 0).foro(4.5, 0, 3, 64).foro(8.5, 0, 3, 0).way(2, 0, 'ritmo').way(6, 0, 'ritmo').way(10, 0, 'ritmo').gap(12).way(1.5, 0, 'salta').rest(3).ground(5)
    .giant('flauto', 14, -5, 2.8).ledge(6, 9, -3).ledge(18, 21, -3).arena('Flauto', { need: 6, waves: ['fischio', 'larsen', 'crepitio', 'ronzio', 'fischio'], atOnce: 3, reward: 'flauto' }).frag(-8.5, -3)
    .cp('Quarto sigillo', 1.5).sign(3, -5, 'Una media').seal(6, 'semiminima').fermata(9).way(8).ledge(9, 11, -4).frag(10, -4).ground(13).way(-1.5)
    .giant('canne', 14, -5, 3).ledge(5, 8, -3).ledge(20, 23, -3).sign(11, -6, 'Si vede solo sul colore: prima dipingi, poi l’accordo')
    .arena('Tacet', { need: 4, waves: ['crepitio', 'fischio'], atOnce: 1, boss: { voices: 2, hp: 4, form: 'tacet', asks: [['semicroma', 'semicroma'], ['semiminima', 'semiminima'], ['semiminima', 'semicroma'], ['semicroma', 'semicroma']] } }).ground(9);
  const l = p.done('Tacet', 'Finale', { pieces: ['timpano', 'martelletto', 'mantice'], companions: ['trombone', 'flauto', 'violino', 'tamburino'] });
  return { ...l, theft: l0, tutti: true };
}

/** Palestra: una postazione per ogni elemento del gioco. Non fa parte della sequenza. */
export function palestra(): Level {
  const p = new Pen(90), again = true;
  p.cp('Note', 3).sign(8, -3.5, 'Tocco breve o lungo: guarda in alto quale nota esce').mon('crepitio', 11, 0, { min: 9, max: 15, again }).ledge(13, 16, -4).ground(18)
    .cp('Ronzio', 2).sign(7, -3.5, 'Colpiscilo quando si assottiglia').mon('ronzio', 9, 0, { min: 7, max: 11, again }).ground(14)
    .cp('Fischio', 2).sign(8, -3.5, 'Note brevi, meglio dopo la picchiata').mon('fischio', 10, -4, { min: 6, max: 14, again }).ground(17)
    .cp('Larsen', 2).sign(7, -3.5, 'Una breve, poi subito una più lunga. Oppure nota e PAUSA').mon('larsen', 8.5, -0.7, { again }).ground(14)
    .cp('Rumore bianco', 2).sign(7, -3.5, 'Solo la semibreve').mon('bianco', 13, 0, { min: 9, max: 15, again }).ground(18)
    .cp('Accordo', 2).sign(7, -3.5, 'Due voci: due note brevi, a tempo col tamburino').mon('cacofonia', 18, 0, { min: 14, max: 21, again }).ground(25)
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
    .arena('Stanza', { need: 6, waves: ['crepitio', 'fischio', 'ronzio', 'crepitio', 'larsen'], atOnce: 2 }).ground(4)
    .cp('Fori', 2.5).giant('flauto', 9, -5, 2.2).sign(3, -3.5, 'Chiusi reggono, aperti no').ground(5).foro(0.5, 0, 3, 0).foro(4.5, 0, 3, 64).foro(8.5, 0, 3, 0).foro(12.5, 0, 3, 64).gap(16)
    .cp('Sigilli', 3).sign(4, -3.5, 'Suona la nota mostrata: risponde il gregario giusto').seal(9, 'semicroma').seal(14, 'semiminima').seal(19, 'minima').seal(24, 'semibreve').ground(27)
    .cp('Silenzio che sale', 2).giant('canne', 7, -9, 2.4).sign(4.5, -3.5, 'Sul colore rallenta').chase(0, 14, 5, -13).tower(4).ground(8)
    .cp('Pozza', 3).sign(4, -3.5, 'Con la testa sotto perdi fiato, e i gregari non ti sentono').ground(8).pool(12, 5, -0.6).mon('crepitio', 4, 0, { min: 3, max: 6, again }).ground(8)
    .cp('Cascata', 3).sign(4, -3.5, 'L’acqua accorcia le note e spegne le brevi. Aspetta che smetta').falls(8, 0).mon('bianco', 15, 0, { min: 13, max: 17, again }).ground(20)
    .cp('Pendoli', 3).sign(4, -3.5, 'Sali quando arriva').ground(7).swing(5, -0.5).swing(12, -0.5, 128, 9, 4, { w: 2.4, frail: true }).gap(17).ground(8).piece('timpano', -900);
  // una stanza per ogni mostro finale, presa dal suo schema
  for (const make of [ottantotto, fanfara, respiro, canne, riflessi, swing, tacet]) {
    const q = make().arenas.find((r) => r.boss)!, f = q.boss!.form, name = make().checkpoints[q.cp]!.name;
    if (f === 'piano') p.ledge(6, 9, -4); else if (f === 'ottoni') p.ledge(3, 6, -3).ledge(11, 14, -3); else if (f === 'organo') p.ledge(13, 16, -3).ledge(13, 16, -6);
    else if (f === 'riflesso') p.ledge(5, 8, -3).ledge(19, 22, -3).falls(13.4, 0); else if (f === 'tacet') p.ledge(5, 8, -3).ledge(20, 23, -3);
    p.arena(name, { need: q.need, waves: q.waves, atOnce: q.atOnce, boss: q.boss! }).ground(6);
  }
  const l = p.done('Palestra', 'prove', { pieces: ['timpano', 'martelletto', 'mantice'], companions: ['flauto', 'trombone', 'violino', 'tamburino'] });
  return { ...l, exit: { x: -9999, y: -9999 }, gym: true };
}

export const LEVELS: readonly (() => Level)[] = [ouverture, ottantotto, fanfara, respiro, canne, riflessi, swing, tacet];
