/** Costanti di simulazione. Posizioni e velocità sono interi in 1/256 di pixel (SR-020). */
export const FP = 256;
export const px = (n: number): number => Math.round(n * FP);

export const TILE = 32;
export const CELL = 16; // cella di colore, mezzo tile
export const HZ = 60;

/** 112,5 BPM: ogni valore musicale è un numero intero di tick (SR-021). */
export const SIXTEENTH = 8;
export const QUARTER = 32;
export const BAR = 128;
export const BPM = (HZ * 60) / QUARTER;

export const GRAVITY = 128; // 0,5 px/tick²
export const MAX_FALL = px(12);
export const RUN = px(4);
export const RUN_PLAYING = px(1.75);
export const ACCEL = px(0.6);
export const JUMP_V = px(-11);
export const DOUBLE_V = px(-10);
export const JUMP_CUT = px(-4);
export const COYOTE = 6;
export const JUMP_BUFFER = 8;
export const DRUM_GRACE = 6;

export const PLAYER_W = 22;
export const PLAYER_H = 40;
export const HAND = 22; // altezza della mano sopra i piedi

export const MAX_HEALTH = 4;
export const START_LIVES = 3;
export const INVULN = 90;

/** La battuta è l'energia: 2 unità per tick suonato, 256 = 4/4. */
export const ENERGY_MAX = BAR * 2;
export const ENERGY_DRAIN = 2;
export const ENERGY_REGEN = 3;
export const REGEN_DELAY = 10;
export const ENERGY_MIN = SIXTEENTH * 2;
export const BEAT_WINDOW = 5;

/** Pausa raccolta: ferma il mondo per una battuta (SR-040). */
export const REST_TICKS = BAR;
export const MAX_RESTS = 2;
/** Mantice: velocità di caduta planando. */
export const GLIDE = px(2);
/** Larsen: tempo entro cui una nota diversa lo satura, poi restituisce la prima. */
export const ECHO_WAIT = 48;
/** Accordo: voci diverse entro questa finestra. */
export const CHORD_WINDOW = 60; // un secondo
/** Due voci della stessa durata, per sigilli e richieste precise. */
export const DUET_WINDOW = 60;
export const MAX_BAND = 3;
/** Silenzio che sale: velocità piena, px/tick. Sul colore scende fino al 30%. */
/** Acqua: gravità, caduta massima e bracciata. */
export const WATER_G = 36;
export const WATER_FALL = px(2);
export const STROKE_V = px(-4.6);
/** Swing: l'ottavo in levare cade a due terzi del tempo; i tasti stanno su più a lungo in battere. */
export const BREATH = 1; // fiato perso a ogni tick con la testa sotto
export const FALLS_PERIOD = BAR * 2;
export const FALLS_ON = 150;
/** Pendolo fragile: quanto regge chi ci sta fermo, e quanto resta giù. */
export const SWING_HOLD = 160;
export const SWING_GONE = 110;
export const OFFBEAT = 21;
export const SWING_CUT = 76;
export const FRAG_SCORE = 500;
export const FRAG_ALL = 3000;
export const SILENCE = 0.42;
export const REPLY = QUARTER; // il gregario risponde un tempo dopo
export const DETUNED = 600;
export const SPAWN_TICKS = 44;
