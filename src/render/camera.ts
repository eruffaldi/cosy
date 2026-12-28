import type { Vec } from '../game/types.ts';

/** Punto più vicino sul binario (l'asse del pentagramma). */
export function nearestOnRail(rail: readonly Vec[], p: Vec): Vec {
  let best = rail[0] ?? p, bd = Infinity;
  for (let i = 0; i + 1 < rail.length; i++) {
    const a = rail[i]!, b = rail[i + 1]!, dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    const q = { x: a.x + dx * t, y: a.y + dy * t }, d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
    if (d < bd) { bd = d; best = q; }
  }
  return best;
}

/** Camera su binario di direzione arbitraria, con anticipo nel verso di marcia. */
export class Camera {
  x = 0; y = 0; private look = 0; private ready = false;
  reset(): void { this.ready = false; }
  update(rail: readonly Vec[], p: Vec, vx: number, vw: number, vh: number, worldW: number, worldH: number, room: { l: number; r: number } | null = null): void {
    this.look += (Math.max(-1, Math.min(1, vx / 4)) * vw * 0.12 - this.look) * 0.03;
    const r = nearestOnRail(rail, p);
    let tx = r.x + (p.x - r.x) * 0.5 + this.look, ty = r.y + (p.y - r.y) * 0.45;
    const mx = vw * 0.28, my = vh * 0.26;
    tx = Math.max(p.x - mx, Math.min(p.x + mx, tx)); ty = Math.max(p.y - my, Math.min(p.y + my, ty));
    tx = Math.max(vw / 2, Math.min(worldW - vw / 2, tx)); ty = Math.min(worldH - vh / 2, ty);
    // in una stanza chiusa la camera resta sulla stanza
    if (room) tx = room.r - room.l <= vw ? (room.l + room.r) / 2 : Math.max(room.l + vw / 2, Math.min(room.r - vw / 2, tx));
    if (!this.ready) { this.x = tx; this.y = ty; this.ready = true; return; }
    this.x += (tx - this.x) * 0.12; this.y += (ty - this.y) * 0.12;
  }
}
