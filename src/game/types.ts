export type NoteKind = 'semicroma' | 'semiminima' | 'minima' | 'semibreve';

export interface NoteSpec {
  /** tick minimi di pressione per ottenere questo valore */
  readonly from: number;
  readonly power: 1 | 2 | 3 | 4;
  readonly blade: number; // lunghezza lama, px
  readonly half: number; // semialtezza della lama e del proiettile, px
  readonly speed: number; // px/tick dopo il rilascio
  readonly life: number; // tick di volo
  readonly paint: number; // raggio colorato, px
}

/** Record esaustivo: un valore dimenticato non compila. */
export const NOTES: Readonly<Record<NoteKind, NoteSpec>> = {
  semicroma: { from: 0, power: 1, blade: 42, half: 9, speed: 9, life: 24, paint: 30 },
  semiminima: { from: 20, power: 2, blade: 66, half: 12, speed: 7, life: 46, paint: 44 },
  minima: { from: 48, power: 3, blade: 94, half: 16, speed: 5.5, life: 86, paint: 64 },
  semibreve: { from: 96, power: 4, blade: 132, half: 24, speed: 4, life: 190, paint: 100 },
};
export const NOTE_ORDER: readonly NoteKind[] = ['semicroma', 'semiminima', 'minima', 'semibreve'];

export function noteForHold(ticks: number): NoteKind {
  let k: NoteKind = 'semicroma';
  for (const n of NOTE_ORDER) if (ticks >= NOTES[n].from) k = n;
  return k;
}

/** Tinta 1..20: famiglia dalla durata, sfumatura dall'altezza. 0 = grigio. */
export const tintOf = (pitch: number, kind: NoteKind): number => NOTE_ORDER.indexOf(kind) * 5 + (pitch % 5) + 1;

import type { BossState, Form } from './bosses.ts';
/** I nemici sono rumori: una nota giusta li intona. */
export type MonsterKind = 'crepitio' | 'ronzio' | 'fischio' | 'larsen' | 'bianco' | 'cacofonia';
export interface MonsterSpec { readonly hp: number; readonly w: number; readonly h: number; readonly score: number }
export const MONSTERS: Readonly<Record<MonsterKind, MonsterSpec>> = {
  crepitio: { hp: 1, w: 30, h: 28, score: 200 },
  ronzio: { hp: 2, w: 40, h: 40, score: 500 },
  fischio: { hp: 1, w: 34, h: 20, score: 400 },
  larsen: { hp: 1, w: 40, h: 40, score: 800 },
  bianco: { hp: 1, w: 56, h: 80, score: 1500 },
  cacofonia: { hp: 3, w: 110, h: 150, score: 5000 },
};

export type Piece = 'timpano' | 'martelletto' | 'mantice';
export type CompanionKind = 'tamburino' | 'violino' | 'trombone' | 'flauto';
/** Ogni gregario risponde a una sola durata. */
export const REPLIES: Readonly<Record<CompanionKind, NoteKind>> = { tamburino: 'semicroma', violino: 'minima', trombone: 'semibreve', flauto: 'semiminima' };

export interface Companion {
  kind: CompanionKind; x: number; y: number; face: 1 | -1;
  state: 'segue' | 'scordato';
  t: number; // tick prima di tornare da solo
  reply: number; pitch: number; onBeat: boolean; invuln: number;
  /** zittito da Tacet: tick rimasti */
  mute: number;
}

export interface Input { left: boolean; right: boolean; jump: boolean; note: boolean; rest: boolean }
export const NO_INPUT: Readonly<Input> = { left: false, right: false, jump: false, note: false, rest: false };

export interface Vec { x: number; y: number }

export interface Player {
  id: 0 | 1;
  x: number; y: number; // centro, piedi (FP)
  vx: number; vy: number;
  face: 1 | -1;
  ground: 'aria' | 'terra' | 'corda' | 'tasto' | 'pendolo';
  stringId: number; swingId: number; wet: boolean;
  coyote: number; jumpBuf: number;
  drumId: number; drumGrace: number;
  canDouble: boolean;
  /** il doppio salto arriva sempre in cima, anche con un tocco breve */
  fullJump: boolean;
  hardLanding: number; // finestra in cui la corda restituisce la spinta
  health: number; lives: number; invuln: number;
  respawn: number; // tick mancanti, 0 = in gioco
  out: boolean;
  holding: boolean; hold: number; pitch: number; onBeat: boolean; bladeHits: number[];
  rests: number; resting: number; noteId: number;
  /** PAUSA premuta mentre la nota sta ancora uscendo: parte appena possibile */
  restBuf: number;
  energy: number; regenWait: number;
  /** tiro del Bombardone in questo tick, px */
  pull: number;
  prev: Input;
  checkpoint: number;
}

export interface Heard { v: Voice; t: number; k: NoteKind }
export type Voice = 'g0' | 'g1' | CompanionKind;
export interface Shot {
  id: number; from: 'giocatore' | 'gregario' | 'mostro'; voice: Voice; noteId: number;
  x: number; y: number; vx: number; vy: number;
  kind: NoteKind; pitch: number; life: number; onBeat: boolean; hits: number[];
  /** ha già attraversato una cascata */
  soaked?: boolean;
}

export interface Monster {
  id: number; kind: MonsterKind;
  x: number; y: number; // centro, piedi (FP)
  vx: number; vy: number;
  hp: number; face: 1 | -1;
  phase: number; minX: number; maxX: number; homeY: number;
  perch: number; // id corda o -1
  arena: number; // id arena o -1
  def: number; // indice nella definizione, -1 se generato
  born: number; // tick di comparsa: innocuo finché > 0
  falling: number; hurt: number; clang: number; stun: number;
  echoIn: number; echoKind: NoteKind; echoPitch: number; echoNote: number;
  voices: Heard[]; need: number;
  /** durate richieste a ogni accordo, null = qualsiasi */
  asks: NoteKind[][] | null; full: number;
  /** scorta la salita: non si tocca e non cade, gli accordi la stordiscono */
  escort: boolean;
  form: Form; boss: BossState | null;
}

export type GameEvent =
  | { t: 'jump'; double: boolean }
  | { t: 'land' }
  | { t: 'stomp' }
  | { t: 'drum'; id: number; kind: 'cassa' | 'rullante'; strong: boolean }
  | { t: 'key'; group: number; key: number }
  | { t: 'string'; id: number; pitch: number }
  | { t: 'noteStart'; player: 0 | 1; pitch: number; onBeat: boolean }
  | { t: 'noteGrow'; player: 0 | 1; kind: NoteKind }
  | { t: 'noteStop'; player: 0 | 1; kind: NoteKind; pitch: number; cancelled: boolean }
  | { t: 'reply'; kind: CompanionKind; pitch: number }
  | { t: 'companion'; kind: CompanionKind; how: 'nuovo' | 'intonato' | 'scordato'; x: number; y: number }
  | { t: 'restPick' } | { t: 'restStart' } | { t: 'restStop' } | { t: 'noRest' }
  | { t: 'spawn'; kind: MonsterKind; x: number; y: number }
  | { t: 'clang'; x: number; y: number }
  | { t: 'echo'; pitch: number }
  | { t: 'voice'; x: number; y: number; n: number; of: number }
  | { t: 'chord'; x: number; y: number; pitch: number }
  | { t: 'kill'; kind: MonsterKind; x: number; y: number; pitch: number; note: NoteKind; score: number }
  | { t: 'hurt'; player: 0 | 1 }
  | { t: 'puff'; id: number }
  | { t: 'heal' }
  | { t: 'checkpoint'; index: number }
  | { t: 'arenaStart'; id: number; boss: boolean } | { t: 'arenaEnd'; id: number; boss: boolean }
  | { t: 'piece'; kind: Piece }
  | { t: 'seal'; ask: NoteKind; x: number; y: number }
  | { t: 'swap'; kind: CompanionKind }
  | { t: 'theft' }
  | { t: 'boss'; form: Form; cue: string; n?: number }
  | { t: 'hush'; kind: CompanionKind }
  | { t: 'splash'; x: number; y: number }
  | { t: 'shrink'; kind: NoteKind; x: number; y: number }
  | { t: 'douse'; x: number; y: number }
  | { t: 'snap'; x: number; y: number }
  | { t: 'frag'; n: number; of: number; x: number; y: number }
  | { t: 'silence' }
  | { t: 'clear' } | { t: 'gameOver' };
export type EventType = GameEvent['t'];
