import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { BAR, BPM, FALLS_ON, SWING_GONE, SWING_HOLD, FRAG_ALL, FRAG_SCORE, OFFBEAT, CELL, ENERGY_MAX, FP, HZ, QUARTER, REST_TICKS, SIXTEENTH, TILE, px } from '../game/const.ts';
import { tileAt, LEVELS, palestra, respiro, canne, riflessi, swing, tacet, ouverture, ottantotto, fanfara, stringY, type Level } from '../game/level.ts';
import { body, hazards, HUSH, keyX, litLevel, openFor, phases, roomX, type Form } from '../game/bosses.ts';
import { beatOffset, covered, dynamics, keyUp, swingAt, lidOpen, hornState, humOpen, pitchAt, Sim } from '../game/sim.ts';
import { MONSTERS, NO_INPUT, noteForHold, REPLIES, NOTE_ORDER, tintOf, type CompanionKind, type Input, type Monster, type MonsterKind } from '../game/types.ts';
import { ACTIONS, bind, defaults, findConflict, FORBIDDEN, parseSettings, PRESETS, readKeys, type KeyMap, type PresetId } from '../input/bindings.ts';
import { Bot } from '../game/bot.ts';

let done = 0, failed = 0;
const test = (name: string, fn: () => void): void => {
  try { fn(); done++; console.log(`  ok  ${name}`); }
  catch (e) { failed++; console.log(`FAIL  ${name}\n      ${(e as Error).message.split('\n').slice(0, 6).join('\n      ')}`); }
};
const I = (o: Partial<Input> = {}): Input => ({ ...NO_INPUT, ...o });
const run = (s: Sim, n: number, i: Input = I()): string[] => {
  const ev: string[] = [];
  for (let k = 0; k < n; k++) { s.step([i]); ev.push(...s.events.map((e) => e.t)); }
  return ev;
};
/** pianura vuota: un pezzo del primo schema con i soli elementi richiesti */
const plain = (kind?: MonsterKind, gap = 100, phase = 0): Level => {
  const l = ouverture(); l.arenas = []; l.rests = [];
  l.checkpoints = [{ x: 26 * TILE, y: 60 * TILE, name: 'prova' }];
  const x = 26 * TILE + gap; l.monsters = kind ? [{ kind, x, y: (kind === 'fischio' ? 59.6 : kind === 'larsen' ? 59.4 : 60) * TILE, min: x, max: x, phase }] : [];
  return l;
};
const kill = (s: Sim, m: Monster): void => { while (s.monsters.includes(m)) { m.born = 0; m.hurt = 0; m.phase = 0; (s as unknown as { kill(m: Monster, h: object): void }).kill(m, { kind: 'semicroma', pitch: 3, onBeat: false }); s.step([I()]); } };

test('SR-021 i valori musicali sono tick interi a 112,5 BPM', () => {
  assert.equal(BPM, 112.5); assert.equal((HZ * 60) / BPM, QUARTER); assert.equal(QUARTER / 4, SIXTEENTH); assert.equal(BAR, 4 * QUARTER);
});
test('SR-030 la durata della pressione sceglie il valore della nota', () => {
  assert.deepEqual([1, 19, 20, 47, 48, 95, 96, 128].map(noteForHold),
    ['semicroma', 'semicroma', 'semiminima', 'semiminima', 'minima', 'minima', 'semibreve', 'semibreve']);
});
test('SR-031 una battuta di energia: 128 tick di nota, poi si rilascia da sola', () => {
  const s = new Sim(ouverture()); s.monsters = [];
  run(s, 1, I({ note: true }));
  const ev = run(s, 126, I({ note: true }));
  assert.ok(!ev.includes('noteStop')); assert.ok(run(s, 2, I({ note: true })).includes('noteStop'));
  assert.equal(s.shots[0]!.kind, 'semibreve');
  run(s, 140); assert.equal(s.players[0]!.energy, ENERGY_MAX);
});
test('SR-032 la nota rilasciata viaggia e colora il terreno', () => {
  const s = new Sim(ouverture()); s.monsters = [];
  run(s, 30, I({ note: true })); assert.equal(s.shots.length, 0);
  run(s, 2); assert.equal(s.shots.length, 1);
  const c = s.colour; run(s, 40); assert.ok(s.colour > c);
});
test('SR-033 altezza diversa, nota diversa', () => {
  const l = ouverture(); assert.ok(pitchAt(l, px(1400)) > pitchAt(l, px(1536)));
});
test('SR-034 la tinta dice durata e altezza', () => {
  const t = new Set(NOTE_ORDER.flatMap((k) => [0, 1, 2, 3, 4].map((p) => tintOf(p, k)))); assert.equal(t.size, 20);
});
test('SR-040 la pausa si raccoglie, si usa una volta e ferma rumori e tempo ma non il giocatore', () => {
  const l = plain('crepitio', 300), s = new Sim(l);
  assert.ok(run(s, 2, I({ rest: true })).includes('noRest')); assert.ok(!s.frozen); run(s, 2);
  s.players[0]!.rests = 1; const b = s.beat, x = s.players[0]!.x, m = s.monsters[0]!, y = m.y;
  run(s, REST_TICKS - 1, I({ rest: true, right: true }));
  assert.equal(s.beat, b); assert.equal(m.y, y); assert.ok(s.players[0]!.x > x); assert.equal(s.players[0]!.rests, 0);
  run(s, 3); assert.ok(!s.frozen);
});
test('SR-041 la pausa sta fuori dalla riserva di note', () => {
  const s = new Sim(plain()); s.players[0]!.rests = 1; run(s, 20, I({ rest: true })); assert.ok(s.frozen); assert.equal(s.players[0]!.energy, ENERGY_MAX);
});
test('SR-042 PAUSA premuta subito dopo una nota breve non si perde', () => {
  const s = new Sim(plain()); s.players[0]!.rests = 1; run(s, 2, I({ note: true })); run(s, 8, I({ rest: true })); assert.ok(s.frozen);
});
test('SR-050 Ronzio: colpo valido solo quando si assottiglia', () => {
  for (const open of [true, false]) {
    const s = new Sim(plain('ronzio', 45)), m = s.monsters[0]!; run(s, 1);
    while ([0, 1, 2, 3, 4].some((d) => humOpen(s.beat + d, m.phase) !== open)) run(s, 1);
    run(s, 2, I({ note: true })); assert.equal(m.hp < 2, open);
  }
});
test('SR-051 Larsen: una nota torna indietro, due di durata uguale non bastano, due diverse lo saturano, in pausa ne basta una', () => {
  const go = (second: number): Sim => { const s = new Sim(plain('larsen', 90)); run(s, 3, I({ note: true })); run(s, 7); if (second) { run(s, second, I({ note: true })); run(s, 14); } return s; };
  const a = go(0); assert.ok(run(a, 60).includes('echo')); assert.equal(a.monsters.length, 1);
  assert.equal(go(3).monsters.length, 1); assert.equal(go(22).monsters.length, 0);
  const c = new Sim(plain('larsen', 90)); c.players[0]!.rests = 1; run(c, 2, I({ note: true })); run(c, 20, I({ rest: true })); assert.equal(c.monsters.length, 0);
});
test('SR-052 Rumore bianco: ignora le note corte, cede alla semibreve', () => {
  const s = new Sim(plain('bianco', 230)); run(s, 30, I({ note: true })); run(s, 45); assert.equal(s.monsters.length, 1);
  s.players[0]!.energy = ENERGY_MAX; run(s, 100, I({ note: true })); run(s, 60); assert.equal(s.monsters.length, 0);
});
test('SR-054 Fischio: cede alle note brevi, non alla semibreve', () => {
  const a = new Sim(plain('fischio', 100)); run(a, 3, I({ note: true })); run(a, 14); assert.equal(a.monsters.length, 0);
  const l = plain('fischio', 200), b = new Sim(l); b.monsters[0]!.y = b.monsters[0]!.homeY; run(b, 100, I({ note: true })); run(b, 5); assert.equal(b.monsters.length, 1);
});
test('SR-053 una corda colpita da una nota scrolla via il rumore', () => {
  const s = new Sim(fanfara()); assert.ok(s.monsters.some((m) => m.perch === 0)); s.pluck(0, 3, 40); run(s, 60); assert.ok(!s.monsters.some((m) => m.perch === 0));
});
test('SR-060 grancassa: solo il salto a tempo supera il muro', () => {
  const peak = (timed: boolean): number => {
    const s = new Sim(ouverture()), d = s.level.drums[0]!, p = s.players[0]!; s.monsters = [];
    p.x = px(d.x + 90); p.y = px(d.y - 80); p.ground = 'aria'; let top = Infinity, hit = false;
    for (let k = 0; k < 90; k++) {
      s.step([I({ jump: timed && !hit && p.y + p.vy * 3 > px(d.y) })]);
      if (s.events.some((e) => e.t === 'drum')) { if (hit) break; hit = true; }
      if (hit) top = Math.min(top, p.y / FP);
    }
    return top;
  };
  const wall = ouverture().drums[0]!.y - 7 * TILE; assert.ok(peak(true) < wall - 8); assert.ok(peak(false) > wall);
});
test('SR-061 la corda si percorre in salita e regge il giocatore', () => {
  const l = fanfara(); l.monsters = []; l.horns = []; const s = new Sim(l), q = l.strings[0]!, p = s.players[0]!; run(s, 140, I({ right: true }));
  assert.equal(p.ground, 'corda'); assert.equal(p.y, stringY(q, p.x)); run(s, 120, I({ right: true })); assert.equal(p.ground, 'terra'); assert.ok(p.y <= px(q.y2));
});
test('SR-062 ogni sbuffo è annunciato per 24 tick', () => {
  const h = fanfara().horns[0]!; let swell = 0;
  for (let b = 0; b < BAR; b++) { const st = hornState(h, b); if (st === 'gonfia') swell++; if (st === 'soffia') { assert.equal(swell, 24); break; } }
});
test('SR-063 senza pezzo un solo salto, con il pezzo doppio', () => {
  const jump = (piece: boolean): boolean => {
    const s = new Sim(ouverture()); s.pieces.timpano = piece; run(s, 1);
    run(s, 15, I({ jump: true })); run(s, 1);
    s.step([I({ jump: true })]); return s.events.some((e) => e.t === 'jump' && e.double);
  };
  assert.equal(jump(false), false); assert.equal(jump(true), true);
});
test('SR-066 torre: doppio salto con tocco breve, margine di almeno mezzo secondo su ogni mensola', () => {
  const l = ouverture(), rise = 4 * TILE;
  let ok = 0;
  for (let at = 8; at < 60; at++) {
    const s = new Sim(l); s.pieces.timpano = true; s.monsters = []; const p = s.players[0]!, y0 = p.y; run(s, 1);
    let top = 0;
    for (let k = 0; k < 90; k++) { s.step([I({ jump: k < at - 1 || (k >= at && k < at + 3) })]); top = Math.max(top, (y0 - p.y) / FP); }
    if (top >= rise) ok++;
  }
  console.log(`      finestra utile per il secondo salto: ${ok} tick`);
  assert.ok(ok >= 30, `${ok} tick`);
});
test('SR-064 caduta: un quarto in meno e ritorno al ritornello', () => {
  const s = new Sim(ouverture(), 1, 2), p = s.players[0]!, y = p.y;
  p.y = px(s.level.h * TILE + 100); p.ground = 'aria'; run(s, 40);
  assert.equal(p.health, 3); assert.equal(p.y, y);
});
test('SR-065 vite finite, partita persa', () => {
  const s = new Sim(ouverture()), p = s.players[0]!;
  p.lives = 1; p.health = 1; p.y = px(s.level.h * TILE + 100); p.ground = 'aria'; run(s, 2); assert.equal(s.status, 'perso');
});
test('SR-067 altalena: il tasto premuto scende, gli altri salgono', () => {
  const l = ottantotto(), g = l.keys.findIndex((k) => k.mode === 'altalena'), k = l.keys[g]!; l.monsters = [];
  const s = new Sim(l), p = s.players[0]!; Object.assign(p, { x: px(k.x + k.w / 2), y: px(k.y - 10), ground: 'aria' }); run(s, 60);
  assert.equal(p.ground, 'tasto'); assert.equal(s.keyOff[g]![0], px(k.travel)); assert.equal(s.keyOff[g]![2], px(-k.travel)); assert.equal(p.y, px(k.y + k.travel));
});
test('SR-068 tasti a tempo: vicini sempre alternati', () => {
  const s = new Sim(ottantotto()); s.monsters = []; run(s, 40); const a = [...s.keyOff[0]!]; run(s, 64); const b = s.keyOff[0]!;
  a.forEach((v, i) => { assert.equal(v === 0, i % 2 === 0); assert.equal(b[i] === 0, i % 2 === 1); });
});
test('SR-069 martelletto: dall’alto si rimbalza, senza ci si fa male', () => {
  for (const has of [true, false]) { const s = new Sim(plain('larsen', 0)), p = s.players[0]!; s.pieces.martelletto = has; p.y -= px(120); p.ground = 'aria'; const ev = run(s, 40); assert.equal(ev.includes('stomp'), has); assert.equal(ev.includes('hurt'), !has); }
});
test('SR-06A mantice: tenendo SALTO si plana', () => {
  const s = new Sim(plain()), p = s.players[0]!; s.pieces.mantice = true; p.y -= px(200); p.ground = 'aria'; run(s, 60, I({ jump: true })); assert.equal(p.vy, px(2));
});
/** porta il giocatore nella prima stanza dello schema */
const enter = (s: Sim, id = 0): void => { const a = s.level.arenas[id]!, p = s.players[0]!; p.x = px(a.area.l + 100); p.y = px(a.floor); p.ground = 'terra'; run(s, 2); };
test('SR-090 stanza: si chiude, le note da sole non la colorano, ogni rumore ne riempie una quota, piena si apre', () => {
  const s = new Sim(ouverture()); s.monsters = []; enter(s); const a = s.level.arenas[0]!, st = s.arenas[0]!;
  assert.equal(st.phase, 'attiva'); assert.equal(s.closedDoors().length, 3); // porta, uscita, uscita della stanza finale
  const painted = (): number => { let n = 0; for (let y = a.area.t; y < a.area.b; y += CELL) for (let x = a.area.l; x < a.area.r; x += CELL) if (s.paint[Math.floor(y / CELL) * s.cw + Math.floor(x / CELL)]) n++; return n; };
  s.players[0]!.invuln = 9999; run(s, 20, I({ note: true })); run(s, 10); assert.equal(painted(), 0);
  let before = 0;
  for (let k = 0; k < a.need; k++) { while (!s.monsters.some((m) => m.arena === 0)) run(s, 1); s.players[0]!.invuln = 9999; kill(s, s.monsters.find((m) => m.arena === 0)!); const n = painted(); assert.ok(n > before); before = n; }
  assert.equal(st.phase, 'piena'); assert.equal(st.cells.length, 0); assert.equal(s.closedDoors().length, 1); assert.deepEqual(s.companions.map((c) => c.kind), ['tamburino']);
});
const withBand = (kinds: CompanionKind[], need: number): Sim => {
  const l = plain('cacofonia', 220); l.start = { pieces: [], companions: kinds }; const s = new Sim(l); s.monsters[0]!.need = need; s.monsters[0]!.hp = 3; run(s, 1); return s;
};
test('SR-095 entrando in una stanza senza toccare il ritornello si rinasce comunque dentro', () => {
  const s = new Sim(ouverture()), a = s.level.arenas[0]!, p = s.players[0]!; s.monsters = []; p.x = px(a.area.l + 200); p.y = px(a.floor - 100); p.ground = 'aria'; run(s, 1);
  assert.equal(s.arenas[0]!.phase, 'attiva'); assert.equal(s.checkpoint, a.cp);
});
test('SR-091 il gregario ripete la sua durata un tempo dopo, le altre no', () => {
  const s = withBand(['tamburino'], 9); run(s, 3, I({ note: true })); let at = 0; for (let k = 1; k < 60 && !at; k++) if (run(s, 1).includes('reply')) at = k; assert.ok(at >= 32 && at <= 37, String(at));
  const q = withBand(['tamburino'], 9); run(q, 25, I({ note: true })); assert.ok(!run(q, 80).includes('reply'));
});
test('SR-092 accordo: una voce sola non basta, due brevi a tempo sì', () => {
  const s = withBand(['tamburino'], 2); run(s, 3, I({ note: true })); run(s, 29); run(s, 3, I({ note: true })); assert.ok(run(s, 40).includes('chord')); assert.equal(s.monsters[0]!.hp, 2);
  const q = withBand([], 2); const ev: string[] = []; for (let k = 0; k < 6; k++) { ev.push(...run(q, 3, I({ note: true })), ...run(q, 14)); } assert.ok(!ev.includes('chord')); assert.equal(q.monsters[0]!.hp, 3);
});
test('SR-092 tre voci: la finestra è di un secondo', () => {
  for (const [gap, ok] of [[28, true], [31, false]] as const) {
    const s = withBand([], 3), hit = (voice: string): void => { (s as unknown as { chord(m: Monster, h: object): void }).chord(s.monsters[0]!, { kind: 'semicroma', pitch: 1, onBeat: false, noteId: 1, voice }); };
    hit('violino'); run(s, gap); hit('tamburino'); run(s, gap); hit('g0'); assert.equal(s.monsters[0]!.hp, ok ? 2 : 3);
  }
});
test('SR-094 nessuno scontro finale chiede note lunghe', () => {
  const short = ['semicroma', 'semiminima'], bosses = LEVELS.flatMap((make) => make().arenas.flatMap((a) => (a.boss ? [a] : [])));
  assert.equal(bosses.length, LEVELS.length);
  for (const a of bosses) { assert.equal(a.boss!.voices, 2); assert.equal(a.need, a.boss!.hp); for (const ask of a.boss!.asks ?? []) assert.ok(ask.length === 2 && ask.every((k) => short.includes(k))); }
});
// ------------------------------------------------ mostri finali
const FORMED: readonly [Form, () => Level][] = [['piano', ottantotto], ['ottoni', fanfara], ['flauto', respiro], ['organo', canne], ['riflesso', riflessi], ['metronomo', swing], ['tacet', tacet]];
const duel = (make: () => Level, n: 1 | 2 = 1): { s: Sim; m: Monster; at: (dx: number, up?: number) => void } => {
  const l = make(), i = l.arenas.findIndex((a) => a.boss), a = l.arenas[i]!, s = new Sim(l, n, a.cp);
  const at = (dx: number, up = 0): void => { for (const p of s.players) Object.assign(p, { x: px(a.area.l + (dx - 1) * TILE - p.id * 14), y: px(a.floor - up), vx: 0, vy: 0, ground: 'aria', invuln: 9999 }); };
  at(4); run(s, 1); const m = s.monsters.find((q) => q.arena === i && q.kind === 'cacofonia')!; s.arenas[i]!.wait = 1e9;
  for (let k = 0; k < 200 && m.born > 0; k++) run(s, 1); return { s, m, at };
};
const sound = (s: Sim, m: Monster, voice: string, kind: string, o: object = {}): void => (s as unknown as { chord(m: Monster, h: object): void }).chord(m, { kind, pitch: 1, onBeat: false, noteId: 1, voice, from: 'gregario', ...o });
const untilOpen = (s: Sim, m: Monster, each: () => void = () => {}): boolean => { for (let k = 0; k < 1500; k++) { if (openFor(s, m) > 70) return true; each(); run(s, 1); } return false; };
const help = (s: Sim, m: Monster, at: (dx: number, up?: number) => void): void => {
  // ciò che farebbe il giocatore per scoprirlo: pesta il tasto acceso, colora sotto Tacet
  if (m.form === 'piano' && m.boss!.ph === 2) { const p = s.players[0]!; p.x = px(keyX(m.boss!, m.boss!.lit)); if (p.ground === 'aria') p.y = Math.min(p.y, px(m.boss!.arena.floor - 2)); }
  if (m.form === 'tacet' && m.boss!.ph === 3) for (const d of [-40, 40]) s.colourDisc(m.x + px(d), m.y - px(20), 44, 1, 'semiminima');
  void at;
};
test('SR-140 ogni titolo ha il suo mostro: la Cacofonia in Ouverture, sette forme dopo', () => {
  assert.deepEqual(LEVELS.map((f) => f().arenas.find((a) => a.boss)!.boss!.form), [undefined, ...FORMED.map((q) => q[0])]);
  assert.equal(canne().chases.some((c) => c.escort), true);
});
test('SR-141 il bot li batte tutti entrando nella stanza in momenti diversi', () => {
  for (const [form, make] of FORMED) for (const wait of [0, 47, 131]) {
    const l = make(), s = new Sim(l, 1, l.arenas.find((a) => a.boss)!.cp), b = new Bot(); (b as unknown as { gone: boolean }).gone = true; run(s, wait);
    for (let k = 0; k < 60 * 150 && s.status === 'gioco'; k++) s.step([b.step(s)]); assert.equal(s.status, 'vinto', `${form} dopo ${wait}`);
  }
});
test('SR-142 nessun colpo senza almeno mezzo secondo di avviso', () => {
  for (const [form, make] of FORMED) for (const hits of [0, 2]) {
    const { s, m, at } = duel(make); m.hp = m.full - hits; const told = new Map<string, number>(); let seen = 0;
    for (let k = 0; k < 2400; k++) {
      if (k % 90 === 0) at(5 + ((k / 90) * 5) % 12); run(s, 1);
      const now = new Set<string>();
      for (const z of hazards(m)) {
        if (['asta', 'onda', 'coda'].includes(z.look)) continue; // l'asta si vede arrivare, coda e onda seguono la polvere e il tonfo
        const key = `${z.look}${Math.round((z.r.l + z.r.r) / 2)},${Math.round(z.r.b)}`;
        now.add(key);
        if (!z.on) { if (!told.has(key)) told.set(key, k); } else { seen++; const t = told.get(key); assert.ok(t !== undefined && k - t >= (['martello', 'pezzo', 'colonna'].includes(z.look) ? 60 : 30), `${form} ${key} avviso ${t === undefined ? 'assente' : k - t}`); }
      }
      for (const key of told.keys()) if (!now.has(key)) told.delete(key);
    }
    if (!['riflesso', 'metronomo'].includes(form)) assert.ok(seen > 0, form);
  }
});
test('SR-143 c’è sempre un posto sicuro a terra o su una mensola', () => {
  for (const [form, make] of FORMED) for (const hits of [0, 2]) {
    const { s, m, at } = duel(make); m.hp = m.full - hits; const l = s.level, b = m.boss!;
    const spots: [number, number][] = []; for (let dx = 1.6; dx < 26.6; dx += 0.5) for (const up of [0, 3, 6]) { const tx = Math.floor((roomX(b, dx)) / TILE), ty = b.arena.floor / TILE - up; if (up === 0 || tileAt(l, tx, ty) === 2) spots.push([roomX(b, dx), b.arena.floor - up * TILE]); }
    for (let k = 0; k < 1600; k++) {
      if (k % 70 === 0) at(4 + ((k / 70) * 3) % 14); run(s, 1); const hz = hazards(m).filter((z) => z.on), r = body(m);
      const free = spots.some(([x, y]) => (x + 12 < r.l || x - 12 > r.r || y < r.t) && !hz.some((z) => x + 9 > z.r.l && x - 9 < z.r.r && y - 2 > z.r.t && y - 36 < z.r.b)); assert.ok(free, `${form} tick ${k}`);
    }
  }
});
test('SR-144 chiuso non cede, aperto sì; e la durata sbagliata non toglie punti', () => {
  for (const [form, make] of FORMED) {
    const { s, m, at } = duel(make); while (openFor(s, m) > 0) run(s, 1); const hp = m.hp, ask = s.askOf(m)!;
    if (m.boss!.ph === 0) { sound(s, m, 'g0', ask[0]!); sound(s, m, 'flauto', ask[1]!); assert.equal(m.hp, hp, `${form} da chiuso`); }
    assert.ok(untilOpen(s, m, () => help(s, m, at)), form); m.voices = [];
    sound(s, m, 'g0', 'semibreve'); sound(s, m, 'flauto', 'minima'); assert.equal(m.hp, hp, `${form} note sbagliate`);
    const q = s.askOf(m)!; sound(s, m, 'g0', q[0]!, { from: 'gregario' }); sound(s, m, 'flauto', q[1]!); assert.equal(m.hp, hp - 1, `${form} aperto`); assert.equal(m.stun, 100);
  }
});
test('SR-145 in due l’accordo riesce anche senza gregari, e chiede note che si possono suonare', () => {
  for (const [form, make] of FORMED) {
    const { s, m, at } = duel(make, 2); s.companions = [];
    while (m.hp > 0) { assert.ok(untilOpen(s, m, () => help(s, m, at)), form); const q = s.askOf(m)!; sound(s, m, 'g0', q[0]!); sound(s, m, 'g1', q[1]!); run(s, 1); }
    assert.equal(s.arenas.at(-1)!.phase, 'piena', form);
  }
  for (const [, make] of FORMED) for (const only of ['tamburino', 'flauto'] as const) { const { s, m } = duel(make); s.companions = s.companions.filter((c) => c.kind === only); if (!s.companions.length) continue; for (let h = 0; h < m.full; h++) { m.hp = m.full - h; assert.ok(s.askOf(m)!.includes(REPLIES[only])); } }
});
test('SR-146 un rumore piccolo per volta, sei secondi dopo l’ultimo; nessuno col Riflesso', () => {
  for (const [form, make] of FORMED) {
    const l = make(), i = l.arenas.findIndex((a) => a.boss), s = new Sim(l, 1, l.arenas[i]!.cp), p = s.players[0]!; p.x += px(40); run(s, 1); let gap = 0, seen = 0;
    for (let k = 0; k < 1700; k++) {
      p.invuln = 9999; run(s, 1); const small = s.monsters.filter((m) => m.arena === i && m.kind !== 'cacofonia'); assert.ok(small.length <= 1);
      if (small[0]) { assert.ok(gap >= 355, `${form} ${gap}`); seen++; assert.ok(['crepitio', 'fischio'].includes(small[0].kind)); small[0].hp = 0; gap = 0; } else gap++;
    }
    assert.equal(seen > 1, form !== 'riflesso', form);
  }
});
test('SR-147 Bombardone: prende fiato, tira il giocatore e curva le note', () => {
  const { s, m, at } = duel(fanfara); while (m.boss!.ph !== 1) run(s, 1); at(8); const p = s.players[0]!; p.invuln = 60; run(s, 12); const x = p.x; run(s, 20); assert.ok(p.x - x > px(15) && p.x - x < px(30)); run(s, 20, I({ left: true })); assert.ok(p.x < x);
});
test('SR-148 Affanno: il foro con la polvere si apre e chi resta cade', () => {
  const { s, m } = duel(respiro), p = s.players[0]!; run(s, 1); while (m.boss!.ph !== 0 || m.boss!.k > 4) run(s, 1); Object.assign(p, { x: m.x, y: px(m.boss!.arena.floor), vy: 0, invuln: 9999 }); const h = p.health; for (let k = 0; k < 200 && p.health === h; k++) run(s, 1); assert.equal(p.health, h - 1);
});
test('SR-149 Ripieno: conta l’altezza della nota', () => {
  const { s, m } = duel(canne); assert.equal(litLevel(m), 1); assert.ok(untilOpen(s, m)); const y = (up: number): number => px(m.boss!.arena.floor - up);
  sound(s, m, 'g0', 'semiminima', { from: 'giocatore', y: y(22) }); sound(s, m, 'tamburino', 'semicroma'); assert.equal(m.hp, 3); m.voices = []; sound(s, m, 'g0', 'semiminima', { from: 'giocatore', y: y(118) }); sound(s, m, 'tamburino', 'semicroma'); assert.equal(m.hp, 2);
});
test('SR-150 Riflesso: specchio in ritardo, nota nera dopo un battito, falso dal terzo accordo', () => {
  const { s, m, at } = duel(riflessi), a = m.boss!.arena.area, c = (a.l + a.r) / 2, p = s.players[0]!; at(8); p.invuln = 60; run(s, 30); assert.ok(Math.abs(m.x / FP - (2 * c - p.x / FP)) < 2);
  run(s, 4, I({ note: true })); let t = 0; for (; t < 80 && !s.shots.some((q) => q.from === 'mostro'); t++) run(s, 1); assert.ok(t >= 28 && t <= 40, String(t)); assert.equal(m.boss!.twins.length, 0);
  m.hp = 2; p.invuln = 70; run(s, 70); const f = m.boss!.twins[0]!; assert.ok(f.fake); const x = f.x, y = m.x; run(s, 20, I({ right: true })); assert.ok(f.x > x && m.x < y);
});
test('SR-151 Metronomo: accelera, la cassa resta aperta uguale, in levare vale due, la massa regge', () => {
  const { s, m } = duel(swing); assert.deepEqual([0, 1, 2, 3, 4].map((h) => { m.hp = 5 - h; return phases(m)[0]; }), [96, 80, 64, 48, 40]); m.hp = 5; assert.ok([0, 1, 2, 3, 4].every((h) => { m.hp = 5 - h; return phases(m)[1] === 96; })); m.hp = 5;
  assert.ok(untilOpen(s, m)); sound(s, m, 'g0', 'semiminima'); sound(s, m, 'tamburino', 'semicroma', { onBeat: true }); assert.equal(m.hp, 3); assert.equal(s.arenas.at(-1)!.done, 2);
  run(s, 110); const p = s.players[0]!, i = s.level.swings.findIndex((d) => d.arena !== undefined); while (m.boss!.ph !== 1) run(s, 1); Object.assign(p, { x: s.swings[i]!.x, y: s.swings[i]!.y - px(20), vy: 0, vx: 0, ground: 'aria', invuln: 0 }); const h = p.health; run(s, 20); assert.equal(p.ground, 'pendolo'); assert.equal(p.health, h);
});
test('SR-152 Tacet: sul grigio le note passano, sul colore no; dopo l’accordo un gregario tace', () => {
  const { s, m } = duel(tacet); while (m.boss!.ph !== 3) run(s, 1); assert.equal(openFor(s, m), 0); s.colourDisc(m.x - px(40), m.y - px(20), 44, 1, 'semiminima'); s.colourDisc(m.x + px(40), m.y - px(20), 44, 1, 'semiminima'); assert.ok(openFor(s, m) > 0);
  const q = s.askOf(m)!; sound(s, m, 'g0', q[0]!); sound(s, m, 'flauto', q[1]!); assert.equal(m.hp, 3); assert.equal(s.companions.find((c) => c.kind === 'tamburino')!.mute, HUSH); assert.deepEqual(s.askOf(m), ['semiminima', 'semiminima']);
  while ((m.boss!.ph as number) !== 1 || m.stun > 0) run(s, 1); assert.equal(s.coloured(m), false);
});
test('SR-093 gregario scordato: si riprende toccandolo, o torna da solo', () => {
  for (const touch of [true, false]) {
    const l = plain('larsen', 300); l.start = { pieces: [], companions: ['tamburino'] }; const s = new Sim(l), c = s.companions[0]!; run(s, 70);
    c.x = s.monsters[0]!.x; c.y = s.monsters[0]!.y - px(20); c.invuln = 0; run(s, 1); assert.equal(c.state, 'scordato'); s.monsters = [];
    if (touch) { c.x = s.players[0]!.x; c.y = s.players[0]!.y - px(20); run(s, 1); } else { run(s, 500); assert.equal(c.state, 'scordato'); run(s, 110); }
    assert.equal(c.state, 'segue');
  }
});
test('SR-110 foro: chiuso regge, aperto lascia cadere, mezza battuta ciascuno', () => {
  const l = respiro(); l.monsters = []; const g = l.keys.findIndex((k) => k.mode === 'foro'), d = l.keys[g]!, s = new Sim(l), p = s.players[0]!;
  let open = 0; for (let b = 0; b < BAR; b++) if (lidOpen(d, b)) open++; assert.equal(open, 64);
  Object.assign(p, { x: px(d.x + d.w / 2), y: px(d.y), ground: 'tasto' }); run(s, 40); assert.equal(p.y, px(d.y)); run(s, 60); assert.ok(p.y > px(d.y + 40));
});
test('SR-110 nella salita di Canne le mensole che si aprono reggono più a lungo', () => {
  const lids = canne().keys.filter((k) => k.mode === 'foro'); assert.equal(lids.length, 2);
  for (const d of lids) { let shut = 0; for (let b = 0; b < BAR; b++) if (!lidOpen(d, b)) shut++; assert.equal(shut, 88); }
});
test('SR-111 la stanza scende di un gradino a ogni rumore, fino all’uscita', () => {
  const s = new Sim(respiro(), 1, 2), a = s.level.arenas[0]!, g = s.level.keys.findIndex((k) => k.mode === 'zattera'), d = s.level.keys[g]!, p = s.players[0]!;
  s.monsters = []; Object.assign(p, { x: px(d.x + 200), y: px(d.y), ground: 'tasto', invuln: 99999 }); run(s, 3); assert.equal(s.arenas[0]!.phase, 'attiva');
  for (let k = 1; k <= a.need; k++) { while (!s.monsters.some((m) => m.arena === 0)) run(s, 1); kill(s, s.monsters.find((m) => m.arena === 0)!); run(s, 90); assert.ok(Math.abs(s.keyOff[g]![0]! - (px(d.travel) * k) / a.need) < px(1)); assert.ok(Math.abs(p.y - px(d.y) - s.keyOff[g]![0]!) < px(3)); }
  assert.equal(s.arenas[0]!.phase, 'piena'); assert.equal(s.companions[0]!.kind, 'flauto'); assert.deepEqual(s.bench, ['trombone']);
});
test('SR-112 leggio: un cambio per passaggio, al massimo tre, in quattro passaggi si vedono tutte le formazioni', () => {
  const s = new Sim(canne()), p = s.players[0]!, q = s.level.stands[0]!; s.monsters = []; const seen = new Set<string>();
  for (let k = 0; k < 4; k++) {
    Object.assign(p, { x: px(q.x), y: px(q.y), vx: 0, vy: 0, ground: 'terra' }); run(s, 10); assert.equal(s.companions.length, 3); assert.equal(s.bench.length, 1); seen.add(s.bench[0]!);
    Object.assign(p, { x: px(q.x - 60) }); run(s, 5);
  }
  assert.equal(seen.size, 4);
});
test('SR-113 sigillo: serve proprio il gregario di quella durata', () => {
  for (const ask of NOTE_ORDER) for (const with_ of [true, false]) {
    const l = plain(), kinds = (['tamburino', 'violino', 'trombone', 'flauto'] as const).filter((k) => (REPLIES[k] === ask) === with_);
    l.start = { pieces: [], companions: [...kinds] }; l.tutti = true; l.seals = [{ x: 26 * TILE + 150, y: 60 * TILE, h: 380, ask, cp: 0 }];
    const s = new Sim(l); run(s, 1); run(s, { semicroma: 3, semiminima: 24, minima: 52, semibreve: 100 }[ask], I({ note: true })); run(s, 90);
    assert.equal(s.seals[0]!.open, with_, `${ask} ${with_}`);
  }
});
test('SR-114 richieste: contano voci diverse con le durate giuste', () => {
  const v = (x: 'g0' | 'flauto', k: 'semicroma' | 'semiminima') => ({ v: x, k, t: 0 });
  assert.equal(covered([v('g0', 'semicroma')], ['semicroma', 'semicroma']), 1); assert.equal(covered([v('g0', 'semicroma'), v('flauto', 'semiminima')], ['semiminima', 'semicroma']), 2);
});
test('SR-115 il silenzio sale, sul colore rallenta, in pausa si ferma, toccarlo costa un quarto', () => {
  const go = (colour: boolean): number => {
    const s = new Sim(canne()), p = s.players[0]!, c = s.level.chases[0]!; s.monsters = [];
    if (colour) s.paint.fill(3); Object.assign(p, { x: px(c.l + 300), y: px(c.from - 9 * TILE) }); run(s, 1); assert.equal(s.chases[0]!.state, 'sale'); s.chases[0]!.y = px(c.from - 6 * TILE); const a = s.chases[0]!.y; // fuori dal terreno pieno
    for (let k = 0; k < 40; k++) { Object.assign(p, { y: px(c.from - 9 * TILE), vy: 0 }); s.step([I()]); } return a - s.chases[0]!.y;
  };
  assert.ok(go(true) < go(false) * 0.4);
  const s = new Sim(canne()), p = s.players[0]!, c = s.level.chases[0]!; s.monsters = []; Object.assign(p, { x: px(c.l + 300), y: px(c.from - 9 * TILE), rests: 1 }); run(s, 1);
  const y = s.chases[0]!.y; run(s, 1, I({ rest: true })); const y1 = s.chases[0]!.y; run(s, 20, I({ rest: true })); assert.ok(y1 <= y); assert.equal(s.chases[0]!.y, y1);
  run(s, 130); s.chases[0]!.y = p.y - px(20); const h = p.health; run(s, 1); assert.equal(p.health, h - 1);
});
test('SR-116 un accordo sulla scorta fa arretrare il silenzio e accorcia lo scontro in cima', () => {
  const s = new Sim(canne(), 1, 4), p = s.players[0]!, c = s.level.chases[1]!; s.monsters = []; Object.assign(p, { x: px(c.l + 200), y: px(c.from - 8 * TILE), ground: 'aria' }); run(s, 100);
  const m = s.monsters.find((q) => q.escort)!; assert.ok(m); const y = s.chases[1]!.y, hit = (voice: string): void => { (s as unknown as { chord(m: Monster, h: object): void }).chord(m, { kind: 'semicroma', pitch: 1, onBeat: false, noteId: 1, voice }); };
  hit('g0'); hit('tamburino'); assert.equal(s.escortHits, 1); assert.ok(s.chases[1]!.y > y); assert.ok(m.hp > 0);
  s.level.checkpoints.length; enter(s, 0); const boss = s.monsters.find((q) => q.kind === 'cacofonia' && !q.escort)!; assert.equal(boss.hp, 2);
});
test('SR-117 Tacet: l’orchestra sparisce e torna un musicista alla volta', () => {
  const s = new Sim(tacet()), p = s.players[0]!; assert.equal(s.companions.length, 4); p.x = px(s.level.theft! + 5); assert.ok(run(s, 1).includes('theft')); assert.equal(s.companions.length, 0);
  assert.deepEqual(s.level.arenas.map((a) => a.reward), ['tamburino', 'violino', 'trombone', 'flauto', undefined]);
  s.level.seals.forEach((q, i) => assert.equal(REPLIES[s.level.arenas[i]!.reward!], q.ask));
});
const finish = (make: () => Level, cp: number): Sim => { const s = new Sim(make(), 1, cp), b = new Bot(); if (cp) (b as unknown as { gone: boolean }).gone = true; for (let k = 0; k < 60 * 300 && s.status === 'gioco'; k++) s.step([b.step(s)]); return s; };
for (const make of LEVELS) {
  const l = make();
  test(`SR-011 ${l.name}: si finisce con i soli comandi`, () => {
    const s = finish(make, 0), p = s.players[0]!;
    assert.equal(s.status, 'vinto', `fermo a (${(p.x / FP / TILE).toFixed(1)}, ${(p.y / FP / TILE).toFixed(1)}) ritornello ${s.checkpoint} vite ${p.lives}`);
    assert.equal(s.frags, l.frags.length, `frammenti mancanti: ${s.fragsLeft.flatMap((q, i) => (q ? [i] : []))}`);
    console.log(`      bot: ${(s.tick / 60).toFixed(0)} s, rumori ${s.kills}, colore ${(s.colour * 100).toFixed(0)}% (${dynamics(s.colour)}), quarti ${p.health}, vite ${p.lives}`);
  });
  test(`SR-013 ${l.name}: si finisce partendo da ogni ritornello`, () => {
    const bad = l.checkpoints.flatMap((c, i) => (finish(make, i).status === 'vinto' ? [] : [c.name])); assert.deepEqual(bad, []);
  });
}
test('SR-020 stessi comandi, stesso stato', () => {
  for (const make of LEVELS) { const go = (): string => { const s = new Sim(make()), b = new Bot(); for (let k = 0; k < 3500; k++) s.step([b.step(s)]); return s.hash(); }; assert.equal(go(), go()); }
});
test('SR-100 palestra: ogni elemento ha una postazione, su terreno e lontana dai rumori', () => {
  const l = palestra(), kinds = new Set(l.monsters.map((m) => m.kind));
  for (const k of Object.keys(MONSTERS) as MonsterKind[]) assert.ok(kinds.has(k), k);
  assert.deepEqual([...new Set(l.drums.map((d) => d.kind))].sort(), ['cassa', 'rullante']); assert.ok(l.strings.length && l.arenas.length);
  assert.ok(l.keys.some((k) => k.mode === 'altalena') && l.keys.some((k) => k.mode === 'tempo')); assert.ok(l.horns.some((h) => h.dir === 'su') && l.horns.some((h) => h.dir === 'giu'));
  assert.ok(l.monsters.every((m) => m.again)); assert.ok(l.keys.some((k) => k.mode === 'foro') && l.chases.length); assert.equal(new Set(l.seals.map((q) => q.ask)).size, 4);
  l.checkpoints.forEach((c, i) => {
    const s = new Sim(palestra()); s.visit(i); const ev = run(s, 240); const p = s.players[0]!;
    assert.equal(p.ground, 'terra', c.name); assert.equal(p.checkpoint, i, c.name); assert.ok(Math.abs(p.x - px(c.x)) < px(4), c.name);
    if (!l.arenas.some((a) => a.cp === i) && c.name !== 'Accordo') assert.ok(!ev.includes('hurt'), c.name);
  });
});
test('SR-101 palestra: nessuna perdita, rumori che tornano, stanza che si ripete', () => {
  const s = new Sim(palestra()), p = s.players[0]!, n = s.monsters.length;
  for (let k = 0; k < 6; k++) { p.y = px(s.level.h * TILE + 100); p.ground = 'aria'; run(s, 40); } assert.equal(p.health, 4); assert.equal(p.lives, 3); assert.equal(s.status, 'gioco');
  kill(s, s.monsters[0]!); assert.equal(s.monsters.length, n - 1); run(s, 95); assert.equal(s.monsters.length, n);
  enter(s); assert.equal(s.arenas[0]!.phase, 'attiva'); s.visit(0); assert.equal(s.arenas[0]!.phase, 'attesa'); assert.equal(s.monsters.length, n);
});
test('SR-102 gli aiuti restano spenti negli schemi', () => {
  for (const make of LEVELS) assert.deepEqual(new Sim(make()).aids, { safe: false, energy: false, rests: false });
});
test('SR-012 in due: chi resta indietro raggiunge il compagno, e la stanza prende entrambi', () => {
  const s = new Sim(ouverture(), 2); s.monsters = []; const [a, b] = s.players as [typeof s.players[0], typeof s.players[0]];
  a!.x = px(36 * TILE); a!.y = px(60 * TILE); run(s, 2); assert.ok(Math.abs(a!.x - b!.x) < px(40));
  b!.x -= px(200); enter(s); const r = s.level.arenas[0]!.area; assert.ok(b!.x / FP > r.l);
});
test('SR-130 cinque frammenti per schema, fuori dalla strada, con premio e premio per tutti', () => {
  for (const make of LEVELS) assert.equal(make().frags.length, 5);
  const l = plain(); l.frags = [0, 1].map((i) => ({ x: (26 + i * 6) * TILE, y: 60 * TILE })); const s = new Sim(l); s.monsters = [];
  run(s, 1); assert.equal(s.frags, 1); assert.ok(s.score >= FRAG_SCORE && s.score < FRAG_ALL);
  s.players[0]!.x = px(32 * TILE); run(s, 1); assert.equal(s.frags, 2); assert.ok(s.score >= 2 * FRAG_SCORE + FRAG_ALL); run(s, 5); assert.equal(s.frags, 2);
});
const pond = (kind: 'pozza' | 'cascata'): Sim => { const l = plain(); l.waters = [{ kind, l: 27 * TILE, t: (kind === 'pozza' ? 59 : 50) * TILE, r: (kind === 'pozza' ? 35 : 28.2) * TILE, b: 60 * TILE }]; const s = new Sim(l); s.monsters = []; return s; };
test('SR-131 pozza: la nota che ci passa sopra affonda, all’asciutto va dritta', () => {
  const drop = (s: Sim): number => { s.players[0]!.y = px(57.5 * TILE); run(s, 3, I({ note: true })); for (let k = 0; k < 20 && !s.shots.length; k++) run(s, 1); const y = s.shots[0]!.y; run(s, 14); return (s.shots[0]?.y ?? Infinity) - y; };
  const dry = pond('pozza'); dry.level.waters.length = 0; assert.equal(drop(dry), 0); assert.ok(drop(pond('pozza')) > px(8));
});
test('SR-132 pozza: si nuota, e a pelo d’acqua il salto è pieno', () => {
  const s = new Sim(riflessi()), w = s.level.waters.find((q) => q.kind === 'pozza')!, p = s.players[0]!; s.monsters = [];
  p.x = px((w.l + w.r) / 2); p.y = px(w.b - 10); p.ground = 'aria'; run(s, 2); assert.ok(p.wet);
  const y = p.y; for (let k = 0; k < 4; k++) { run(s, 1, I({ jump: true })); run(s, 14); } assert.ok(p.y < y - px(60));
  let out = false; for (let k = 0; k < 40 && !out; k++) { run(s, 1, I({ jump: true })); run(s, 9); out = p.y < px(w.t - 20); } assert.ok(out);
});
test('SR-133 cascata: ogni nota si accorcia di un valore, la semicroma si spegne, a cascata ferma passa intera', () => {
  const go = (hold: number, offset?: number): string[] => { const s = pond('cascata'), seen: string[] = []; if (offset !== undefined) s.level.waters[0]!.offset = offset; run(s, hold, I({ note: true })); for (let k = 0; k < 60; k++) { run(s, 1); for (const e of s.events) if (e.t === 'shrink') seen.push(e.kind); else if (e.t === 'douse') seen.push('spenta'); } return seen; };
  assert.deepEqual([4, 24, 52, 100].map((h) => go(h)), [['spenta'], ['semicroma'], ['semiminima'], ['minima']]);
  assert.deepEqual(go(4, FALLS_ON), []); assert.deepEqual(go(4, 0), ['spenta']);
});
test('SR-136 sott’acqua il fiato cala, finito fa male, a galla torna; i gregari non rispondono', () => {
  const s = pond('pozza'), p = s.players[0]!; s.level.waters[0]!.t = 50 * TILE; s.setCompanion('tamburino', true); p.x = px(30 * TILE); run(s, 1);
  assert.ok(!run(s, 4, I({ note: true })).includes('reply')); assert.ok(!run(s, 60).includes('reply'));
  p.energy = 100; run(s, 50); assert.equal(p.energy, 50); assert.equal(p.health, 4); run(s, 60); assert.equal(p.health, 3);
  s.level.waters.length = 0; run(s, 120); assert.equal(p.energy, ENERGY_MAX);
});
test('SR-137 pendolo fragile: cede a chi si ferma, poi torna', () => {
  const l = plain(); l.swings = [{ x: 26 * TILE, y: 50 * TILE, len: 200, reach: 96, w: 96, phase: 64, frail: true }]; const s = new Sim(l), p = s.players[0]!; s.monsters = [];
  p.y = s.swings[0]!.y - px(20); p.x = s.swings[0]!.x; p.ground = 'aria'; run(s, 20); assert.equal(p.ground, 'pendolo');
  assert.ok(!run(s, SWING_HOLD - 40).includes('snap')); assert.ok(run(s, 40).includes('snap')); assert.notEqual(p.ground, 'pendolo'); assert.ok(s.swingLoad[0]! < 0);
  run(s, SWING_GONE + 5); assert.equal(s.swingLoad[0], 0);
});
test('SR-134 pendolo: porta chi ci sta sopra, si ferma in pausa', () => {
  const l = plain(), d = { x: 26 * TILE, y: 50 * TILE, len: 256, reach: 96, w: 96, phase: 64 }; l.swings = [d]; const s = new Sim(l), p = s.players[0]!; s.monsters = [];
  p.y = s.swings[0]!.y - px(20); p.x = s.swings[0]!.x; p.ground = 'aria'; run(s, 20); assert.equal(p.ground, 'pendolo');
  const x = p.x; run(s, 40); assert.equal(p.ground, 'pendolo'); assert.ok(Math.abs(p.x - x) > px(20)); assert.equal(p.y, s.swings[0]!.y);
  p.rests = 1; run(s, 2, I({ rest: true })); run(s, 2); const q = s.swings[0]!.x; run(s, 30); assert.equal(s.swings[0]!.x, q);
  assert.deepEqual(swingAt(d, 0), swingAt(d, BAR * 2));
});
test('SR-135 swing: il bonus è in levare, i tasti in battere stanno su più a lungo ma mai due vicini insieme', () => {
  const a = swing(), b = ouverture(); assert.equal(beatOffset(a, OFFBEAT), 0); assert.equal(beatOffset(b, 0), 0); assert.ok(Math.abs(beatOffset(a, 0)) > 5);
  const up = (k: number): number => Array.from({ length: BAR }, (_, t) => keyUp(a, t, k)).filter(Boolean).length; assert.ok(up(0) > 64 && up(1) < 64 && up(1) >= 48);
  for (let t = 0; t < BAR; t++) assert.notEqual(keyUp(a, t, 0), keyUp(a, t, 1));
});
test('SR-070 preset senza conflitti e senza tasti vietati', () => {
  for (const id of Object.keys(PRESETS) as PresetId[]) {
    const maps = PRESETS[id].keys;
    maps.forEach((m, p) => ACTIONS.forEach((a) => m[a].forEach((c) => { assert.equal(findConflict(maps, p, a, c), null); assert.ok(!FORBIDDEN.test(c)); })));
  }
});
test('SR-071 ultima direzione premuta vince', () => {
  const m = PRESETS.classico.keys[0];
  assert.ok(readKeys(m, new Set(['ArrowLeft', 'ArrowRight'])).right); assert.ok(readKeys(m, new Set(['ArrowRight', 'ArrowLeft'])).left);
});
test('SR-072 rimappatura con conflitto: scambio', () => {
  const maps: KeyMap[] = [defaults().solo]; bind(maps, 0, 'note', 0, 'KeyZ');
  assert.equal(maps[0]!.note[0], 'KeyZ'); assert.equal(maps[0]!.jump[0], 'KeyX');
});
test('SR-073 impostazioni corrotte o di altra versione: predefiniti', () => {
  assert.deepEqual(parseSettings('{rotto'), defaults()); assert.deepEqual(parseSettings('{"version":9}'), defaults());
  assert.deepEqual(parseSettings(JSON.stringify(defaults())), defaults());
});
test('SR-022 game/ non importa né rendering, né audio, né DOM', () => {
  for (const f of readdirSync('src/game')) {
    const src = readFileSync(`src/game/${f}`, 'utf8');
    assert.ok(!/from '\.\.\//.test(src), f); assert.ok(!/\b(document|window|Math\.random|performance)\b/.test(src), f);
  }
});
console.log(`\n${done} superati, ${failed} falliti`);
if (failed) process.exit(1);
