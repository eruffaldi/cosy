import { BAR, OFFBEAT, QUARTER, SIXTEENTH } from '../game/const.ts';
import type { Sim } from '../game/sim.ts';
import type { CompanionKind, EventType, GameEvent, MonsterKind, NoteKind } from '../game/types.ts';

const PENTA = [0, 2, 4, 7, 9];
const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);
/** le fasce di altezza del mondo diventano do maggiore pentatonico */
export const pitchHz = (p: number): number => hz(48 + PENTA[p % 5]! + 12 * Math.min(4, Math.floor(p / 5) - 0));
const WAVE: Readonly<Record<NoteKind, number>> = { semicroma: 0, semiminima: 1, minima: 2, semibreve: 3 };
/** Un accompagnamento per tema: giro di accordi (basso + triade) e melodia su due battute. */
interface Song { chords: readonly (readonly [number, number, number, number])[]; tune: readonly number[] }
const SONGS: Readonly<Record<string, Song>> = {
  Ouverture: {
    chords: [[45, 60, 64, 69], [41, 57, 60, 65], [48, 60, 64, 67], [43, 59, 62, 67]],
    tune: [76, 0, 74, 72, 0, 69, 0, 72, 74, 0, 72, 69, 0, 67, 69, 0, 72, 0, 74, 76, 0, 79, 0, 76, 74, 0, 72, 74, 0, 0, 0, 0],
  },
  Ottantotto: {
    chords: [[48, 60, 64, 67], [45, 60, 64, 69], [50, 62, 65, 69], [43, 59, 62, 65]],
    tune: [79, 76, 72, 0, 76, 0, 79, 0, 81, 0, 79, 76, 0, 74, 0, 0, 77, 74, 69, 0, 74, 0, 77, 0, 79, 0, 77, 74, 0, 71, 0, 0],
  },
  Respiro: {
    chords: [[50, 62, 65, 69], [43, 59, 62, 67], [48, 60, 64, 67], [45, 57, 60, 64]],
    tune: [74, 0, 77, 0, 81, 0, 79, 77, 0, 0, 74, 0, 71, 0, 0, 0, 72, 0, 76, 0, 79, 0, 76, 0, 72, 0, 0, 69, 0, 0, 0, 0],
  },
  Canne: {
    chords: [[38, 62, 65, 69], [43, 58, 62, 67], [45, 57, 61, 64], [38, 57, 62, 65]],
    tune: [69, 0, 67, 69, 0, 0, 0, 0, 67, 65, 64, 62, 61, 0, 62, 0, 69, 0, 70, 0, 67, 0, 69, 0, 65, 0, 67, 0, 64, 0, 62, 0],
  },
  Riflessi: {
    chords: [[43, 59, 62, 66], [40, 59, 62, 67], [48, 59, 64, 67], [38, 57, 60, 66]],
    tune: [74, 0, 0, 78, 0, 0, 79, 0, 0, 0, 74, 0, 0, 71, 0, 0, 76, 0, 0, 79, 0, 0, 83, 0, 0, 0, 78, 0, 0, 74, 0, 0],
  },
  Swing: {
    chords: [[41, 57, 60, 63], [46, 56, 62, 65], [43, 58, 62, 65], [48, 58, 64, 67]],
    tune: [72, 0, 75, 0, 77, 0, 72, 0, 0, 0, 77, 0, 80, 0, 77, 0, 74, 0, 77, 0, 0, 0, 74, 0, 72, 0, 70, 0, 67, 0, 0, 0],
  },
  Tacet: {
    chords: [[45, 57, 60, 64], [41, 57, 60, 65], [43, 59, 62, 67], [40, 56, 59, 64]],
    tune: [76, 0, 0, 0, 74, 72, 0, 0, 72, 0, 0, 69, 0, 0, 0, 0, 74, 0, 0, 0, 71, 67, 0, 0, 71, 0, 0, 68, 0, 0, 0, 0],
  },
  Fanfara: {
    chords: [[41, 57, 60, 65], [48, 60, 64, 67], [50, 62, 65, 69], [46, 58, 62, 65]],
    tune: [72, 0, 0, 72, 77, 0, 0, 0, 76, 0, 77, 0, 79, 0, 0, 0, 81, 0, 0, 79, 77, 0, 0, 0, 74, 0, 77, 0, 74, 0, 72, 0],
  },
};
/** Fruscio continuo di ogni rumore: frequenza e larghezza del filtro, volume. */
const HISS: Readonly<Record<MonsterKind, readonly [number, number, number]>> = {
  crepitio: [2400, 1, 0.05], ronzio: [120, 8, 0.5], fischio: [3400, 30, 0.35], larsen: [1100, 25, 0.3], bianco: [1800, 0.3, 0.09], cacofonia: [600, 0.4, 0.16],
};
const TIMBRE: Readonly<Record<CompanionKind, OscillatorType>> = { tamburino: 'triangle', violino: 'sawtooth', trombone: 'square', flauto: 'sine' };

interface Voice { osc: OscillatorNode[]; gain: GainNode; filter: BiquadFilterNode }

/** Tutto sintetizzato. La musica segue l'orologio della simulazione, mai il contrario (SR-080). */
export class Audio {
  private ctx: AudioContext | null = null;
  private master!: GainNode; private music!: GainNode; private noise!: AudioBuffer;
  private voices = new Map<number, Voice>();
  private bed: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  private offset = 0; private synced = false; private lastStep = -1;
  volume = 0.8;

  /** da chiamare in un gesto dell'utente */
  unlock(): void {
    if (!this.ctx) {
      try { this.ctx = new AudioContext({ latencyHint: 'interactive' }); } catch { return; }
      const c = this.ctx, comp = c.createDynamicsCompressor();
      this.master = c.createGain(); this.music = c.createGain(); this.music.gain.value = 0.55;
      this.music.connect(this.master); this.master.connect(comp); comp.connect(c.destination);
      this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain();
      src.buffer = this.noise; src.loop = true; filter.type = 'bandpass'; gain.gain.value = 0;
      src.connect(filter); filter.connect(gain); gain.connect(this.master); src.start(); this.bed = { gain, filter };
      this.setVolume(this.volume);
    }
    if (this.ctx.state !== 'running') void this.ctx.resume();
  }
  setVolume(v: number): void { this.volume = v; if (this.ctx) this.master.gain.setTargetAtTime(v * 0.8, this.ctx.currentTime, 0.02); }
  suspend(): void { for (const id of [...this.voices.keys()]) this.stopVoice(id, 0.02); this.synced = false; if (this.bed && this.ctx) this.bed.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05); }

  private tone(f: number, at: number, dur: number, vol: number, type: OscillatorType, out: AudioNode, to = f): void {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, at); if (to !== f) o.frequency.exponentialRampToValueAtTime(to, at + dur);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + 0.006); g.gain.exponentialRampToValueAtTime(0.0008, at + dur);
    o.connect(g); g.connect(out); o.start(at); o.stop(at + dur + 0.02);
  }
  /** avvisi e colpi dei mostri finali: prima si sentono, poi fanno male */
  private cue(cue: string, n: number, t: number): void {
    const o = this.master, chord = (notes: number[], dur: number, vol: number, type: OscillatorType): void => notes.forEach((k) => this.tone(hz(k), t, dur, vol, type, o));
    switch (cue) {
      case 'martello': this.tone(150, t, 0.25, 0.4, 'triangle', o, 60); chord([45 + n, 46 + n, 51 + n], 0.5, 0.09, 'triangle'); this.hiss(t, 0.06, 0.25, 2500, 'highpass', o); break;
      case 'mira': for (let i = 0; i < 4; i++) this.tone(hz(76 + i), t + i * 0.27, 0.09, 0.16, 'square', o); break;
      case 'aspetta': chord([76, 79], 0.3, 0.12, 'triangle'); break;
      case 'apre': chord([67, 71, 74], 0.5, 0.09, 'triangle'); break;
      case 'inspira': this.hiss(t, 1.4, 0.16, 900, 'bandpass', o); this.tone(110, t, 1.4, 0.08, 'sawtooth', o, 220); break;
      case 'trema': for (let i = 0; i < 5; i++) this.tone(58, t + i * 0.14, 0.1, 0.22, 'square', o); break;
      case 'soffia': this.hiss(t, 1.4, 0.4, 500, 'bandpass', o); chord([34, 35], 1.4, 0.16, 'sawtooth'); break;
      case 'pezzo': this.tone(98, t, 0.3, 0.3, 'square', o, 50); break;
      case 'esce': this.tone(180, t, 0.4, 0.2, 'sine', o, 520); this.hiss(t, 0.4, 0.2, 1200, 'bandpass', o); break;
      case 'fischia': this.tone(1760, t, 0.95, 0.1, 'sine', o, 1660); this.tone(1870, t, 0.95, 0.08, 'sine', o); break;
      case 'rientra': this.tone(520, t, 0.5, 0.16, 'sine', o, 160); break;
      case 'colonna': case 'colonne': chord([48 + n * 2, 55 + n * 2, 49 + n * 2], 0.45, cue === 'colonna' ? 0.12 : 0.04, 'square'); break;
      case 'batte': this.tone(900, t, 0.06, 0.25, 'square', o); this.tone(80, t, 0.3, 0.4, 'sine', o, 40); break;
      case 'gesto': this.hiss(t, 0.35, 0.12, 5000, 'highpass', o); this.tone(65, t, 0.5, 0.2, 'sine', o); break;
      default: break;
    }
  }
  private hiss(at: number, dur: number, vol: number, freq: number, type: BiquadFilterType, out: AudioNode): void {
    const c = this.ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.loop = true; f.type = type; f.frequency.value = freq;
    g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.0008, at + dur);
    s.connect(f); f.connect(g); g.connect(out); s.start(at, Math.random() * 0.5); s.stop(at + dur + 0.02);
  }

  /** Voce tenuta: suona quanto la lama è fuori. */
  private startVoice(id: number, pitch: number): void {
    const c = this.ctx!, t = c.currentTime, f = pitchHz(pitch), gain = c.createGain(), filter = c.createBiquadFilter();
    this.stopVoice(id, 0.01);
    filter.type = 'lowpass'; filter.frequency.value = f * 3; filter.Q.value = 1;
    gain.gain.setValueAtTime(0, t); gain.gain.linearRampToValueAtTime(0.2, t + 0.012);
    const osc = ([['triangle', 1], ['sawtooth', 1.003], ['sine', 2]] as const).map(([type, k]) => {
      const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f * k; g.gain.value = type === 'triangle' ? 1 : 0.3; o.connect(g); g.connect(filter); o.start(t); return o;
    });
    filter.connect(gain); gain.connect(this.master); this.voices.set(id, { osc, gain, filter });
  }
  private stopVoice(id: number, tail: number): void {
    const v = this.voices.get(id); if (!v || !this.ctx) return;
    const t = this.ctx.currentTime; v.gain.gain.cancelScheduledValues(t); v.gain.gain.setTargetAtTime(0, t, tail / 3);
    for (const o of v.osc) o.stop(t + tail * 2 + 0.05); this.voices.delete(id);
  }

  /** Effetti: Record esaustivo, un evento nuovo senza suono non compila. */
  private readonly play: { [K in EventType]: (e: Extract<GameEvent, { t: K }>, t: number) => void } = {
    jump: (e, t) => this.tone(e.double ? 330 : 220, t, 0.12, 0.12, 'triangle', this.master, e.double ? 660 : 400),
    land: (_, t) => this.hiss(t, 0.05, 0.08, 300, 'lowpass', this.master),
    drum: (e, t) => {
      const big = e.kind === 'cassa'; this.tone(big ? 130 : 210, t, big ? 0.45 : 0.18, e.strong ? 0.75 : 0.45, 'sine', this.master, big ? 48 : 130);
      if (!big) this.hiss(t, 0.16, 0.28, 2200, 'highpass', this.master); if (e.strong) this.hiss(t, 0.05, 0.3, 900, 'bandpass', this.master);
    },
    string: (e, t) => { this.tone(pitchHz(e.pitch) / 2, t, 0.9, 0.25, 'sawtooth', this.master); this.tone(pitchHz(e.pitch), t, 0.5, 0.12, 'triangle', this.master); },
    noteStart: (e, t) => { this.startVoice(e.player, e.pitch); if (e.onBeat) this.tone(pitchHz(e.pitch) * 4, t, 0.1, 0.05, 'sine', this.master); },
    noteGrow: (e, t) => { const v = this.voices.get(e.player); if (v) { v.filter.frequency.setTargetAtTime(900 + WAVE[e.kind] * 1500, t, 0.05); v.gain.gain.setTargetAtTime(0.2 + WAVE[e.kind] * 0.035, t, 0.04); } },
    noteStop: (e, _t) => this.stopVoice(e.player, e.cancelled ? 0.02 : 0.12 + WAVE[e.kind] * 0.12),
    stomp: (_, t) => { this.tone(520, t, 0.12, 0.2, 'triangle', this.master, 780); this.hiss(t, 0.04, 0.15, 1200, 'bandpass', this.master); },
    key: (e, t) => this.pluck(60 + PENTA[e.key % 5]! + 12 * Math.floor(e.key / 5) + (e.group % 2) * 12, t, 0.26),
    reply: (e, t) => { const f = pitchHz(e.pitch); if (e.kind === 'tamburino') this.hiss(t, 0.12, 0.25, 2000, 'highpass', this.master); this.tone(f, t, e.kind === 'trombone' ? 0.8 : 0.35, 0.15, TIMBRE[e.kind], this.master); },
    companion: (e, t) => (e.how === 'scordato' ? [70, 69, 66] : e.how === 'nuovo' ? [67, 72, 76, 79, 84] : [72, 79]).forEach((n, i) => this.tone(hz(n), t + i * 0.09, 0.35, 0.14, TIMBRE[e.kind], this.master)),
    boss: (e, t) => this.cue(e.cue, e.n ?? 0, t),
    hush: (_, t) => { this.tone(330, t, 0.5, 0.14, 'triangle', this.master, 90); this.hiss(t, 0.25, 0.12, 700, 'lowpass', this.master); },
    splash: (_, t) => { this.hiss(t, 0.3, 0.22, 900, 'lowpass', this.master); this.tone(300, t, 0.16, 0.1, 'sine', this.master, 700); },
    shrink: (e, t) => { this.hiss(t, 0.25, 0.14, 1800, 'bandpass', this.master); this.tone(hz(72 + WAVE[e.kind] * 4), t, 0.2, 0.12, 'sine', this.master, hz(64 + WAVE[e.kind] * 4)); },
    douse: (_, t) => this.hiss(t, 0.3, 0.2, 1100, 'lowpass', this.master),
    snap: (_, t) => { this.tone(196, t, 0.35, 0.25, 'sawtooth', this.master, 70); this.hiss(t, 0.08, 0.3, 1600, 'bandpass', this.master); },
    frag: (e, t) => { for (let i = 0; i < (e.n === e.of ? 6 : 3); i++) this.tone(hz(72 + PENTA[(e.n - 1 + i) % 5]! + 12 * Math.floor((e.n - 1 + i) / 5)), t + i * 0.08, 0.4, 0.14, 'triangle', this.master); },
    restPick: (_, t) => [79, 72].forEach((n, i) => this.tone(hz(n), t + i * 0.09, 0.3, 0.12, 'sine', this.master)),
    noRest: (_, t) => this.tone(110, t, 0.09, 0.12, 'square', this.master),
    spawn: (_, t) => this.hiss(t, 0.35, 0.08, 1500, 'bandpass', this.master),
    voice: (e, t) => this.tone(hz(72 + e.n * 4), t, 0.25, 0.16, 'triangle', this.master),
    chord: (_, t) => [48, 60, 64, 67, 72, 76].forEach((n) => this.tone(hz(n), t, 1.4, 0.13, 'sawtooth', this.master)),
    seal: (_, t) => [60, 67, 72, 79].forEach((n, i) => this.tone(hz(n), t + i * 0.05, 0.8, 0.15, 'triangle', this.master)),
    swap: (_, t) => [72, 67, 76].forEach((n, i) => this.tone(hz(n), t + i * 0.07, 0.2, 0.13, 'triangle', this.master)),
    theft: (_, t) => { [72, 66, 61, 54, 47, 41].forEach((n, i) => this.tone(hz(n), t + i * 0.1, 0.5, 0.18, 'sawtooth', this.master)); this.hiss(t, 1.4, 0.4, 700, 'bandpass', this.master); },
    silence: (_, t) => { this.tone(55, t, 2.2, 0.35, 'sine', this.master, 41); this.tone(58, t, 2.2, 0.22, 'sine', this.master, 43); },
    arenaStart: (e, t) => { this.hiss(t, 0.9, 0.2, 500, 'lowpass', this.master); if (e.boss) [45, 46, 51].forEach((n) => this.tone(hz(n), t, 1.5, 0.12, 'sawtooth', this.master)); },
    arenaEnd: (_, t) => [60, 64, 67, 72, 76, 79].forEach((n, i) => this.tone(hz(n), t + i * 0.07, 0.9, 0.13, 'triangle', this.master)),
    restStart: (_, t) => { this.music.gain.cancelScheduledValues(t); this.music.gain.setTargetAtTime(0, t, 0.02); },
    restStop: (_, t) => { this.music.gain.cancelScheduledValues(t); this.music.gain.setTargetAtTime(0.55, t, 0.02); },
    clang: (_, t) => { this.tone(1230, t, 0.18, 0.08, 'square', this.master); this.tone(1740, t, 0.12, 0.05, 'square', this.master); },
    echo: (e, t) => { for (let k = 0; k < 3; k++) this.tone(pitchHz(e.pitch), t + k * 0.09, 0.14, 0.16 / (k + 1), 'square', this.master); },
    kill: (e, t) => { [0, 2, 4].forEach((k, i) => this.tone(pitchHz(e.pitch + k), t + i * 0.055, 0.35, 0.16, 'triangle', this.master)); this.hiss(t, 0.2, 0.12, 1500, 'bandpass', this.master); },
    hurt: (_, t) => { this.tone(180, t, 0.3, 0.25, 'sawtooth', this.master, 60); this.tone(191, t, 0.3, 0.2, 'sawtooth', this.master, 63); },
    puff: (_, t) => this.hiss(t, 0.55, 0.16, 700, 'bandpass', this.master),
    heal: (_, t) => [76, 81].forEach((n, i) => this.tone(hz(n), t + i * 0.08, 0.3, 0.13, 'triangle', this.master)),
    checkpoint: (_, t) => [67, 72].forEach((n, i) => this.tone(hz(n), t + i * 0.1, 0.25, 0.1, 'sine', this.master)),
    piece: (_, t) => [60, 64, 67, 72, 76, 84].forEach((n, i) => this.tone(hz(n), t + i * 0.1, 0.8, 0.16, 'triangle', this.master)),
    clear: (_, t) => [[60, 64, 67], [65, 69, 72], [67, 71, 74], [72, 76, 79, 84]].forEach((ch, i) => ch.forEach((n) => this.tone(hz(n), t + i * 0.27, i === 3 ? 1.8 : 0.4, 0.11, 'triangle', this.master))),
    gameOver: (_, t) => [57, 53, 50, 45].forEach((n, i) => this.tone(hz(n), t + i * 0.27, 0.6, 0.16, 'triangle', this.master)),
  };

  /** corda di pianoforte: martelletto e armoniche */
  private pluck(midi: number, t: number, vol: number): void {
    this.hiss(t, 0.02, vol * 0.4, 2500, 'bandpass', this.master);
    [1, 2, 3].forEach((k) => this.tone(hz(midi) * k, t, 0.9 / k, vol / (k * k), 'triangle', this.master));
  }

  /** Il rumore più vicino si sente davvero, e tace quando è intonato o in pausa. */
  private ambience(sim: Sim): void {
    const p = sim.players.find((q) => sim.active(q)), t = this.ctx!.currentTime;
    if (!this.bed) return;
    let best: MonsterKind | null = null, d = 420;
    if (p && !sim.frozen) for (const m of sim.monsters) { const k = (Math.abs(m.x - p.x) + Math.abs(m.y - p.y)) / 256; if (m.hp > 0 && k < d) { d = k; best = m.kind; } }
    const h = best ? HISS[best] : null;
    if (h) { this.bed.filter.frequency.setTargetAtTime(h[0], t, 0.08); this.bed.filter.Q.setTargetAtTime(h[1], t, 0.08); }
    this.bed.gain.gain.setTargetAtTime(h ? h[2] * (1 - d / 420) * (best === 'crepitio' && sim.tick % 24 < 14 ? 0.1 : 1) : 0, t, best === 'crepitio' ? 0.01 : 0.08);
  }

  onEvent(e: GameEvent): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    (this.play[e.t] as (e: GameEvent, t: number) => void)(e, this.ctx.currentTime);
  }

  /** Dopo ogni tick: accompagna. Le voci entrano col colore e con i pezzi dello strumento. */
  follow(sim: Sim): void {
    const c = this.ctx;
    if (!c || c.state !== 'running') return;
    const ideal = c.currentTime - sim.tick / 60;
    // l'orologio audio insegue quello di gioco: smorza il tremolio dei fotogrammi
    if (!this.synced || Math.abs(ideal - this.offset) > 0.08) { this.offset = ideal; this.synced = true; } else this.offset += (ideal - this.offset) * 0.02;
    if (sim.tick % 6 === 0) this.ambience(sim);
    if (sim.frozen || sim.beat % SIXTEENTH !== 0 || sim.beat === this.lastStep) return;
    this.lastStep = sim.beat;
    // in swing l'ottavo in levare arriva a due terzi del tempo, i sedicesimi dispari tacciono
    const step = sim.beat / SIXTEENTH, s16 = step % 16, swung = !!sim.level.shuffle, late = swung && s16 % 4 === 2 ? (OFFBEAT - QUARTER / 2) / 60 : 0;
    if (swung && s16 % 2 === 1) return;
    const at = Math.max(c.currentTime, this.offset + sim.tick / 60 + 0.03) + late;
    const song = SONGS[sim.level.name] ?? SONGS['Ouverture']!, has = (k: CompanionKind): boolean => sim.companions.some((q) => q.kind === k && q.state === 'segue');
    const chord = song.chords[Math.floor(sim.beat / BAR) % 4]!, col = sim.colour, o = this.music;
    if (s16 % 8 === 0) this.tone(95, at, 0.22, 0.5, 'sine', o, 42);
    if (s16 % 4 === 0) this.tone(1500, at, 0.03, 0.05, 'square', o);
    if (swung) {
      // contrabbasso che cammina e piatto lungo-corto
      if (s16 % 4 === 0) this.tone(hz(chord[(s16 / 4) as 0 | 1 | 2 | 3] - (s16 ? 12 : 0)), at, 0.42, 0.34, 'triangle', o);
      if (s16 % 4 === 0 || s16 % 8 === 6) this.hiss(at, 0.12, 0.07, 8000, 'highpass', o);
    } else if (s16 % 4 === 0 || s16 === 14) this.tone(hz(chord[0]), at, 0.3, 0.3, 'triangle', o);
    if (col > 0.08 && s16 % 2 === 0) this.hiss(at, s16 % 4 === 2 ? 0.08 : 0.03, 0.09, 7000, 'highpass', o);
    if (col > 0.2 && s16 % 2 === 1) this.tone(hz(chord[1 + (step % 3)]!), at, 0.16, 0.1, 'triangle', o);
    if (col > 0.35 && s16 === 0) for (const n of chord.slice(1)) this.tone(hz(n), at, 1.9, 0.055, 'sawtooth', o);
    // ogni gregario intonato porta la sua parte
    if (has('tamburino')) { if (s16 % 8 === 4) this.hiss(at, 0.13, 0.22, 1800, 'highpass', o); if (s16 === 10 || s16 === 15) this.hiss(at, 0.05, 0.1, 2400, 'highpass', o); }
    if (has('violino') && s16 % 8 === 0) this.tone(hz(chord[1 + ((step / 8) % 3)]! + 12), at, 1, 0.07, 'sawtooth', o);
    if (has('flauto') && [2, 5, 7, 13].includes(s16)) this.tone(hz(chord[1 + (s16 % 3)]! + 24), at, 0.22, 0.07, 'sine', o);
    if (has('trombone') && [0, 3, 6, 10, 11].includes(s16)) this.tone(hz(chord[0] + 12), at, 0.28, 0.13, 'square', o);
    if (sim.hasPiece) { const n = song.tune[step % 32]!; if (n) this.tone(hz(n), at, 0.28, 0.1, sim.level.name === 'Ottantotto' ? 'triangle' : 'square', o); }
  }
}
