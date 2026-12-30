import { askNow, body, HUSH, hazards, heart, holeX, newBoss, openFor, soonOpen, startX, stepBoss, twinRect, weight } from './bosses.ts';
import {
  ACCEL, BAR, BEAT_WINDOW, CELL, CHORD_WINDOW, COYOTE, DETUNED, DOUBLE_V, DRUM_GRACE, DUET_WINDOW, ECHO_WAIT, ENERGY_DRAIN, ENERGY_MAX,
  ENERGY_MIN, ENERGY_REGEN, FP, FRAG_ALL, FRAG_SCORE, GLIDE, GRAVITY, HAND, INVULN, JUMP_BUFFER, JUMP_CUT, JUMP_V, MAX_BAND, MAX_FALL, MAX_HEALTH, MAX_RESTS, OFFBEAT, BREATH, FALLS_ON, FALLS_PERIOD, SWING_GONE, SWING_HOLD,
  PLAYER_H, PLAYER_W, QUARTER, REGEN_DELAY, REPLY, REST_TICKS, RUN, RUN_PLAYING, SILENCE, SPAWN_TICKS, START_LIVES, STROKE_V, SWING_CUT, TILE, WATER_FALL, WATER_G, px,
} from './const.ts';
import { stringY, surfaceCells, tileAt, type ArenaDef, type HornDef, type KeysDef, type Level, type MonsterDef, type Rect, type SwingDef, type WaterDef } from './level.ts';
import {
  MONSTERS, NOTES, NO_INPUT, NOTE_ORDER, noteForHold, REPLIES, tintOf,
  type Companion, type CompanionKind, type GameEvent, type Heard, type Input, type Monster, type NoteKind, type Piece, type Player, type Shot, type Vec, type Voice,
} from './types.ts';

export type Status = 'gioco' | 'vinto' | 'perso';
export type HornState = 'riposo' | 'gonfia' | 'soffia';

const TFP = TILE * FP;
const HALF_W = (PLAYER_W / 2) * FP;
const DRUM_V = { cassa: [px(-12.5), px(-17)], rullante: [px(-8.5), px(-12.5)] } as const;
const PITCH_BAND = 48;

/** L'altezza nel mondo decide la nota (0..4) e l'ottava. */
export function pitchAt(level: Level, yFp: number): number {
  return Math.max(0, Math.floor((level.h * TILE - yFp / FP) / PITCH_BAND));
}

/** Il Ronzio è scoperto solo quando si assottiglia, due volte per battuta. */
export function humOpen(beat: number, phase: number): boolean {
  const k = (beat + phase) % 64;
  return k <= 12 || k >= 52;
}

/** Il foro è aperto mezza battuta su una, o meno se `closed` lo dice. */
export const lidOpen = (d: KeysDef, beat: number): boolean => (beat + (d.offset ?? 0)) % BAR >= (d.closed ?? 64);

/** Quante delle durate richieste sono coperte, ognuna da una voce diversa. */
export function covered(voices: readonly Heard[], ask: readonly NoteKind[]): number {
  const left = [...voices];
  return ask.filter((k) => { const i = left.findIndex((v) => v.k === k); if (i < 0) return false; left.splice(i, 1); return true; }).length;
}

/** Il tasto è su? In swing i pari stanno su più a lungo dei dispari. */
export const keyUp = (l: Level, beat: number, k: number): boolean => (beat % BAR < (l.shuffle ? SWING_CUT : 64)) === (k % 2 === 0);

/** Scarto in tick dal punto che dà il bonus: il battere, o il levare in swing. */
export function beatOffset(l: Level, beat: number): number {
  const k = (beat - (l.shuffle ? OFFBEAT : 0) + QUARTER * 4) % QUARTER;
  return k <= QUARTER / 2 ? k : k - QUARTER;
}

/** La cascata scorre? Senza `offset` sempre, altrimenti 150 tick su 256. */
export const flowing = (w: WaterDef, beat: number): boolean => w.kind === 'cascata' && (w.offset === undefined || (beat + w.offset) % FALLS_PERIOD < FALLS_ON);

/** Pedana del pendolo: centro e piano (FP). Una battuta per lato, rallenta agli estremi. */
export function swingAt(d: SwingDef, beat: number): Vec {
  const side = d.side ?? BAR, t = ((beat + d.phase) % (side * 2)) / side, q = t < 1 ? t : 2 - t, dx = d.reach * (2 * q * q * (3 - 2 * q) - 1);
  return { x: px(d.x + dx), y: px(d.y + Math.sqrt(d.len * d.len - dx * dx)) };
}

export function hornState(h: HornDef, beat: number): HornState {
  const k = (beat + h.offset) % BAR;
  if (k < 64) return 'riposo';
  return k < 88 ? 'gonfia' : 'soffia';
}

const overlap = (a: Rect, b: Rect): boolean => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;

export function hornRect(h: HornDef): Rect {
  if (h.dir === 'su') return { l: (h.x - h.width / 2) * FP, r: (h.x + h.width / 2) * FP, t: (h.y - h.reach) * FP, b: h.y * FP };
  return h.dir === 'giu'
    ? { l: (h.x - h.width / 2) * FP, r: (h.x + h.width / 2) * FP, t: h.y * FP, b: (h.y + h.reach) * FP }
    : { l: (h.x - h.reach) * FP, r: h.x * FP, t: (h.y - h.width / 2) * FP, b: (h.y + h.width / 2) * FP };
}

const scaled = (r: Rect): Rect => ({ l: r.l * FP, t: r.t * FP, r: r.r * FP, b: r.b * FP });
const inside = (r: Rect, x: number, y: number): boolean => x > r.l && x < r.r && y > r.t && y < r.b;
const toward = (v: number, target: number, step: number): number => (v < target ? Math.min(target, v + step) : Math.max(target, v - step));

/** pausa fra un rumore piccolo e l'altro negli scontri finali con una forma */
const BOSS_WAIT = 360;

export interface ArenaState {
  phase: 'attesa' | 'attiva' | 'piena'; done: number; next: number; wait: number;
  /** celle ancora mute e totale: la stanza è piena quando sono finite */
  cells: number[]; total: number;
}
interface Hit { kind: NoteKind; pitch: number; onBeat: boolean; noteId: number; voice: Voice; y?: number; from?: Shot['from']; soaked?: boolean }

export class Sim {
  readonly level: Level;
  /** tick assoluto e orologio musicale: il secondo si ferma durante la pausa (SR-040) */
  tick = 0; beat = 0;
  status: Status = 'gioco';
  players: Player[] = [];
  shots: Shot[] = [];
  monsters: Monster[] = [];
  /** vibrazione residua per corda, contatto residuo per tamburo */
  stringVib: number[]; stringBend: number[]; drumHit: number[];
  fermateLeft: boolean[];
  restsLeft: boolean[];
  readonly pieces: Record<Piece, boolean> = { timpano: false, martelletto: false, mantice: false };
  companions: Companion[] = [];
  /** chi aspetta al leggio quando l'orchestra è al completo */
  bench: CompanionKind[] = [];
  seals: { open: boolean; voices: Heard[]; t: number }[];
  chases: { y: number; state: 'fermo' | 'sale' | 'finito' }[];
  escortHits = 0;
  /** pendoli: posizione attuale e spostamento dell'ultimo tick */
  swings: Vec[]; private swingBy: Vec[];
  /** pendoli fragili: tick di carico, negativi mentre la pedana è giù */
  swingLoad: number[];
  fragsLeft: boolean[];
  private stolen = false; private atStand = false;
  private readonly counted: Uint8Array;
  arenas: ArenaState[];
  /** scostamento verticale di ogni tasto (FP, positivo in giù) e tasto premuto per gruppo */
  keyOff: number[][]; keyDown: number[][];
  private trail: Vec[] = [];
  /** aiuti della palestra, sempre spenti negli schemi */
  readonly aids = { safe: false, energy: false, rests: false };
  private respawns: { def: number; t: number }[] = [];
  score = 0; kills = 0;
  readonly cw: number; readonly ch: number;
  /** 0 = grigio, 1..20 = tinta */
  paint: Uint8Array;
  readonly surface: Uint8Array; readonly surfaceTotal: number; surfaceDone = 0;
  events: GameEvent[] = [];
  private nextId = 1;

  constructor(level: Level, playerCount: 1 | 2 = 1, startCheckpoint = 0) {
    this.level = level;
    this.cw = (level.w * TILE) / CELL; this.ch = (level.h * TILE) / CELL;
    this.paint = new Uint8Array(this.cw * this.ch);
    this.counted = new Uint8Array(this.cw * this.ch);
    this.surface = surfaceCells(level);
    this.surfaceTotal = this.surface.reduce((a, b) => a + b, 0);
    this.stringVib = level.strings.map(() => 0);
    this.stringBend = level.strings.map(() => 0);
    this.drumHit = level.drums.map(() => 0);
    this.fermateLeft = level.fermate.map(() => true);
    if (level.gym) Object.assign(this.aids, { safe: true, rests: true });
    this.restsLeft = level.rests.map(() => true);
    this.keyOff = level.keys.map((k) => Array.from({ length: k.n }, () => 0));
    this.keyDown = level.keys.map(() => []);
    this.arenas = level.arenas.map((a) => ({ phase: a.cp < startCheckpoint ? 'piena' : 'attesa', done: a.cp < startCheckpoint ? a.need : 0, next: 0, wait: 0, cells: [], total: 1 }));
    this.seals = level.seals.map((s) => ({ open: s.cp < startCheckpoint, voices: [], t: 0 }));
    this.chases = level.chases.map((c) => ({ y: px(c.from), state: 'fermo' }));
    this.swings = level.swings.map((d) => swingAt(d, 0)); this.swingBy = level.swings.map(() => ({ x: 0, y: 0 }));
    this.swingLoad = level.swings.map(() => 0);
    this.fragsLeft = level.frags.map(() => true);
    this.stolen = level.theft === undefined || startCheckpoint > 0;
    for (const k of level.start.pieces) this.pieces[k] = true;
    if (level.piece && level.piece.cp < startCheckpoint) this.pieces[level.piece.kind] = true;
    const cp = level.checkpoints[startCheckpoint] ?? level.checkpoints[0]!;
    for (let i = 0; i < playerCount; i++) {
      this.players.push({
        id: i as 0 | 1, x: px(cp.x - i * 30), y: px(cp.y), vx: 0, vy: 0, face: 1, ground: 'terra', stringId: -1, swingId: -1, wet: false,
        coyote: 0, jumpBuf: 0, fullJump: false, drumId: -1, drumGrace: 0, canDouble: false, hardLanding: 0,
        health: MAX_HEALTH, lives: START_LIVES, invuln: 0, respawn: 0, out: false,
        holding: false, hold: 0, pitch: 0, onBeat: false, bladeHits: [],
        rests: 0, resting: 0, noteId: 0, restBuf: 0, energy: ENERGY_MAX, regenWait: 0, pull: 0,
        prev: { ...NO_INPUT }, checkpoint: startCheckpoint,
      });
    }
    level.monsters.forEach((d, i) => this.addMonster(d, i));
    if (level.theft === undefined || startCheckpoint === 0) for (const k of level.start.companions) this.join(k);
    level.arenas.forEach((a) => { if (a.cp < startCheckpoint && a.reward) this.join(a.reward); });
    this.events = [];
  }

  private addMonster(d: MonsterDef, def: number, arena = -1, born = 0): Monster {
    const m: Monster = {
      id: this.nextId++, kind: d.kind, x: px(d.x), y: px(d.y), vx: 0, vy: 0, hp: MONSTERS[d.kind].hp, face: -1,
      phase: d.phase, minX: px(d.min), maxX: px(d.max), homeY: px(d.y), perch: d.perch ?? -1, arena, def, born,
      falling: 0, hurt: 0, clang: 0, stun: 0, echoIn: 0, echoKind: 'semicroma', echoPitch: 0, echoNote: 0, voices: [], need: 0, asks: null, full: 0, escort: false, form: 'cacofonia', boss: null,
    };
    this.monsters.push(m);
    if (born > 0) this.events.push({ t: 'spawn', kind: d.kind, x: m.x, y: m.y });
    return m;
  }
  private join(kind: CompanionKind): void {
    if (this.companions.some((c) => c.kind === kind)) return;
    const p = this.players[0]!;
    this.bench = this.bench.filter((k) => k !== kind);
    // al completo: chi sta in coda va al leggio, il nuovo si mette davanti
    if (this.companions.length >= MAX_BAND && !this.level.gym && !this.level.tutti) this.bench.push(this.companions.pop()!.kind);
    this.companions.unshift({ kind, x: p.x - px(30), y: p.y - px(30), face: 1, state: 'segue', t: 0, reply: 0, pitch: 0, onBeat: false, invuln: 60, mute: 0 });
    this.events.push({ t: 'companion', kind, how: 'nuovo', x: p.x, y: p.y });
  }

  /** palestra: aggiunge o toglie un gregario */
  setCompanion(kind: CompanionKind, on: boolean): void { if (on) this.join(kind); else this.companions = this.companions.filter((c) => c.kind !== kind); }

  /** palestra: porta a una postazione e rimette a posto rumori e stanze */
  visit(i: number): void {
    const p = this.players[0]!;
    if (p.holding) this.events.push({ t: 'noteStop', player: 0, kind: noteForHold(p.hold), pitch: p.pitch, cancelled: true });
    this.monsters = []; this.shots = []; this.respawns = []; this.trail = [];
    this.arenas = this.level.arenas.map(() => ({ phase: 'attesa', done: 0, next: 0, wait: 0, cells: [], total: 1 }));
    this.seals = this.level.seals.map(() => ({ open: false, voices: [], t: 0 }));
    this.chases = this.level.chases.map((c) => ({ y: px(c.from), state: 'fermo' }));
    this.level.monsters.forEach((d, k) => this.addMonster(d, k));
    p.checkpoint = i; p.holding = false; p.resting = 0; p.respawn = 0; p.health = MAX_HEALTH;
    this.placeAtCheckpoint(p);
    // scia già distesa: l'orchestra compare in fila, non addosso
    this.trail = Array.from({ length: 64 }, (_, k) => ({ x: p.x - px(2.5 * k), y: p.y - px(28) }));
    this.companions.forEach((c, k) => { const q = this.trail[13 * (k + 1)]!; Object.assign(c, { state: 'segue', reply: 0, x: q.x, y: q.y }); });
  }

  get hasPiece(): boolean { return !this.level.piece || this.pieces[this.level.piece.kind]; }
  get frags(): number { return this.fragsLeft.filter((q) => !q).length; }
  get frozen(): boolean { return this.players.some((p) => p.resting > 0); }
  get colour(): number { return this.surfaceTotal === 0 ? 0 : this.surfaceDone / this.surfaceTotal; }
  get checkpoint(): number { return Math.max(...this.players.map((p) => p.checkpoint)); }
  active(p: Player): boolean { return !p.out && p.respawn === 0; }

  step(inputs: readonly Input[]): void {
    this.events = [];
    if (this.status !== 'gioco') return;
    this.tick++;
    const wasFrozen = this.frozen;
    this.stepKeys();
    this.level.swings.forEach((d, i) => { const a = this.swings[i]!, b = d.arena === undefined ? swingAt(d, this.beat) : this.weightSpot(d.arena); this.swingBy[i] = { x: b.x - a.x, y: b.y - a.y }; this.swings[i] = b;
      const load = this.swingLoad[i]!, on = this.players.some((p) => p.ground === 'pendolo' && p.swingId === i && this.active(p));
      if (!d.frail || this.frozen) return;
      if (load < 0) this.swingLoad[i] = load + 1;
      else if (!on) this.swingLoad[i] = Math.max(0, load - 2);
      else if (load + 1 < SWING_HOLD) this.swingLoad[i] = load + 1;
      else { this.swingLoad[i] = -SWING_GONE; this.events.push({ t: 'snap', x: b.x, y: b.y }); for (const p of this.players) if (p.ground === 'pendolo' && p.swingId === i) { p.ground = 'aria'; p.vy = 0; } }
    });
    if (!this.frozen) for (const m of this.monsters) if (m.boss?.form === 'ottoni' && m.boss.ph === 1 && m.stun === 0 && m.born === 0) this.inhale(m);
    this.players.forEach((p, i) => this.stepPlayer(p, inputs[i] ?? NO_INPUT));
    if (wasFrozen !== this.frozen) this.events.push({ t: this.frozen ? 'restStart' : 'restStop' });
    if (!this.frozen) {
      this.beat++;
      for (const m of this.monsters) this.stepMonster(m);
      this.stepArenas();
      this.stepChases();
      this.stepRespawns();
      this.level.horns.forEach((h, id) => {
        if ((this.beat + h.offset) % BAR === 88) this.events.push({ t: 'puff', id });
      });
    }
    this.stepCompanions();
    this.stepShots();
    this.contacts();
    this.companionContacts();
    this.stepStands();
    this.monsters = this.monsters.filter((m) => m.hp > 0);
    const dec = (a: number[]): void => { for (let i = 0; i < a.length; i++) if (a[i]! > 0) a[i]!--; };
    dec(this.stringVib); dec(this.stringBend); dec(this.drumHit);
    this.regroup();
  }

  // ---------------------------------------------------------------- colore

  colourDisc(xFp: number, yFp: number, radius: number, pitch: number, kind: NoteKind): void {
    const cx = xFp / FP, cy = yFp / FP, tint = tintOf(pitch, kind);
    const x0 = Math.max(0, Math.floor((cx - radius) / CELL)), x1 = Math.min(this.cw - 1, Math.floor((cx + radius) / CELL));
    const y0 = Math.max(0, Math.floor((cy - radius) / CELL)), y1 = Math.min(this.ch - 1, Math.floor((cy + radius) / CELL));
    // nelle stanze silenziose non ancora piene le note non lasciano colore
    const mute = this.level.arenas.filter((a, i) => this.arenas[i]!.phase !== 'piena' && a.boss?.form !== 'tacet').map((a) => a.area);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px0 = x * CELL + CELL / 2, py0 = y * CELL + CELL / 2, dx = px0 - cx, dy = py0 - cy;
      if (dx * dx + dy * dy > radius * radius || mute.some((r) => inside(r, px0, py0))) continue;
      this.paintCell(y * this.cw + x, tint);
    }
  }
  /** Tacet: il colore sotto e attorno a lui sparisce */
  erase(x: number, radius: number): void {
    const a = this.level.arenas.find((q, i) => q.boss?.form === 'tacet' && this.arenas[i]!.phase === 'attiva')?.area;
    if (!a) return;
    const x0 = Math.floor(Math.max(a.l, x - radius) / CELL), x1 = Math.ceil(Math.min(a.r, x + radius) / CELL);
    for (let y = Math.floor(a.t / CELL); y < a.b / CELL; y++) for (let k = x0; k < x1; k++) this.paint[y * this.cw + k] = 0;
  }
  /** almeno metà del suolo sotto Tacet, largo quattro passi, è colorata */
  coloured(m: Monster): boolean {
    const y = Math.floor((m.y / FP - 1) / CELL), x0 = Math.floor((m.x / FP - 64) / CELL); let on = 0;
    for (let k = 0; k < 8; k++) if (this.paint[y * this.cw + x0 + k]) on++;
    return on >= 4;
  }
  /** tick prima che la cascata della stanza riparta, 0 se scorre */
  fallsStop(): number {
    const a = this.level.arenas.find((q) => q.boss?.form === 'riflesso')?.area, w = a && this.level.waters.find((q) => q.kind === 'cascata' && q.l > a.l && q.r < a.r);
    if (!w) return 0;
    const k = (this.beat + (w.offset ?? 0)) % FALLS_PERIOD;
    return k < FALLS_ON ? 0 : FALLS_PERIOD - k;
  }
  /** nota nera: lenta, ad altezza di mano, si salta o si taglia. L'acqua non la ferma */
  blackNote(x: number, y: number, dir: number): void {
    this.shots.push({ id: this.nextId++, from: 'mostro', voice: 'g0', noteId: 0, x: px(x), y: px(y), vx: dir * px(4), vy: 0, kind: 'semicroma', pitch: 0, life: 200, onBeat: false, hits: [] });
    this.events.push({ t: 'echo', pitch: 0 });
  }
  private weightSpot(arena: number): Vec {
    const m = this.monsters.find((q) => q.arena === arena && q.boss?.form === 'metronomo' && q.hp > 0 && q.born === 0);
    if (!m) return { x: px(-999), y: px(-999) };
    const w = weight(m); return { x: Math.round(w.x * FP), y: Math.round((w.y - 20) * FP) };
  }
  /** il Bombardone prende fiato: tira i giocatori piano e curva le note verso la campana */
  private inhale(m: Monster): void {
    for (const p of this.players) if (this.active(p)) p.pull = Math.sign(m.x - p.x);
    const c = heart(m);
    for (const s of this.shots) if (s.from !== 'mostro' && Math.abs(px(c.x) - s.x) < px(TILE * 9)) { s.vy = Math.trunc(s.vy * 0.8 + (px(c.y) - s.y) * 0.02); s.life = Math.max(s.life, 8); }
  }
  private paintCell(i: number, tint: number): void {
    // conta la prima volta: il silenzio cancella il colore, non il merito
    if (this.surface[i] && !this.counted[i]) { this.counted[i] = 1; this.surfaceDone++; this.score += 10; }
    this.paint[i] = tint;
  }

  // ---------------------------------------------------------------- stanze silenziose

  private stepArenas(): void {
    this.level.arenas.forEach((a, i) => {
      const s = this.arenas[i]!;
      if (s.phase === 'attesa') {
        const r = scaled(a.area), who = this.players.find((p) => this.active(p) && p.x > r.l + px(TILE * 2.6) && p.x < r.r - px(16) && p.y > r.t && p.y < r.b);
        if (who) this.startArena(a, s, i, who);
        return;
      }
      if (s.phase !== 'attiva') return;
      const mine = this.monsters.filter((m) => m.arena === i && m.kind !== 'cacofonia' && m.hp > 0).length;
      const form = a.boss?.form;
      if (form && mine > 0) return;
      if (s.wait > 0) s.wait--;
      else if (mine < a.atOnce && (!a.boss || this.tick % 4 === 0)) {
        const kind = a.waves[s.next % a.waves.length]!;
        // compare lontano dai giocatori
        const far = (v: Vec): number => Math.min(...this.players.filter((p) => this.active(p)).map((p) => Math.abs(p.x / FP - v.x)), 9999);
        const at = [...a.spawns].sort((u, v) => Number(far(v) > 170) - Number(far(u) > 170))[s.next % 2]!;
        const floor = a.floor + this.rideOf(i) / FP;
        this.addMonster({
          kind, x: at.x, y: kind === 'fischio' ? floor - 140 : kind === 'larsen' ? floor - 22 : floor,
          min: a.area.l + 40, max: a.area.r - 40, phase: (s.next * 37) % 128,
        }, -1, i, SPAWN_TICKS);
        s.next++; s.wait = form ? BOSS_WAIT : a.boss ? 260 : 50;
      }
    });
  }

  private startArena(a: ArenaDef, s: ArenaState, id: number, who: Player): void {
    // chi entra saltando sopra il ritornello rinascerebbe fuori dalla porta chiusa
    if (!this.level.gym) for (const q of this.players) q.checkpoint = Math.max(q.checkpoint, a.cp);
    s.phase = 'attiva'; s.wait = a.boss?.form ? BOSS_WAIT : 40;
    const r = a.area;
    for (let y = Math.floor(r.t / CELL); y < r.b / CELL; y++) for (let x = Math.floor(r.l / CELL); x < r.r / CELL; x++) {
      const i = y * this.cw + x;
      if (!this.surface[i] && tileAt(this.level, x >> 1, y >> 1) !== 0) continue;
      if (this.counted[i]) { this.counted[i] = 0; this.surfaceDone--; }
      this.paint[i] = 0; s.cells.push(i);
    }
    s.total = s.cells.length;
    const R = scaled(r);
    for (const p of this.players) if (this.active(p) && !inside(R, p.x, p.y - 1)) Object.assign(p, { x: who.x, y: who.y, vx: 0, vy: 0, ground: who.ground, invuln: 40 });
    if (a.boss) {
      // non arriva mai a chiudere il giocatore contro la porta
      const m = this.addMonster({ kind: 'cacofonia', x: startX(a.boss.form ?? 'cacofonia', a), y: a.floor, min: a.area.l + 400, max: a.area.r - 80, phase: 0 }, -1, id, SPAWN_TICKS * 2);
      // gli accordi riusciti durante la salita valgono già qui
      const early = Math.min(this.escortHits, a.boss.hp - 1);
      this.monsters.forEach((q) => { if (q.escort) q.hp = 0; });
      m.hp = a.boss.hp - early; m.full = a.boss.hp; m.need = a.boss.voices; m.asks = a.boss.asks ?? null;
      const form = a.boss.form ?? 'cacofonia'; m.form = form; if (form !== 'cacofonia') m.boss = newBoss(form, a);
      for (let k = 0; k < early; k++) this.fillArena(id, m.x, m.y, 18);
    }
    this.events.push({ t: 'arenaStart', id, boss: !!a.boss });
  }

  /** Una quota della stanza si colora a partire dal rumore intonato: le celle mute più vicine. */
  private fillArena(id: number, x: number, y: number, tint: number): void {
    const a = this.level.arenas[id], s = this.arenas[id];
    if (!a || !s || s.phase !== 'attiva') return;
    s.done++;
    const cx = x / FP / CELL, cy = y / FP / CELL, n = s.done >= a.need ? s.cells.length : Math.ceil(s.total / a.need);
    const d = (i: number): number => (i % this.cw - cx) ** 2 + (Math.floor(i / this.cw) - cy) ** 2;
    s.cells.sort((u, v) => d(u) - d(v) || u - v);
    for (const i of s.cells.splice(0, n)) this.paintCell(i, tint);
    if (s.done < a.need) return;
    s.phase = 'piena';
    for (const m of this.monsters) if (m.arena === id && m.hp > 0) this.intone(m, 0);
    if (a.reward) this.join(a.reward);
    for (const p of this.players) if (this.active(p)) p.health = Math.min(MAX_HEALTH, p.health + 1);
    this.events.push({ t: 'arenaEnd', id, boss: !!a.boss });
  }

  /** di quanto è scesa la stanza (FP) */
  private rideOf(arena: number): number {
    const g = this.level.keys.findIndex((k) => k.mode === 'zattera' && k.arena === arena);
    return g < 0 ? 0 : this.keyOff[g]![0]!;
  }

  // ---------------------------------------------------------------- silenzio che sale

  private stepChases(): void {
    this.level.chases.forEach((c, i) => {
      const s = this.chases[i]!, lead = this.players.filter((p) => this.active(p) && p.x > px(c.l) && p.x < px(c.r) && p.y < px(c.from + TILE)).sort((a, b) => a.y - b.y)[0];
      if (s.state === 'fermo') {
        if (!lead || lead.y > px(c.from - TILE * 5) || lead.y < px(c.top - TILE * 2)) return;
        s.state = 'sale'; this.events.push({ t: 'silence' });
        if (c.escort) {
          const m = this.addMonster({ kind: 'cacofonia', x: (c.l + c.r) / 2, y: lead.y / FP - 120, min: c.l + 70, max: c.r - 70, phase: 0 }, -1, -1, SPAWN_TICKS * 2);
          m.escort = true; m.hp = 99; m.need = 2; m.form = 'organo';
        }
        return;
      }
      if (s.state === 'finito') return;
      // rallenta sul colore: guarda le quattro righe che sta per coprire
      const x0 = Math.floor(c.l / CELL), x1 = Math.ceil(c.r / CELL), row = Math.floor(s.y / FP / CELL);
      let on = 0, all = 0;
      for (let y = Math.max(0, row - 4); y < row; y++) for (let x = x0; x < x1; x++) { if (tileAt(this.level, x >> 1, y >> 1) === 1) continue; all++; if (this.paint[y * this.cw + x]) on++; }
      const far = lead && s.y - lead.y > px(TILE * 13);
      s.y -= far ? px(1.5) : Math.trunc(px(SILENCE) * (1 - 0.7 * (all ? on / all : 0)));
      for (let y = row; y < Math.min(this.ch, row + 3); y++) for (let x = x0; x < x1; x++) if (y * CELL * FP > s.y) this.paint[y * this.cw + x] = 0;
      if (s.y <= px(c.top)) { s.y = px(c.top); s.state = 'finito'; this.monsters.forEach((m) => { if (m.escort) m.hp = 0; }); }
      for (const p of this.players) if (this.active(p) && p.x > px(c.l) && p.x < px(c.r) && p.y - px(10) > s.y) this.hurt(p, 0, true);
    });
  }

  // ---------------------------------------------------------------- sigilli

  sealRect(i: number): Rect { const d = this.level.seals[i]!; return scaled({ l: d.x, r: d.x + TILE, t: d.y - d.h, b: d.y }); }
  private hitSeals(s: Shot): void {
    const r = this.shotRect(s);
    this.level.seals.forEach((d, i) => {
      const q = this.seals[i]!;
      if (q.open || s.hits.includes(-1 - i) || !overlap(r, this.sealRect(i))) return;
      s.hits.push(-1 - i);
      if (s.kind !== d.ask) { this.events.push({ t: 'clang', x: px(d.x), y: s.y }); return; }
      q.voices = q.voices.filter((v) => v.v !== s.voice && this.tick - v.t <= DUET_WINDOW);
      q.voices.push({ v: s.voice, t: this.tick, k: s.kind });
      if (q.voices.length < 2) { this.events.push({ t: 'voice', x: px(d.x + 16), y: s.y, n: 1, of: 2 }); return; }
      q.open = true; q.voices = []; q.t = this.level.gym ? 150 : 0; this.score += 500;
      this.colourDisc(px(d.x), s.y, 170, s.pitch, s.kind);
      this.events.push({ t: 'seal', ask: d.ask, x: px(d.x + 16), y: s.y });
    });
  }

  private stepRespawns(): void {
    for (const q of this.seals) if (q.t > 0 && --q.t === 0) q.open = false;
    for (const r of this.respawns) if (--r.t === 0) this.addMonster(this.level.monsters[r.def]!, r.def, -1, SPAWN_TICKS);
    this.respawns = this.respawns.filter((r) => r.t > 0);
  }

  // ---------------------------------------------------------------- tasti

  keyRect(g: number, k: number): Rect {
    const d = this.level.keys[g]!, l = (d.x + k * d.w) * FP, t = d.y * FP + this.keyOff[g]![k]!;
    return { l, r: l + d.w * FP, t, b: t + d.h * FP };
  }

  /** un foro aperto non regge e non blocca */
  solidKey(g: number): boolean {
    const d = this.level.keys[g]!;
    if (d.mode === 'tana') return !this.lairOpen(d.arena!, d.x + d.w / 2);
    return d.mode !== 'foro' || !lidOpen(d, this.beat);
  }
  /** il coperchio da cui è uscito l'Affanno, testa o coda */
  lairOpen(arena: number, x: number): boolean {
    const b = this.monsters.find((m) => m.arena === arena && m.boss?.form === 'flauto' && m.hp > 0 && m.stun === 0 && m.born === 0)?.boss;
    return !!b && b.ph > 0 && [b.hole, b.tail].some((h) => h >= 0 && Math.abs(holeX(b, h) - x) < 4);
  }

  private stepKeys(): void {
    this.level.keys.forEach((d, g) => {
      if (d.mode === 'foro' || d.mode === 'tana') return;
      const off = this.keyOff[g]!, down = this.keyDown[g]!;
      for (let k = 0; k < d.n; k++) {
        if (d.mode === 'tempo') off[k] = toward(off[k]!, keyUp(this.level, this.beat, k) ? 0 : px(d.travel), px(5));
        else if (d.mode === 'bocca') off[k] = toward(off[k]!, down.includes(k) && this.monsters.some((m) => m.arena === d.arena && m.boss?.lit === k && m.boss.ph >= 2) ? px(d.travel) : 0, px(2));
        else if (d.mode === 'altalena') // rilasciati tornano lenti: chi salta trova ancora alto il tasto vicino
          off[k] = toward(off[k]!, down.length === 0 ? 0 : px(down.includes(k) ? d.travel : -d.travel), down.length === 0 ? px(0.4) : px(1.5));
        else if (d.mode === 'zattera') {
          const a = this.arenas[d.arena ?? 0]!, need = this.level.arenas[d.arena ?? 0]!.need, was = off[k]!;
          off[k] = toward(was, Math.trunc((px(d.travel) * a.done) / need), px(2));
          const by = off[k]! - was;
          if (by) for (const m of this.monsters) if (m.arena === d.arena) { m.y += by; m.homeY += by; }
        } else if (this.arenas[d.arena ?? 0]?.phase === 'piena') off[k] = toward(off[k]!, down.length ? px(-d.travel) : 0, px(2));
      }
      this.keyDown[g] = [];
    });
  }

  /** tasto più alto sotto al corpo entro `reach`, oppure niente */
  private keyUnder(x: number, feet: number, reach: number): { g: number; k: number; top: number } | null {
    let best: { g: number; k: number; top: number } | null = null;
    for (let g = 0; g < this.keyOff.length; g++) for (let k = 0; k < this.keyOff[g]!.length; k++) {
      if (!this.solidKey(g)) continue;
      const r = this.keyRect(g, k);
      if (x + HALF_W <= r.l || x - HALF_W >= r.r || Math.abs(r.t - feet) > reach) continue;
      if (!best || r.t < best.top) best = { g, k, top: r.t };
    }
    return best;
  }
  private standOnKey(p: Player, q: { g: number; k: number; top: number }): void {
    if (p.ground !== 'tasto') this.events.push({ t: 'key', group: q.g, key: q.k });
    p.y = q.top; p.vy = 0; p.ground = 'tasto'; p.drumId = -1;
    const d = this.level.keys[q.g]!, k = Math.floor((p.x / FP - d.x) / d.w);
    this.keyDown[q.g]!.push(Math.max(0, Math.min(d.n - 1, k)));
  }

  // ---------------------------------------------------------------- giocatore

  private solidRow(x: number, feet: number): boolean {
    // colonna di tile occupata dal corpo con i piedi a `feet`
    const t0 = Math.floor((feet - PLAYER_H * FP) / TFP), t1 = Math.floor((feet - 1) / TFP);
    const c0 = Math.floor((x - HALF_W) / TFP), c1 = Math.floor((x + HALF_W - 1) / TFP);
    for (let ty = t0; ty <= t1; ty++) for (let tx = c0; tx <= c1; tx++) if (tileAt(this.level, tx, ty) === 1) return true;
    const b: Rect = { l: x - HALF_W, r: x + HALF_W, t: feet - PLAYER_H * FP, b: feet - 1 };
    for (let g = 0; g < this.keyOff.length; g++) for (let k = 0; k < this.keyOff[g]!.length; k++) if (this.solidKey(g) && overlap(b, this.keyRect(g, k))) return true;
    return this.closedDoors().some((d) => overlap(b, d));
  }

  closedDoors(): Rect[] {
    return this.level.seals.flatMap((_, i) => (this.seals[i]!.open ? [] : [this.sealRect(i)])).concat(this.level.arenas.flatMap((a, i) => {
      const f = this.arenas[i]!.phase;
      return f === 'piena' ? [] : [...a.exits, ...(f === 'attiva' ? a.doors : [])].map(scaled);
    }));
  }

  private stepPlayer(p: Player, inp: Input): void {
    const press = (k: keyof Input): boolean => inp[k] && !p.prev[k];
    if (p.out) return;
    if (p.respawn > 0) {
      if (--p.respawn === 0) this.placeAtCheckpoint(p);
      p.prev = { ...inp };
      return;
    }
    if (p.invuln > 0) p.invuln--;
    const stunned = p.invuln > INVULN - 14;

    const was = p.wet;
    p.wet = this.level.waters.some((w) => w.kind === 'pozza' && inside(scaled(w), p.x, p.y - px(18)));
    if (was !== p.wet) this.events.push({ t: 'splash', x: p.x, y: p.y - px(20) });

    this.stepMusic(p, stunned ? NO_INPUT : inp, press('note') && !stunned, press('rest') && !stunned);

    // moto orizzontale
    const dir = stunned ? 0 : (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    if (dir !== 0 && !p.holding) p.face = dir as 1 | -1;
    let top = p.holding ? RUN_PLAYING : RUN;
    if (p.wet) top = Math.trunc(top * 0.75);
    const under = this.level.waters.find((w) => inside(scaled(w), p.x, p.y - px(PLAYER_H)) && (w.kind === 'pozza' || flowing(w, this.beat)));
    if (under?.kind === 'cascata') { top = Math.trunc(top * 0.5); if (p.ground === 'aria') p.vy += px(0.5); }
    if (p.ground === 'corda') {
      const s = this.level.strings[p.stringId]!;
      const down = Math.sign(s.y2 - s.y1) * Math.sign(s.x2 - s.x1);
      if (dir === down) top = Math.trunc(top * 1.4); // in discesa si scivola
      else if (dir === -down) top = Math.trunc(top * 0.8);
    }
    if (!stunned) {
      const target = dir * top;
      const a = p.ground === 'aria' ? Math.trunc(ACCEL * 0.7) : ACCEL;
      if (p.vx < target) p.vx = Math.min(target, p.vx + a);
      else if (p.vx > target) p.vx = Math.max(target, p.vx - a);
    }

    // salto
    if (press('jump')) p.jumpBuf = JUMP_BUFFER;
    else if (p.jumpBuf > 0) p.jumpBuf--;
    if (p.ground !== 'aria') { p.coyote = COYOTE; p.canDouble = this.pieces.timpano; } else if (p.coyote > 0) p.coyote--;
    if (p.hardLanding > 0) p.hardLanding--;
    let cutting = !inp.jump;
    if (p.drumGrace > 0) {
      p.drumGrace--;
      if (press('jump')) { this.drumBounce(p, p.drumId, true); p.jumpBuf = 0; }
      cutting = false;
    }
    if (p.wet && press('jump') && !stunned) {
      // bracciata; con la testa fuori è un salto vero, per uscire dalla pozza
      const w = this.level.waters.find((q) => q.kind === 'pozza' && p.x > px(q.l) && p.x < px(q.r) && p.y > px(q.t) && p.y < px(q.b + 40));
      p.vy = w && p.y - PLAYER_H * FP < px(w.t + 6) ? JUMP_V : STROKE_V;
      p.ground = 'aria'; p.fullJump = true; p.coyote = 0; p.jumpBuf = 0; p.drumId = -1; p.canDouble = this.pieces.timpano;
      this.events.push({ t: 'jump', double: false });
    } else if (p.jumpBuf > 0 && p.coyote > 0 && !stunned) {
      const boost = p.ground === 'corda' && p.hardLanding > 0;
      p.vy = boost ? Math.trunc(JUMP_V * 1.35) : JUMP_V;
      if (p.ground === 'corda') this.pluck(p.stringId, pitchAt(this.level, p.y), 24);
      p.ground = 'aria'; p.coyote = 0; p.jumpBuf = 0; p.drumId = -1; p.fullJump = false;
      this.events.push({ t: 'jump', double: false });
    } else if (press('jump') && p.ground === 'aria' && p.canDouble && p.drumGrace === 0 && !this.overDrum(p)) {
      p.vy = DOUBLE_V; p.canDouble = false; p.jumpBuf = 0; p.drumId = -1; p.fullJump = true;
      this.events.push({ t: 'jump', double: true });
    }
    // rilasciando presto si salta più basso; tamburo e doppio salto non si tagliano
    if (cutting && !p.fullJump && p.vy < JUMP_CUT && p.drumId < 0 && !stunned) p.vy = JUMP_CUT;

    // tromba che solleva
    if (!this.frozen) for (const h of this.level.horns) {
      if (h.dir !== 'su' || hornState(h, this.beat) !== 'soffia' || !inside(hornRect(h), p.x, p.y - px(4))) continue;
      p.vy = Math.max(px(-9), p.vy - px(1.6)); p.ground = 'aria'; p.fullJump = true; p.coyote = 0; p.canDouble = this.pieces.timpano;
    }

    this.moveX(p);
    this.moveY(p, inp.jump && this.pieces.mantice);
    if (p.y > this.level.h * TFP + px(60)) this.hurt(p, 0, true);
    p.prev = { ...inp };
  }

  /** La nota consuma la riserva di 4/4, la pausa è un oggetto raccolto. */
  private stepMusic(p: Player, inp: Input, pressNote: boolean, pressRest: boolean): void {
    if (pressRest && p.rests === 0 && p.resting === 0) this.events.push({ t: 'noRest' });
    p.restBuf = pressRest && p.rests > 0 ? JUMP_BUFFER : inp.rest ? Math.max(0, p.restBuf - 1) : 0;
    if (p.resting > 0) p.resting--;
    if (!p.holding && p.resting === 0 && p.restBuf > 0) { p.rests--; p.resting = REST_TICKS; p.restBuf = 0; }
    if (!p.holding) {
      if (pressNote && p.energy >= ENERGY_MIN) {
        p.holding = true; p.hold = 0; p.bladeHits = []; p.noteId = this.nextId++;
        p.pitch = pitchAt(this.level, p.y);
        p.onBeat = Math.abs(beatOffset(this.level, this.beat)) <= BEAT_WINDOW;
        this.events.push({ t: 'noteStart', player: p.id, pitch: p.pitch, onBeat: p.onBeat });
      }
    }
    if (this.aids.energy) p.energy = ENERGY_MAX;
    if (this.aids.rests) p.rests = MAX_RESTS;
    if (p.holding) {
      const before = noteForHold(p.hold);
      p.hold++;
      p.energy = Math.max(0, p.energy - ENERGY_DRAIN);
      p.regenWait = REGEN_DELAY;
      const kind = noteForHold(p.hold);
      if (kind !== before) { p.bladeHits = []; this.events.push({ t: 'noteGrow', player: p.id, kind }); }
      this.colourDisc(p.x + p.face * px(NOTES[kind].blade * 0.6), p.y - px(HAND), NOTES[kind].paint * 0.7, p.pitch, kind);
      this.blade(p, kind);
      if (p.energy === 0 || (!inp.note && p.hold >= 6)) this.release(p, kind);
    } else if (p.regenWait > 0) p.regenWait--;
    else if (!this.submerged(p)) p.energy = Math.min(ENERGY_MAX, p.energy + ENERGY_REGEN);
    if (!p.holding && !this.frozen && !this.aids.energy && this.submerged(p)) {
      p.energy = Math.max(0, p.energy - BREATH);
      if (p.energy === 0) this.hurt(p, p.x);
    }
  }
  /** testa sott'acqua: si consuma il fiato e i gregari non sentono */
  submerged(p: Player): boolean { return this.level.waters.some((w) => w.kind === 'pozza' && inside(scaled(w), p.x, p.y - px(PLAYER_H))); }

  private release(p: Player, kind: NoteKind): void {
    const n = NOTES[kind];
    p.holding = false;
    if (p.onBeat) p.energy = Math.min(ENERGY_MAX, p.energy + 24);
    this.shots.push({
      id: this.nextId++, from: 'giocatore', voice: p.id === 0 ? 'g0' : 'g1', noteId: p.noteId, x: p.x + p.face * px(14), y: p.y - px(HAND), vx: p.face * px(n.speed), vy: 0,
      kind, pitch: p.pitch, life: n.life, onBeat: p.onBeat, hits: [],
    });
    this.events.push({ t: 'noteStop', player: p.id, kind, pitch: p.pitch, cancelled: false });
    if (!this.submerged(p)) for (const c of this.companions) if (c.state === 'segue' && c.mute === 0 && c.reply === 0 && REPLIES[c.kind] === kind) { c.reply = REPLY; c.pitch = p.pitch + 2; c.onBeat = p.onBeat; }
  }

  bladeRect(p: Player): Rect {
    const n = NOTES[noteForHold(p.hold)];
    const a = p.x + p.face * px(6), b = p.x + p.face * px(6 + n.blade), y = p.y - px(HAND);
    return { l: Math.min(a, b), r: Math.max(a, b), t: y - px(n.half), b: y + px(n.half) };
  }

  private blade(p: Player, kind: NoteKind): void {
    const r = this.bladeRect(p);
    for (const m of this.monsters) {
      if (m.hp <= 0 || m.born > 0 || p.bladeHits.includes(m.id) || !overlap(r, this.monsterRect(m))) continue;
      if (this.strike(m, { kind, pitch: p.pitch, onBeat: p.onBeat, noteId: p.noteId, voice: p.id === 0 ? 'g0' : 'g1', y: p.y - px(HAND) })) p.bladeHits.push(m.id);
    }
    for (const s of this.shots) if (s.from === 'mostro' && s.life > 0 && overlap(r, this.shotRect(s))) {
      s.life = 0; this.colourDisc(s.x, s.y, 40, p.pitch, kind); this.score += 50;
    }
    this.level.strings.forEach((_, i) => { if (this.touchesString(i, r)) this.pluck(i, p.pitch, 40); });
  }

  private drumUnder(x: number): number {
    return this.level.drums.findIndex((d) => x + HALF_W > d.x * FP && x - HALF_W < (d.x + d.w) * FP);
  }
  /** sta per toccare la pelle: SALTO vale per il tamburo, non per il doppio salto */
  private overDrum(p: Player): boolean {
    const d = this.level.drums[this.drumUnder(p.x)];
    return !!d && p.vy > 0 && p.y <= d.y * FP && p.y + p.vy * JUMP_BUFFER >= d.y * FP;
  }
  private drumBounce(p: Player, id: number, strong: boolean): void {
    const d = this.level.drums[id]!;
    p.vy = DRUM_V[d.kind][strong ? 1 : 0];
    p.ground = 'aria'; p.coyote = 0; p.canDouble = this.pieces.timpano; p.drumId = id;
    p.drumGrace = strong ? 0 : DRUM_GRACE;
    this.drumHit[id] = 20;
    if (strong) this.colourDisc(p.x, d.y * FP, 90, pitchAt(this.level, p.y), 'semiminima');
    this.events.push({ t: 'drum', id, kind: d.kind, strong });
  }

  pluck(id: number, pitch: number, ticks: number): void {
    if (this.stringVib[id]! < 10) this.events.push({ t: 'string', id, pitch });
    this.stringVib[id] = Math.max(this.stringVib[id]!, ticks);
    if (ticks < 40) return;
    for (const m of this.monsters) if (m.perch === id && m.falling === 0) { m.falling = 1; m.vy = px(-6); }
  }

  private touchesString(id: number, r: Rect): boolean {
    const s = this.level.strings[id]!;
    const x0 = Math.max(r.l, Math.min(s.x1, s.x2) * FP), x1 = Math.min(r.r, Math.max(s.x1, s.x2) * FP);
    if (x0 >= x1) return false;
    const a = stringY(s, x0), b = stringY(s, x1);
    return Math.min(a, b) < r.b && Math.max(a, b) > r.t;
  }

  private moveX(p: Player): void {
    const fromX = p.x;
    const pool = p.wet ? this.level.waters.find((w) => w.kind === 'pozza' && inside(scaled(w), p.x, p.y - px(18))) : undefined;
    p.x = Math.max(HALF_W, p.x + p.vx + (pool && !this.frozen ? px(pool.flow ?? 0) : 0) + px(p.pull)); p.pull = 0;
    if (p.ground === 'pendolo') {
      const by = this.swingBy[p.swingId]!, s = this.swings[p.swingId]!; p.x += by.x;
      if (Math.abs(p.x - s.x) < px(this.level.swings[p.swingId]!.w / 2) + HALF_W) p.y = s.y; else { p.ground = 'aria'; p.vy = 0; }
    }
    if (p.ground === 'corda') {
      const s = this.level.strings[p.stringId]!;
      if (p.x >= s.x1 * FP && p.x <= s.x2 * FP) p.y = stringY(s, p.x);
      else { p.ground = this.solidRow(p.x, p.y) ? 'terra' : 'aria'; p.vy = 0; }
    } else if (p.ground === 'terra') {
      // salita dal suolo alla corda
      this.level.strings.forEach((s, i) => {
        if (p.x < s.x1 * FP || p.x > s.x2 * FP) return;
        const y = stringY(s, p.x);
        if (y < p.y && p.y - y <= px(8)) { p.ground = 'corda'; p.stringId = i; p.y = y; }
      });
    }
    if (!this.solidRow(p.x, p.y)) return;
    // gradino basso, anche in cima a una corda: si sale senza saltare
    if (p.ground !== 'aria') for (let d = 1; d <= 14; d++) if (!this.solidRow(p.x, p.y - px(d))) { p.y -= px(d); if (p.ground === 'corda') p.ground = 'terra'; return; }
    if (this.solidRow(fromX, p.y)) return;
    const dir = Math.sign(p.x - fromX), wanted = p.x;
    p.x = fromX;
    while ((wanted - p.x) * dir > 0 && !this.solidRow(p.x + dir * FP, p.y)) p.x += dir * FP;
    p.vx = 0;
    if (p.ground === 'corda') p.y = stringY(this.level.strings[p.stringId]!, p.x);
  }

  private moveY(p: Player, glide: boolean): void {
    if (p.ground === 'corda' || p.ground === 'pendolo') { p.vy = 0; return; }
    if (p.ground === 'tasto') {
      const q = this.keyUnder(p.x, p.y, px(14));
      if (q) { this.standOnKey(p, q); return; }
    }
    p.vy = p.wet && p.vy > px(-6) ? Math.min(Math.max(p.vy, 0) > WATER_FALL ? p.vy - px(0.6) : WATER_FALL, p.vy + WATER_G) : Math.min(glide ? GLIDE : MAX_FALL, p.vy + GRAVITY);
    const from = p.y, was = p.ground;
    let to = p.y + p.vy;
    if (p.vy < 0) {
      if (this.solidRow(p.x, to) && !this.solidRow(p.x, from)) {
        to = from;
        while (!this.solidRow(p.x, to - FP)) to -= FP;
        p.vy = 0;
      }
      p.y = to; p.ground = 'aria';
      return;
    }
    // pelli dei tamburi
    const di = this.drumUnder(p.x), d = this.level.drums[di];
    if (d && from <= d.y * FP && to >= d.y * FP) {
      p.y = d.y * FP;
      this.drumBounce(p, di, p.jumpBuf > 0);
      p.jumpBuf = 0;
      return;
    }
    for (let g = 0; g < this.keyOff.length; g++) for (let k = 0; k < this.keyOff[g]!.length; k++) {
      if (!this.solidKey(g)) continue;
      const q = this.keyRect(g, k);
      if (p.x + HALF_W <= q.l || p.x - HALF_W >= q.r || from > q.t + px(8) || to < q.t) continue;
      this.standOnKey(p, { g, k, top: q.t });
      return;
    }
    for (let i = 0; i < this.swings.length; i++) {
      const s = this.swings[i]!;
      if (this.swingLoad[i]! < 0) continue;
      if (Math.abs(p.x - s.x) >= px(this.level.swings[i]!.w / 2) + HALF_W || from > s.y - Math.min(0, this.swingBy[i]!.y) + px(4) || to < s.y) continue;
      p.y = s.y; p.vy = 0; p.ground = 'pendolo'; p.swingId = i; p.drumId = -1; this.events.push({ t: 'land' });
      return;
    }
    // corde, solo dall'alto
    for (let i = 0; i < this.level.strings.length; i++) {
      const s = this.level.strings[i]!;
      if (p.x < s.x1 * FP || p.x > s.x2 * FP) continue;
      const y = stringY(s, p.x);
      if (from <= y + Math.abs(p.vx) && to >= y) {
        if (was === 'aria') {
          this.stringBend[i] = 16;
          p.hardLanding = p.vy > px(5) ? 12 : 0;
          this.pluck(i, pitchAt(this.level, y), 14);
        }
        p.y = y; p.vy = 0; p.ground = 'corda'; p.stringId = i; p.drumId = -1;
        return;
      }
    }
    // tile
    const row = Math.floor(to / TFP), c0 = Math.floor((p.x - HALF_W) / TFP), c1 = Math.floor((p.x + HALF_W - 1) / TFP);
    if (from <= row * TFP) for (let tx = c0; tx <= c1; tx++) {
      if (tileAt(this.level, tx, row) === 0) continue;
      if (was === 'aria' && p.vy > px(3)) this.events.push({ t: 'land' });
      p.y = row * TFP; p.vy = 0; p.ground = 'terra'; p.drumId = -1;
      return;
    }
    p.y = to; p.ground = 'aria';
  }

  hurt(p: Player, fromX: number, fall = false): void {
    if (!fall && p.invuln > 0) return;
    if (p.holding) this.events.push({ t: 'noteStop', player: p.id, kind: noteForHold(p.hold), pitch: p.pitch, cancelled: true });
    p.holding = false; p.resting = 0;
    if (!this.aids.safe) p.health--;
    p.invuln = INVULN;
    this.events.push({ t: 'hurt', player: p.id });
    if (p.health <= 0) {
      p.lives--;
      if (p.lives <= 0) {
        p.out = true;
        if (this.players.every((q) => q.out)) { this.status = 'perso'; this.events.push({ t: 'gameOver' }); }
        return;
      }
      p.health = MAX_HEALTH; p.respawn = 50;
      return;
    }
    if (fall) { p.respawn = 24; return; }
    p.vx = px(p.x < fromX ? -4 : 4); p.vy = px(-5); p.ground = 'aria'; p.drumId = -1; p.coyote = 0;
  }

  private placeAtCheckpoint(p: Player): void {
    const c = this.level.checkpoints[this.checkpoint]!;
    p.checkpoint = this.checkpoint;
    Object.assign(p, { x: px(c.x), y: px(c.y), vx: 0, vy: 0, face: 1, ground: 'terra', invuln: INVULN - 14, energy: ENERGY_MAX, drumId: -1, hold: 0 });
    this.chases.forEach((s) => { if (s.state === 'sale') s.y = Math.max(s.y, px(c.y + TILE * 9)); });
    for (const q of this.companions) if (p.id === 0 && q.state === 'segue') { q.x = p.x; q.y = p.y - px(30); }
  }

  /** In due: chi resta fuori schermo raggiunge il compagno più avanti. */
  private regroup(): void {
    const [a, b] = this.players;
    if (!a || !b || !this.active(a) || !this.active(b)) return;
    if (Math.abs(a.x - b.x) < px(820) && Math.abs(a.y - b.y) < px(420)) return;
    const rank = (p: Player): number => p.checkpoint * 1e7 + p.x - p.y;
    const [lead, back] = rank(a) >= rank(b) ? [a, b] : [b, a];
    if (lead.ground !== 'terra') return;
    Object.assign(back, { x: lead.x, y: lead.y, vx: 0, vy: 0, ground: 'terra', invuln: 60, checkpoint: lead.checkpoint, drumId: -1 });
  }

  // ---------------------------------------------------------------- mostri

  monsterRect(m: Monster): Rect {
    if (m.form !== 'cacofonia') return scaled(body(m));
    const s = MONSTERS[m.kind];
    return { l: m.x - px(s.w / 2), r: m.x + px(s.w / 2), t: m.y - px(s.h), b: m.y };
  }
  shotRect(s: Shot): Rect {
    const h = px(NOTES[s.kind].half);
    return { l: s.x - h, r: s.x + h, t: s.y - h, b: s.y + h };
  }

  // ---------------------------------------------------------------- gregari

  private stepCompanions(): void {
    const lead = this.players.find((p) => this.active(p));
    if (!lead) return;
    const head = this.trail[0], hx = lead.x, hy = lead.y - px(28);
    // la scia si allunga solo in movimento: da fermi restano distanziati
    if (!head || head.x !== hx || head.y !== hy) { this.trail.unshift({ x: hx, y: hy }); if (this.trail.length > 64) this.trail.pop(); }
    this.companions.forEach((c, i) => {
      if (c.invuln > 0) c.invuln--;
      if (c.mute > 0) c.mute--;
      if (c.state === 'scordato') {
        const back = this.players.some((p) => this.active(p) && Math.abs(p.x - c.x) < px(30) && Math.abs(p.y - px(20) - c.y) < px(46));
        if (back || --c.t <= 0) { c.state = 'segue'; c.invuln = 90; this.events.push({ t: 'companion', kind: c.kind, how: 'intonato', x: c.x, y: c.y }); }
        return;
      }
      const q = this.trail[Math.min(this.trail.length - 1, 13 * (i + 1))]!;
      const v = px(Math.abs(q.x - c.x) + Math.abs(q.y - c.y) > px(400) ? 40 : 9);
      c.x = toward(c.x, q.x, v); c.y = toward(c.y, q.y, v); c.face = lead.face;
      if (c.reply > 0 && --c.reply === 0) this.answer(c);
    });
  }

  /** Ripete la nota un tempo dopo, verso il rumore più vicino. */
  private answer(c: Companion): void {
    const kind = REPLIES[c.kind], v = px(8);
    let best: Monster | undefined, bd = px(460);
    for (const m of this.monsters) if (m.hp > 0 && m.born === 0) {
      const d = Math.abs(m.x - c.x) + Math.abs(m.y - c.y) - (m.kind === 'cacofonia' ? px(400) : 0);
      if (d < bd) { bd = d; best = m; }
    }
    let dx = c.face * FP, dy = 0;
    // guardando un sigillo che chiede questa durata, si risponde a quello
    const seal = this.level.seals.find((d, i) => !this.seals[i]!.open && d.ask === kind && (px(d.x + 16) - c.x) * c.face > 0 && Math.abs(px(d.x + 16) - c.x) + Math.abs(px(d.y - 30) - c.y) < px(460));
    if (seal) { dx = px(seal.x + 16) - c.x; dy = px(seal.y - 30) - c.y; }
    else if (best) { dx = best.x - c.x; dy = (best.form === 'cacofonia' ? best.y - px(MONSTERS[best.kind].h / 2) : px(heart(best).y)) - c.y; }
    const len = Math.max(1, Math.sqrt(dx * dx + dy * dy));
    this.shots.push({
      id: this.nextId++, from: 'gregario', voice: c.kind, noteId: this.nextId++, x: c.x, y: c.y,
      vx: Math.trunc((dx / len) * v), vy: Math.trunc((dy / len) * v), kind, pitch: c.pitch, life: 60, onBeat: c.onBeat, hits: [],
    });
    this.events.push({ t: 'reply', kind: c.kind, pitch: c.pitch });
  }

  private detune(c: Companion): void {
    if (c.state !== 'segue' || c.invuln > 0) return;
    c.state = 'scordato'; c.t = DETUNED; c.reply = 0;
    this.events.push({ t: 'companion', kind: c.kind, how: 'scordato', x: c.x, y: c.y });
  }
  private companionRect(c: Companion): Rect { return { l: c.x - px(7), r: c.x + px(7), t: c.y - px(7), b: c.y + px(7) }; }

  private nearest(x: number, y: number): Player | undefined {
    let best: Player | undefined, d = Infinity;
    for (const p of this.players) if (this.active(p)) {
      const k = Math.abs(p.x - x) + Math.abs(p.y - y);
      if (k < d) { d = k; best = p; }
    }
    return best;
  }

  private stepMonster(m: Monster): void {
    if (m.born > 0) { m.born--; return; }
    if (m.hurt > 0) m.hurt--;
    if (m.clang > 0) m.clang--;
    if (m.falling > 0) {
      m.falling++; m.vy += GRAVITY; m.y += m.vy;
      if (m.falling > 50) this.kill(m, { kind: 'semiminima', pitch: pitchAt(this.level, m.y), onBeat: false });
      return;
    }
    switch (m.kind) {
      case 'crepitio': {
        // salta a scatti, sul tempo, verso il giocatore
        const p = this.nearest(m.x, m.y);
        if (m.y >= m.homeY && (this.beat + m.phase) % 48 === 0) {
          m.face = p && Math.abs(p.x - m.x) < px(420) ? (p.x < m.x ? -1 : 1) : m.x <= m.minX ? 1 : m.x >= m.maxX ? -1 : m.face;
          m.vy = px(-5.5); m.vx = m.face * px(1.9);
        }
        if (m.vy !== 0 || m.y < m.homeY) {
          m.vy += GRAVITY; m.x = Math.min(m.maxX, Math.max(m.minX, m.x + m.vx)); m.y += m.vy;
          if (m.y >= m.homeY) { m.y = m.homeY; m.vy = 0; }
        }
        break;
      }
      case 'fischio': {
        // plana in quota, si annuncia fermandosi, poi picchia
        const k = (this.beat + m.phase) % 192, p = this.nearest(m.x, m.y);
        if (k < 110) {
          if (p) m.face = p.x < m.x ? -1 : 1;
          const goal = p ? Math.min(m.maxX, Math.max(m.minX, p.x - m.face * px(110))) : m.x;
          m.x = toward(m.x, goal, px(1.6)); m.y = toward(m.y, m.homeY, px(2.5));
        } else if (k === 134 && p && Math.abs(p.x - m.x) < px(420)) {
          const dx = p.x - m.x, dy = p.y - px(14) - m.y, len = Math.max(1, Math.sqrt(dx * dx + dy * dy));
          m.vx = Math.trunc((dx / len) * px(4.5)); m.vy = Math.trunc((dy / len) * px(4.5));
        } else if (k > 134 && k < 174) {
          m.x = Math.min(m.maxX, Math.max(m.minX, m.x + m.vx)); m.y = Math.min(m.homeY + px(150), m.y + m.vy);
        } else if (k >= 174) { m.vx = 0; m.vy = 0; } // senza fiato: è il momento di colpirlo
        break;
      }
      case 'cacofonia': {
        if (m.boss) { stepBoss(this, m); break; }
        if (m.stun > 0) { m.stun--; break; }
        const p = this.nearest(m.x, m.y), k = (this.beat + m.phase) % 224;
        if (!p) break;
        m.face = p.x < m.x ? -1 : 1;
        if (m.escort) {
          m.y = toward(m.y, p.y - px(90), px(1.3));
          m.x = toward(m.x, p.x < (m.minX + m.maxX) / 2 ? m.maxX : m.minX, px(1));
          if (k === 223) this.spit(m, p);
          break;
        }
        if (k < 160) m.x = Math.min(m.maxX, Math.max(m.minX, m.x + m.face * px(0.45)));
        // due frammenti: uno basso da saltare, uno alto sotto cui restare
        if (k === 223) for (const h of [16, 140]) {
          this.shots.push({
            id: this.nextId++, from: 'mostro', voice: 'g0', noteId: 0, x: m.x + m.face * px(40), y: m.y - px(h),
            vx: m.face * px(3), vy: 0, kind: 'semiminima', pitch: 0, life: 170, onBeat: false, hits: [],
          });
        }
        break;
      }
      case 'ronzio':
        if (m.perch < 0 && (this.beat + m.phase) % QUARTER < 12) {
          m.x += m.face * px(1);
          if (m.x <= m.minX) m.face = 1; else if (m.x >= m.maxX) m.face = -1;
        }
        break;
      case 'larsen': {
        // fluttua su un'onda triangolare, senza trigonometria
        const k = (this.beat + m.phase) % BAR;
        m.y = m.homeY + px((k < 64 ? k : BAR - k) / 4 - 8);
        const p = this.nearest(m.x, m.y);
        if (p) m.face = p.x < m.x ? -1 : 1;
        if (m.echoIn > 0 && --m.echoIn === 0) this.echo(m, p);
        break;
      }
      case 'bianco': {
        const p = this.nearest(m.x, m.y);
        if (p && Math.abs(p.x - m.x) < px(300) && Math.abs(p.y - m.y) < px(120)) {
          m.face = p.x < m.x ? -1 : 1;
          m.x = Math.min(m.maxX, Math.max(m.minX, m.x + m.face * px(0.6)));
        }
        break;
      }
    }
  }

  /** frammento mirato, lento: si schiva o si taglia con la lama */
  private spit(m: Monster, p: Player): void {
    const y0 = m.y - px(75), dx = p.x - m.x, dy = p.y - px(20) - y0, len = Math.max(1, Math.sqrt(dx * dx + dy * dy)), v = px(2.6);
    this.shots.push({
      id: this.nextId++, from: 'mostro', voice: 'g0', noteId: 0, x: m.x, y: y0, vx: Math.trunc((dx / len) * v), vy: Math.trunc((dy / len) * v),
      kind: 'semiminima', pitch: 0, life: 150, onBeat: false, hits: [],
    });
  }

  private echo(m: Monster, p: Player | undefined): void {
    if (!p) return;
    const y0 = m.y - px(20), dx = p.x - m.x, dy = p.y - px(20) - y0;
    const len = Math.max(1, Math.sqrt(dx * dx + dy * dy)), v = px(NOTES[m.echoKind].speed * 0.5);
    this.shots.push({
      id: this.nextId++, from: 'mostro', voice: 'g0', noteId: 0, x: m.x, y: y0, vx: Math.trunc((dx / len) * v), vy: Math.trunc((dy / len) * v),
      kind: m.echoKind, pitch: m.echoPitch, life: 110, onBeat: false, hits: [],
    });
    this.events.push({ t: 'echo', pitch: m.echoPitch });
  }

  /** Applica una nota a un rumore. true = il colpo conta e non va ripetuto da questa nota. */
  private strike(m: Monster, h: Hit): boolean {
    if (m.hurt > 0 || m.born > 0) return false;
    const power = NOTES[h.kind].power;
    let ok: boolean;
    switch (m.kind) {
      case 'crepitio': ok = true; break;
      case 'ronzio': ok = m.falling > 0 || humOpen(this.beat, m.phase); break;
      case 'fischio': ok = power <= 2; break;
      case 'larsen':
        ok = this.frozen || (m.echoIn > 0 && h.kind !== m.echoKind && h.noteId !== m.echoNote);
        if (!ok) {
          if (m.echoIn === 0) { m.echoIn = ECHO_WAIT; m.echoKind = h.kind; m.echoPitch = h.pitch; m.echoNote = h.noteId; }
          return true;
        }
        break;
      case 'bianco': ok = power >= 4; break;
      case 'cacofonia': this.chord(m, h); return true;
    }
    if (!ok) {
      if (m.clang === 0) { m.clang = 20; this.events.push({ t: 'clang', x: m.x, y: m.y }); }
      return false;
    }
    m.hp -= h.onBeat ? power + 1 : power;
    m.hurt = 10;
    if (m.hp <= 0) this.kill(m, h);
    return true;
  }

  /** durate richieste in questo momento */
  askOf(m: Monster): NoteKind[] | null { return askNow(this, m); }

  /** La Cacofonia cede solo a più voci diverse entro una finestra breve. */
  private chord(m: Monster, h: Hit): void {
    if (m.stun > 0) return;
    // l'accordo passa solo quando il mostro è scoperto
    if (m.boss && !this.bare(m, h)) { if (m.clang === 0 && m.form !== 'tacet') { m.clang = 20; this.events.push({ t: 'clang', x: m.x, y: px(heart(m).y) }); } return; }
    const y = px(heart(m).y), ask = this.askOf(m);
    if (ask && !ask.includes(h.kind)) { if (m.clang === 0) { m.clang = 20; this.events.push({ t: 'clang', x: m.x, y }); } return; }
    m.voices = m.voices.filter((q) => q.v !== h.voice && this.tick - q.t <= (ask ? DUET_WINDOW : CHORD_WINDOW));
    m.voices.push({ v: h.voice, t: this.tick, k: h.kind });
    const need = this.level.gym ? 2 : ask ? ask.length : m.need;
    m.need = need;
    const got = ask ? covered(m.voices, ask) : m.voices.length;
    if (got < need || (m.boss && openFor(this, m) === 0)) { this.events.push({ t: 'voice', x: m.x, y, n: got, of: need }); return; }
    if (m.escort) {
      // stordita: il silenzio arretra, e nello scontro in cima avrà un accordo in meno
      m.voices = []; m.stun = 200; m.hurt = 16; this.escortHits++; this.score += 1000;
      this.chases.forEach((s) => { if (s.state === 'sale') s.y += px(200); });
      this.events.push({ t: 'chord', x: m.x, y, pitch: h.pitch });
      return;
    }
    // Metronomo: un accordo in levare vale due
    const pts = Math.min(m.hp, m.form === 'metronomo' && h.onBeat ? 2 : 1);
    m.voices = []; m.hp -= pts; m.stun = 100; m.hurt = 16; this.score += 1000 * pts;
    if (m.form === 'tacet') this.hush(m);
    for (let i = 1; i < pts; i++) this.fillArena(m.arena, m.x, y, tintOf(h.pitch, h.kind));
    this.events.push({ t: 'chord', x: m.x, y, pitch: h.pitch });
    if (m.hp <= 0) this.kill(m, h); else this.fillArena(m.arena, m.x, y, tintOf(h.pitch, h.kind));
  }

  private bare(m: Monster, h: Hit): boolean {
    if (h.soaked || (openFor(this, m) === 0 && !soonOpen(m))) return false;
    // Ripieno: dalla stessa altezza della canna accesa
    return m.form !== 'organo' || h.y === undefined || h.from === 'gregario' || Math.abs(h.y / FP - heart(m).y) < 46;
  }
  /** dopo ogni accordo Tacet zittisce tamburino o flauto; all'ultimo rientrano tutti */
  private hush(m: Monster): void {
    const n = m.full - m.hp, who: CompanionKind | null = n === 1 ? 'tamburino' : n === 2 ? 'flauto' : null;
    for (const c of this.companions) { c.mute = c.kind === who ? HUSH : 0; if (c.mute) { c.reply = 0; this.events.push({ t: 'hush', kind: c.kind }); } }
  }

  private kill(m: Monster, h: Pick<Hit, 'kind' | 'pitch' | 'onBeat'>): void {
    const y = m.y - px(MONSTERS[m.kind].h / 2), tint = tintOf(h.pitch, h.kind);
    this.intone(m, h.onBeat ? 2 : 1, h);
    if (m.arena >= 0) {
      const boss = !!this.level.arenas[m.arena]!.boss;
      if (!boss || m.kind === 'cacofonia') this.fillArena(m.arena, m.x, y, tint);
    } else this.colourDisc(m.x, y, 150, h.pitch, h.kind);
  }
  private intone(m: Monster, mult: number, h: Pick<Hit, 'kind' | 'pitch'> = { kind: 'semiminima', pitch: 7 }): void {
    m.hp = 0; this.kills++;
    const score = MONSTERS[m.kind].score * mult;
    this.score += score;
    if (m.def >= 0 && this.level.monsters[m.def]!.again) this.respawns.push({ def: m.def, t: this.level.gym ? 90 : 200 });
    this.events.push({ t: 'kill', kind: m.kind, x: m.x, y: m.y - px(MONSTERS[m.kind].h / 2), pitch: h.pitch, note: h.kind, score });
  }

  // ---------------------------------------------------------------- acqua

  private wetShot(s: Shot): void {
    for (const w of this.level.waters) {
      const r = scaled(w);
      if (w.kind === 'cascata') {
        if (s.from === 'mostro' || !flowing(w, this.beat)) continue;
        if (s.soaked || !inside(r, s.x, s.y)) continue;
        s.soaked = true;
        const k = NOTE_ORDER.indexOf(s.kind);
        if (k === 0) { s.life = 0; this.events.push({ t: 'douse', x: s.x, y: s.y }); return; }
        const next = NOTE_ORDER[k - 1]!;
        if (s.from === 'giocatore') s.vx = Math.sign(s.vx) * px(NOTES[next].speed);
        s.kind = next;
        this.events.push({ t: 'shrink', kind: next, x: s.x, y: s.y });
      } else if (s.from === 'giocatore' && s.x > r.l && s.x < r.r) {
        // sopra la pozza affonda, dentro rallenta e risale come una bolla
        if (s.y < r.t && s.y > r.t - px(110)) s.vy += 30;
        else if (s.y >= r.t && s.y < r.b) { s.vx = Math.trunc(s.vx * 0.97); s.vy = Math.max(px(-1.6), s.vy - 24); }
      }
    }
  }

  // ---------------------------------------------------------------- note in volo

  private stepShots(): void {
    for (const s of this.shots) {
      if (s.life <= 0) continue;
      if (s.from === 'mostro') {
        if (this.frozen) continue;
        s.x += s.vx; s.y += s.vy; s.life--;
        const r = this.shotRect(s);
        for (const p of this.players) if (this.active(p) && p.invuln === 0 && overlap(r, this.playerRect(p))) {
          this.hurt(p, s.x); s.life = 0;
        }
        for (const c of this.companions) if (c.state === 'segue' && c.invuln === 0 && s.life > 0 && overlap(r, this.companionRect(c))) { this.detune(c); s.life = 0; }
        if (tileAt(this.level, Math.floor(s.x / TFP), Math.floor(s.y / TFP)) === 1) s.life = 0;
        continue;
      }
      s.x += s.vx; s.y += s.vy; s.life--;
      this.wetShot(s);
      const n = NOTES[s.kind];
      const radius = s.onBeat ? n.paint * 1.4 : n.paint;
      this.colourDisc(s.x, s.y, radius, s.pitch, s.kind);
      const r = this.shotRect(s);
      for (const m of this.monsters) {
        // la copia falsa si dissolve, quella dell'altro giocatore vale come il Riflesso
        const twin = m.boss?.twins.find((t) => t.gone === 0 && m.born === 0 && overlap(r, scaled(twinRect(t))));
        if (twin?.fake) { twin.gone = BAR; s.life = 0; this.events.push({ t: 'splash', x: px(twin.x), y: px(twin.y - 26) }); break; }
        if (m.hp <= 0 || m.born > 0 || s.hits.includes(m.id) || (!twin && !overlap(r, this.monsterRect(m)))) continue;
        // Tacet sul grigio è un vuoto: le note lo attraversano e colorano il suolo sotto
        if (m.boss?.form === 'tacet' && (openFor(this, m) === 0 || m.stun > 0)) continue;
        s.hits.push(m.id);
        this.strike(m, s);
        if (n.power < 4) { s.life = 0; break; }
      }
      this.level.strings.forEach((_, i) => { if (this.touchesString(i, r)) this.pluck(i, s.pitch, 40); });
      this.hitSeals(s);
      if (tileAt(this.level, Math.floor(s.x / TFP), Math.floor(s.y / TFP)) === 1 || this.closedDoors().some((d) => inside(d, s.x, s.y))) {
        s.life = 0; this.colourDisc(s.x, s.y, radius * 1.4, s.pitch, s.kind);
      }
    }
    this.shots = this.shots.filter((s) => s.life > 0);
  }

  // ---------------------------------------------------------------- contatti

  playerRect(p: Player): Rect {
    return { l: p.x - px(9), r: p.x + px(9), t: p.y - px(36), b: p.y - px(2) };
  }

  private contacts(): void {
    for (const p of this.players) {
      if (!this.active(p)) continue;
      const r = this.playerRect(p);
      if (!this.frozen) {
        for (const m of this.monsters) if (m.hp > 0 && m.falling === 0 && m.born === 0 && !m.escort && !(m.boss && m.stun > 0)) {
          const b = this.monsterRect(m);
          if (!overlap(r, { l: b.l + px(5), r: b.r - px(5), t: b.t + px(4), b: b.b })) continue;
          // martelletto: dall'alto si rimbalza
          if (this.pieces.martelletto && p.vy > 0 && p.y - p.vy <= b.t + px(16)) {
            p.y = b.t; p.vy = DOUBLE_V; p.fullJump = true; p.canDouble = this.pieces.timpano; p.drumId = -1; m.clang = 14;
            this.events.push({ t: 'stomp' });
          } else this.hurt(p, m.x);
        }
        for (const m of this.monsters) if (m.boss) {
          for (const z of hazards(m)) if (z.on && !(z.look === 'asta' && p.ground === 'pendolo') && overlap(r, scaled(z.r))) this.hurt(p, m.x);
          if (m.stun === 0) for (const t of m.boss.twins) if (t.gone === 0 && overlap(r, scaled(twinRect(t)))) this.hurt(p, px(t.x));
        }
        for (const h of this.level.horns) if (h.dir !== 'su' && hornState(h, this.beat) === 'soffia') {
          const b = hornRect(h);
          if (overlap(r, b)) this.hurt(p, h.x * FP);
        }
      }
      if (!this.active(p)) continue;
      const near = (x: number, y: number, dx: number, dy: number): boolean =>
        Math.abs(p.x - x * FP) < px(dx) && Math.abs(p.y - y * FP) < px(dy);
      this.level.checkpoints.forEach((c, i) => {
        if ((this.level.gym ? i !== p.checkpoint : i > this.checkpoint) && near(c.x, c.y, 26, 60)) { p.checkpoint = i; this.events.push({ t: 'checkpoint', index: i }); }
      });
      this.level.fermate.forEach((f, i) => {
        if (!this.fermateLeft[i] || p.health >= MAX_HEALTH || !near(f.x, f.y, 26, 40)) return;
        this.fermateLeft[i] = false; p.health++; this.events.push({ t: 'heal' });
      });
      this.level.frags.forEach((f, i) => {
        if (!this.fragsLeft[i] || !near(f.x, f.y, 26, 44)) return;
        this.fragsLeft[i] = false; const n = this.frags, of = this.fragsLeft.length;
        this.score += FRAG_SCORE + (n === of ? FRAG_ALL : 0);
        this.events.push({ t: 'frag', n, of, x: px(f.x), y: px(f.y - 26) });
      });
      this.level.rests.forEach((f, i) => {
        if (!this.restsLeft[i] || p.rests >= MAX_RESTS || !near(f.x, f.y, 26, 40)) return;
        this.restsLeft[i] = false; p.rests++; this.events.push({ t: 'restPick' });
      });
      const { piece, exit } = this.level;
      if (piece && !this.hasPiece && near(piece.x, piece.y, 28, 30)) {
        this.pieces[piece.kind] = true; this.score += 2000;
        this.colourDisc(p.x, p.y, 260, pitchAt(this.level, p.y), 'minima');
        this.events.push({ t: 'piece', kind: piece.kind });
      }
      if (!this.stolen && p.x > px(this.level.theft!)) {
        this.stolen = true; this.events.push({ t: 'theft' });
        for (const c of this.companions) this.events.push({ t: 'companion', kind: c.kind, how: 'scordato', x: c.x, y: c.y });
        this.companions = [];
      }
      if (this.hasPiece && near(exit.x, exit.y, 24, 50) && this.status === 'gioco') {
        this.status = 'vinto'; this.score += Math.round(this.colour * 100) * 100;
        this.events.push({ t: 'clear' });
      }
    }
  }

  /** Leggio: chi è in coda lascia il posto a chi aspetta. Un cambio per ogni passaggio. */
  private stepStands(): void {
    const on = this.players.some((p) => this.active(p) && p.ground !== 'aria' && this.level.stands.some((s) => Math.abs(p.x - px(s.x)) < px(20) && Math.abs(p.y - px(s.y)) < px(20)));
    if (on && !this.atStand && this.bench.length) { const k = this.bench[0]!; this.join(k); this.events.push({ t: 'swap', kind: k }); }
    this.atStand = on;
  }

  private companionContacts(): void {
    if (this.frozen) return;
    for (const c of this.companions) for (const m of this.monsters) {
      if (m.hp > 0 && m.born === 0 && m.falling === 0 && !m.escort && m.form !== 'riflesso' && overlap(this.companionRect(c), this.monsterRect(m))) this.detune(c);
    }
  }

  /** impronta compatta dello stato, per i test di determinismo */
  hash(): string {
    let h = 2166136261;
    const mix = (n: number): void => { h = Math.imul(h ^ (n | 0), 16777619); };
    mix(this.tick); mix(this.beat); mix(this.score);
    for (const p of this.players) [p.x, p.y, p.vx, p.vy, p.energy, p.health].forEach(mix);
    for (const m of this.monsters) { [m.x, m.y, m.hp].forEach(mix); if (m.boss) [m.boss.ph, m.boss.k, m.boss.lit, m.boss.hole, ...m.boss.marks].forEach(mix); }
    for (const c of this.companions) [c.x, c.y, c.t, c.reply].forEach(mix);
    for (const k of this.keyOff) k.forEach(mix);
    for (const c of this.chases) mix(c.y);
    for (const s of this.swings) mix(s.x);
    this.swingLoad.forEach(mix);
    mix(this.frags);
    for (const s of this.shots) [s.x, s.y, s.life].forEach(mix);
    for (const c of this.paint) mix(c);
    return (h >>> 0).toString(16);
  }
}

/** Voto finale in dinamica musicale. */
export function dynamics(colour: number): 'pp' | 'p' | 'mf' | 'f' | 'ff' {
  return colour < 0.2 ? 'pp' : colour < 0.4 ? 'p' : colour < 0.6 ? 'mf' : colour < 0.8 ? 'f' : 'ff';
}
