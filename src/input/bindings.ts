/** Tabelle dei comandi: dati condivisi da codice, interfaccia e SPEC (SR-060). Nessun accesso al DOM. */
export const ACTIONS = ['left', 'right', 'jump', 'note', 'rest'] as const;
export type Action = (typeof ACTIONS)[number];
export const ACTION_NAMES: Readonly<Record<Action, string>> = {
  left: 'Sinistra', right: 'Destra', jump: 'Salto', note: 'Nota', rest: 'Pausa',
};
export type KeyMap = Record<Action, string[]>;
export type PadMap = Record<Action, number>;
export type PresetId = 'entrambe' | 'classico' | 'mancini' | 'due';

export const MAX_KEYS = 4;
export const PAD_DEFAULT: Readonly<PadMap> = { left: 14, right: 15, jump: 0, note: 2, rest: 1 };
export const PAD_MENU = 9;
export const MENU_KEYS: readonly string[] = ['Escape', 'KeyP'];
export const FORBIDDEN = /^(Control|Alt|Meta|OS)/;

const NONE: KeyMap = { left: [], right: [], jump: [], note: [], rest: [] };
export const PRESETS: Readonly<Record<PresetId, { name: string; keys: readonly [KeyMap, KeyMap] }>> = {
  entrambe: { name: 'Uno, entrambe le mani', keys: [{
    left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'],
    jump: ['KeyZ', 'ArrowUp', 'KeyK', 'KeyW'], note: ['KeyX', 'KeyL'], rest: ['KeyC', 'KeyJ'],
  }, NONE] },
  classico: { name: 'Classico: frecce + Z X C', keys: [{
    left: ['ArrowLeft'], right: ['ArrowRight'], jump: ['KeyZ', 'ArrowUp'], note: ['KeyX'], rest: ['KeyC'],
  }, NONE] },
  mancini: { name: 'Mancini: WASD + K L J', keys: [{
    left: ['KeyA'], right: ['KeyD'], jump: ['KeyK', 'KeyW'], note: ['KeyL'], rest: ['KeyJ'],
  }, NONE] },
  due: { name: 'Due giocatori', keys: [{
    left: ['KeyA'], right: ['KeyD'], jump: ['KeyF', 'KeyW'], note: ['KeyG'], rest: ['KeyH'],
  }, {
    left: ['ArrowLeft'], right: ['ArrowRight'], jump: ['Period', 'ArrowUp'], note: ['Slash'], rest: ['Comma'],
  }] },
};

export interface TouchLayout { mirror: boolean; size: number; offset: Partial<Record<Action, { x: number; y: number }>> }
export interface Settings {
  version: 1;
  solo: KeyMap; duo: [KeyMap, KeyMap]; pads: [PadMap, PadMap];
  touch: TouchLayout; volume: number;
}

export const cloneKeys = (k: KeyMap): KeyMap =>
  ({ left: [...k.left], right: [...k.right], jump: [...k.jump], note: [...k.note], rest: [...k.rest] });

export function defaults(): Settings {
  return {
    version: 1, solo: cloneKeys(PRESETS.entrambe.keys[0]),
    duo: [cloneKeys(PRESETS.due.keys[0]), cloneKeys(PRESETS.due.keys[1])],
    pads: [{ ...PAD_DEFAULT }, { ...PAD_DEFAULT }],
    touch: { mirror: false, size: 1, offset: {} }, volume: 0.8,
  };
}

export interface Conflict { player: number; action: Action }
export function findConflict(maps: readonly KeyMap[], player: number, action: Action, code: string): Conflict | null {
  for (let p = 0; p < maps.length; p++) for (const a of ACTIONS) {
    if (p === player && a === action) continue;
    if (maps[p]![a].includes(code)) return { player: p, action: a };
  }
  return null;
}

/** Assegna `code` allo slot. In caso di conflitto (già confermato) scambia con il tasto sostituito. */
export function bind(maps: readonly KeyMap[], player: number, action: Action, slot: number, code: string): void {
  const list = maps[player]![action];
  if (list.includes(code)) return;
  const old = list[slot];
  const c = findConflict(maps, player, action, code);
  if (c) {
    const other = maps[c.player]![c.action], i = other.indexOf(code);
    if (old !== undefined) other[i] = old; else other.splice(i, 1);
  }
  if (slot < list.length) list[slot] = code; else if (list.length < MAX_KEYS) list.push(code);
}

/** Vince l'ultima direzione premuta (l'ordine di inserimento di Set è quello di pressione). */
export function readKeys(map: KeyMap, held: ReadonlySet<string>): Record<Action, boolean> {
  const on = (a: Action): boolean => map[a].some((k) => held.has(k));
  let last: 'left' | 'right' | null = null;
  for (const code of held) { if (map.left.includes(code)) last = 'left'; else if (map.right.includes(code)) last = 'right'; }
  return { left: last === 'left', right: last === 'right', jump: on('jump'), note: on('note'), rest: on('rest') };
}

/** Accetta solo impostazioni valide della versione corrente, altrimenti predefiniti. */
export function parseSettings(json: string | null): Settings {
  const d = defaults();
  if (!json) return d;
  try {
    const s = JSON.parse(json) as Partial<Settings>;
    if (s.version !== 1) return d;
    const okMap = (m: unknown): m is KeyMap => !!m && typeof m === 'object' && ACTIONS.every((a) => {
      const v = (m as Record<string, unknown>)[a];
      return Array.isArray(v) && v.length <= MAX_KEYS && v.every((k) => typeof k === 'string' && !FORBIDDEN.test(k));
    });
    const okPad = (m: unknown): m is PadMap => !!m && typeof m === 'object' && ACTIONS.every((a) => Number.isInteger((m as Record<string, unknown>)[a]));
    if (okMap(s.solo)) d.solo = s.solo;
    if (Array.isArray(s.duo) && okMap(s.duo[0]) && okMap(s.duo[1])) d.duo = [s.duo[0], s.duo[1]];
    if (Array.isArray(s.pads) && okPad(s.pads[0]) && okPad(s.pads[1])) d.pads = [s.pads[0], s.pads[1]];
    if (s.touch && typeof s.touch.size === 'number') {
      d.touch = { mirror: !!s.touch.mirror, size: Math.min(1.5, Math.max(0.7, s.touch.size)), offset: {} };
      for (const a of ACTIONS) {
        const o = s.touch.offset?.[a];
        if (o && Number.isFinite(o.x) && Number.isFinite(o.y)) d.touch.offset[a] = { x: o.x, y: o.y };
      }
    }
    if (typeof s.volume === 'number') d.volume = Math.min(1, Math.max(0, s.volume));
    return d;
  } catch { return defaults(); }
}
