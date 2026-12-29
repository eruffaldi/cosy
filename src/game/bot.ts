import { ENERGY_MAX, FP, TILE } from './const.ts';
import { stringY, tileAt, type Way } from './level.ts';
import { hornRect, hornState, flowing, humOpen, keyUp, lidOpen, swingAt, type Sim } from './sim.ts';
import { MONSTERS, NO_INPUT, NOTES, REPLIES, type Input, type Monster, type NoteKind } from './types.ts';

const T = TILE;
const I = (o: Partial<Input> = {}): Input => ({ ...NO_INPUT, ...o });
const rep = (n: number, o: Partial<Input> = {}): Input[] => Array.from({ length: n }, () => I(o));

/** tick di pressione per ottenere ogni durata */
const HOLD: Readonly<Record<NoteKind, number>> = { semicroma: 4, semiminima: 24, minima: 52, semibreve: 100 };

/** Bot che gioca con i soli comandi del giocatore: prova che ogni schema si può finire (SR-011) e anima il titolo. */
export class Bot {
  private queue: Input[] = [];
  private way = 0;
  private jumpFor = 0;
  private gone = false;
  private launched = false;
  private bossWait = 0;
  private sealWait = 0;

  step(s: Sim): Input {
    const p = s.players[0]!, l = s.level;
    if (!s.active(p)) { this.gone = true; this.queue = []; this.jumpFor = 0; return I(); }
    if (this.gone) { this.gone = false; this.launched = false; this.way = Math.max(0, l.route.findIndex((w) => w.cp >= s.checkpoint)); }
    if (this.queue.length) return this.queue.shift()!;
    if (p.holding) return I({ note: p.hold < 6 });
    const x = p.x / FP, y = p.y / FP, ground = p.ground !== 'aria';
    const fight = this.fight(s, x, y, ground);
    if (fight) return fight;
    let w = l.route[this.way];
    // una tromba può sollevarlo prima ancora che atterri
    const next = l.route[this.way + 1];
    if (next?.how === 'soffio' && !ground && w && Math.abs(x - w.x) < 30 && (w.how === 'plana' || (w.how === 'salta' && y < next.y - 8 && p.vy < 0))) w = l.route[++this.way];
    // caduto da un foro già aperto: la tappa sul bordo non serve più
    const down = l.route.slice(this.way + 1, this.way + 4).some((q) => q.how === 'foro' || q.how === 'zattera');
    if (w?.how === 'cammina' && y > w.y + 60 && down) w = l.route[++this.way];
    if (!w) return I();
    if (w.how === 'dondola' && p.ground === 'pendolo' && Math.abs(l.swings[p.swingId]!.x - w.x) < 8) { this.way++; this.launched = false; return I(); }
    if (w.how === 'nuota' && Math.abs(x - w.x) < 14 && Math.abs(y - w.y) < 34) { this.way++; return I(); }
    if (ground && Math.abs(x - w.x) < 11 && Math.abs(y - w.y) < 40 && w.how !== 'attendi' && w.how !== 'zattera' && w.how !== 'dondola' && w.how !== 'nuota') { this.way++; this.launched = false; return I(); }
    return this.travel(s, w, x, y, ground);
  }

  /** gira il personaggio se serve, poi suona per `hold` tick */
  private play(s: Sim, dir: number, hold: number, after: Input[] = []): Input {
    const p = s.players[0]!, seq = [...rep(hold, { note: true }), ...rep(2), ...after];
    if (p.face !== dir) { this.queue = [...rep(1), ...seq]; return I({ left: dir < 0, right: dir > 0 }); }
    this.queue = seq; return I();
  }

  private fight(s: Sim, x: number, y: number, ground: boolean): Input | null {
    const p = s.players[0]!, live = s.monsters.filter((m) => m.hp > 0 && m.born === 0 && m.falling === 0);
    const dx = (m: Monster): number => m.x / FP - x, my = (m: Monster): number => m.y / FP - MONSTERS[m.kind].h / 2;
    const hand = y - 22;
    // cascata che scorre in mezzo, adesso o quando la nota ci arriva
    const veil = (mx: number): boolean => s.level.waters.some((q) => q.kind === 'cascata' && (q.l - x) * (q.l - mx) < 0 && [0, 15, 30, 60].some((k) => flowing(q, s.beat + k)));
    const boss = live.find((m) => m.kind === 'cacofonia' && !m.escort), room = s.arenas.some((a) => a.phase === 'attiva');
    const near = live.filter((m) => m.kind !== 'cacofonia' && Math.abs(dx(m)) < 200 && !veil(m.x / FP) && Math.abs(my(m) - hand) < MONSTERS[m.kind].h / 2 + 7).sort((a, b) => Math.abs(dx(a)) - Math.abs(dx(b)));
    const how = s.level.route[this.way]?.how;
    // sotto la picchiata: scappa dalla parte opposta
    const dive = live.find((m) => m.kind === 'fischio' && Math.abs(dx(m)) < 240 && (s.beat + m.phase) % 192 > 130 && (s.beat + m.phase) % 192 < 160);
    if (dive && ground && room) { const a = s.level.arenas.find((_, i) => s.arenas[i]!.phase === 'attiva')?.area; const d = a && x > a.r - 60 ? -1 : a && x < a.l + 60 ? 1 : -Math.sign(dx(dive)) || 1; return I({ left: d < 0, right: d > 0 }); }
    for (const m of near) {
      const d = dx(m), a = Math.abs(d), dir = Math.sign(d) || 1;
      if (m.kind === 'crepitio' && a < 150 && p.energy > 30) return this.play(s, dir, 3);
      if (m.kind === 'fischio' && a < 180 && p.energy > 30) return this.play(s, dir, 3);
      if (m.kind === 'ronzio' && ground && how !== 'ritmo' && a < 160) {
        if (m.perch >= 0) return this.play(s, dir, 3);
        if (a < 60) return I({ left: dir > 0, right: dir < 0 });
        if (humOpen(s.beat + 14, m.phase) && humOpen(s.beat + 22, m.phase) && p.energy > 80) return this.play(s, dir, 3);
        return I();
      }
      if (m.kind === 'larsen' && ground && room && a <= 60) return I({ left: dir > 0, right: dir < 0 });
      if (m.kind === 'larsen' && ground && (how === 'cammina' || room) && a < 170 && a > 50) { if (p.energy > 150) return this.play(s, dir, 3, [...rep(1), ...rep(23, { note: true })]); return I(); }
      if (m.kind === 'bianco' && a < 200) {
        if (a < 90) return I({ left: dir > 0, right: dir < 0 });
        if (p.energy === ENERGY_MAX) return this.play(s, dir, 100);
        return I();
      }
    }
    // corda con un rumore sopra: la si fa vibrare
    const perched = live.find((m) => m.perch >= 0 && dx(m) > 0 && dx(m) < 330);
    if (perched && p.ground === 'corda' && p.energy > 60) return this.play(s, 1, 3);
    // sigillo davanti: suona la durata che chiede e aspetta la risposta
    const si = s.level.seals.findIndex((q, i) => !s.seals[i]!.open && q.x - x > 0 && q.x - x < 190 && Math.abs(q.y - y) < 40);
    if (si >= 0 && ground && !room) {
      const ask = s.level.seals[si]!.ask;
      if (this.sealWait > 0) { this.sealWait--; return I(); }
      if (p.energy < ENERGY_MAX || !s.companions.some((c) => c.state === 'segue' && REPLIES[c.kind] === ask)) return I();
      this.sealWait = 80; return this.play(s, 1, HOLD[ask]);
    }
    if (boss && ground) {
      const low = s.shots.some((q) => q.from === 'mostro' && Math.abs(q.x / FP - x) < 80 && (q.x < p.x) === (q.vx > 0) && y - q.y / FP < 45);
      if (low) { this.queue = rep(7, { jump: true }); return I(); }
      const d = dx(boss), a = Math.abs(d), dir = Math.sign(d) || 1;
      const lost = s.companions.find((c) => c.state === 'scordato' && Math.abs(c.x - boss.x) > 130 * FP);
      if (lost && a > 110) return I({ left: lost.x < p.x - 8 * FP, right: lost.x > p.x + 8 * FP });
      if (a < 130) return I({ left: dir > 0, right: dir < 0, jump: s.tick % 40 < 20 });
      if (a > 260) return I({ left: dir < 0, right: dir > 0 });
      if (this.bossWait > 0) { this.bossWait--; return I(); }
      if (boss.stun > 0 || p.energy < ENERGY_MAX || veil(boss.x / FP)) return I();
      this.bossWait = 60;
      const ask = s.askOf(boss);
      if (ask) {
        if (ask[0] === ask[1]) return this.play(s, dir, HOLD[ask[0]!]);
        // la prima è quella a cui risponde un gregario, la seconda arriva insieme alla risposta
        const first = ask.find((k) => s.companions.some((c) => c.state === 'segue' && REPLIES[c.kind] === k)) ?? ask[0]!, second = ask.find((k) => k !== first)!;
        const wait = Math.max(1, Math.round(32 + a / 8 - HOLD[second] - (a - 55) / NOTES[second].speed));
        return this.play(s, dir, HOLD[first], [...rep(wait), ...rep(HOLD[second], { note: true })]);
      }
      return boss.need === 2 ? this.play(s, dir, 3, [...rep(24), ...rep(3, { note: true })])
        : this.play(s, dir, 50, [...rep(3, { note: true }), ...rep(20), ...rep(3, { note: true }), ...rep(8), ...rep(3, { note: true })]);
    }
    // stanza silenziosa: va incontro ai rumori, ma non sotto a quelli che picchiano
    const arena = s.arenas.findIndex((q) => q.phase === 'attiva');
    if (arena >= 0 && !boss && y > s.level.arenas[arena]!.area.t) {
      const m = live.filter((q) => q.arena === arena).sort((a, b) => Math.abs(dx(a)) - Math.abs(dx(b)))[0], area = s.level.arenas[arena]!.area;
      if (m && Math.abs(dx(m)) > 150) return I({ left: dx(m) < 0, right: dx(m) > 0 });
      if (x < area.l + 90) return I({ right: true });
      if (x > area.r - 90) return I({ left: true });
      return I();
    }
    return null;
  }

  private travel(s: Sim, w: Way, x: number, y: number, ground: boolean): Input {
    const p = s.players[0]!, l = s.level, i = I();
    const steer = (to: number): void => { if (x < to - 5) i.right = true; else if (x > to + 5) i.left = true; };
    const lid = (c: number, fy: number): number => l.keys.findIndex((k) => k.mode === 'foro' && c > k.x && c < k.x + k.w && Math.abs(k.y - fy) < 8);
    // in acqua: bracciate finché la meta è più in alto
    if (p.wet) { this.launched = false; steer(w.x); i.jump = y > w.y + 6 && p.vy > -FP && !p.prev.jump; return i; }
    const di = l.drums.findIndex((d) => x > d.x - 12 && x < d.x + d.w + 12 && y <= d.y);
    // meta in alto ma ancora lontana: prima ci si cammina sotto
    const climb = w.how === 'salta' && p.ground === 'terra' && !this.launched && w.y < y - 20 && Math.abs(w.x - x) > 150;
    // sopra una mensola con la meta sotto: si scende dal bordo destro
    if ((w.how === 'cammina' || w.how === 'salta') && p.ground === 'terra' && y < w.y - 40 && Math.abs(w.x - x) < 100 && [-12, 0, 12].some((o) => tileAt(l, Math.floor((x + o) / T), Math.floor((y + 2) / T)) === 2)) { i.right = true; return i; }
    switch (climb ? 'cammina' : w.how) {
      case 'attendi':
        // fine dell'arena, oppure salita sul tasto grande
        if (s.arenas.some((a) => a.phase === 'attiva')) return i;
        if (y - w.y > 40) return i; // l'ascensore sta salendo
        if (y - w.y < 4 || Math.abs(x - w.x) < 200) { if (Math.abs(x - w.x) < 40 || x > w.x) { this.way++; return i; } }
        steer(w.x); return i;
      case 'dondola': {
        const k = l.swings.findIndex((d) => Math.abs(d.x - w.x) < 8), d = l.swings[k]!, at = swingAt(d, s.beat + 30).x / FP;
        if (ground && !this.launched) {
          const own = p.ground === 'pendolo' ? swingAt(l.swings[p.swingId]!, s.beat + 6).x / FP - s.swings[p.swingId]!.x / FP : 0;
          const edge = p.ground === 'pendolo' || tileAt(l, Math.floor((x + 16) / T), Math.floor((y + 2) / T)) === 0;
          if (!edge) { i.right = true; return i; }
          if (s.swingLoad[k]! < 0) return i;
          if (Math.abs(at - x - own) < 100) { i.jump = !p.prev.jump; if (i.jump) { this.jumpFor = 24; this.launched = true; } }
          return i;
        }
        if (ground) { this.launched = false; return i; }
        steer(s.swings[k]!.x / FP);
        if (this.jumpFor > 0) { this.jumpFor--; i.jump = true; return i; }
        if (p.canDouble && p.vy > -FP && (y > w.y - 10 || Math.abs(s.swings[k]!.x / FP - x) > 90)) { i.jump = !p.prev.jump; if (i.jump) this.jumpFor = 20; return i; }
        i.jump = true; return i;
      }
      case 'zattera':
        if (y < w.y - 20) { steer(w.x); return i; }
        this.way++; return i;
      case 'foro':
        // fermo sul coperchio finché si apre
        steer(w.x); return i;
      case 'soffio': {
          const h = l.horns.filter((q) => q.dir === 'su').sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
          if (h && y > w.y + 2) { if (!ground && p.canDouble && Math.abs(p.vy) < FP && y - w.y < 100) i.jump = !p.prev.jump; steer(h.x); return i; }
          steer(w.x);
          if (!ground) i.jump = p.canDouble && p.vy > -FP && y > w.y - 4 ? !p.prev.jump : s.pieces.mantice;
          return i;
        }
      case 'ritmo': case 'salta': case 'plana': {
        if (p.ground === 'pendolo' && !this.launched && Math.abs(w.x - x) > 130) return i;
        if (ground && !this.launched) {
          const lk = lid(w.x, w.y);
          if (lk >= 0 && [16, 24, 32, 44, 54].some((d) => lidOpen(l.keys[lk]!, s.beat + d))) { if (Math.abs(w.x - x) > 170) steer(w.x); return i; }
          if (w.how === 'ritmo') {
            const q = l.keys.flatMap((k, g) => k.mode === 'tempo' ? Array.from({ length: k.n }, (_, n) => ({ c: k.x + (n + 0.5) * k.w, off: s.keyOff[g]![n]!, up: keyUp(l, s.beat + 20, n) && keyUp(l, s.beat + 28, n) })) : []).find((k) => Math.abs(k.c - w.x) < 8);
            if (q && (!q.up || q.off > 6 * FP)) { if (p.ground === 'terra' && w.x - x > 70) steer(w.x); return i; }
          }
          // corre fino al bordo, poi salta
          const gx = Math.floor((x + Math.sign(w.x - x) * 12) / T), row = Math.floor((y + 2) / T);
          const edge = p.ground === 'tasto' || p.ground === 'pendolo' || tileAt(l, gx, row) === 0 || w.y < y - 20 || p.ground === 'terra' && Math.abs(w.x - x) < 170;
          steer(w.x);
          if (edge) { i.jump = !p.prev.jump; if (i.jump) { this.jumpFor = 24; this.launched = true; } }
          return i;
        }
        if (ground) { this.launched = false; steer(w.x); return i; }
        // rimbalzo sul rumore: il prossimo
        if (p.vy < -8 * FP && s.monsters.some((m) => m.clang > 11 && Math.abs(m.x / FP - w.x) < 20 && Math.abs(m.x / FP - x) < 40)) { this.way++; this.jumpFor = 0; return i; }
        steer(w.x);
        if (this.jumpFor > 0) { this.jumpFor--; i.jump = true; return i; }
        if (p.canDouble && p.vy > -FP && (y > w.y - 6 || Math.abs(w.x - x) > 150)) { i.jump = !p.prev.jump; if (i.jump) this.jumpFor = 20; return i; }
        if (w.how === 'plana') i.jump = true;
        return i;
      }
      case 'cammina': break;
    }
    steer(w.x);
    if (ground) for (const h of l.horns) if (h.dir === 'giu') {
      const r = hornRect(h), a = w.x > x ? r.l / FP - x : x - r.r / FP, n = Math.ceil((r.r - r.l) / FP / 3.2 + 14);
      if (r.b / FP < y - 40 || r.t / FP > y) continue;
      if (a > 0 && a < 26 && Array.from({ length: n }, (_, k) => hornState(h, s.beat + k)).includes('soffia')) return I();
    }
    if (di >= 0) {
      const d = l.drums[di]!, tall = w.y < d.y - 5 * T;
      if (p.vy > 0 && d.y - y < (p.vy / FP) * 5) i.jump = !p.prev.jump;
      if (tall && y > w.y - 8 && x > d.x + d.w - 44) i.right = false;
      return i;
    }
    if (this.jumpFor > 0) { this.jumpFor--; i.jump = true; return i; }
    if (!ground) return i;
    const dir = i.right ? 1 : i.left ? -1 : 0, tx = Math.floor((x + dir * 40) / T), ty = Math.floor((y - 2) / T), gx = Math.floor((x + dir * 14) / T);
    const wall = tileAt(l, tx, ty) === 1;
    const onString = l.strings.some((q) => x + 14 > q.x1 && x - 4 < q.x2 && Math.abs(stringY(q, Math.min(q.x2, Math.max(q.x1, x)) * FP) / FP - y) < 24);
    const drumAhead = l.drums.some((d) => x + 60 > d.x && x < d.x);
    const gap = dir !== 0 && !onString && p.ground !== 'tasto' && !drumAhead && [0, 1, 2].every((k) => tileAt(l, gx, ty + 1 + k) === 0);
    const keyAhead = l.keys.some((k) => x + 20 > k.x && x < k.x + k.n * k.w);
    if (wall || (gap && !keyAhead)) this.jumpFor = 24;
    return i;
  }
}
