import { Audio } from './audio/audio.ts';
import { Bot } from './game/bot.ts';
import { FP, HZ } from './game/const.ts';
import { LEVELS, palestra } from './game/level.ts';
import { dynamics, Sim } from './game/sim.ts';
import type { GameEvent } from './game/types.ts';
import { ACTION_NAMES, ACTIONS, parseSettings } from './input/bindings.ts';
import { InputManager } from './input/input.ts';
import { Renderer } from './render/renderer.ts';
import { ABOUT, renderAbout } from './ui/about.ts';
import { ControlsView, keyLabel, loadLayout } from './ui/controls.ts';
import { GymView } from './ui/gym.ts';
import { TouchPad } from './ui/touch.ts';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const KEY = 'controtempo.settings';
const load = (): string | null => { try { return localStorage.getItem(KEY); } catch { return null; } };
const settings = parseSettings(load());
const save = (): void => { try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* memoria non disponibile: valgono per la sessione */ } };

type Screen = 'titolo' | 'gioco' | 'pausa' | 'comandi' | 'about' | 'esito' | 'sposta';
const input = new InputManager(settings), audio = new Audio(), renderer = new Renderer($<HTMLCanvasElement>('c'));
audio.volume = settings.volume;
const touch = new TouchPad($('touch'), input, save);
const controls = new ControlsView($('controls-body'), input, touch, save, (v) => audio.setVolume(v));

const gym = new GymView($('gym'), $('gym-opts'), renderer);

let screen: Screen = 'titolo', back: Screen = 'titolo';
let players: 1 | 2 = 1, start = 0, level = 0;
let auto = false, inGym = false;
let sim = new Sim(LEVELS[0]!()), demo = new Bot(), endWait = 0;

function show(s: Screen): void {
  if (screen === 'comandi' && s !== 'comandi') controls.close();
  screen = s; document.body.dataset['screen'] = s;
  for (const id of ['titolo', 'pausa', 'comandi', 'about', 'esito', 'sposta']) $(`s-${id}`).hidden = id !== s;
  input.playing = s === 'gioco'; input.players = players; touch.editing = s === 'sposta'; input.clear();
  if (s !== 'gioco') audio.suspend();
  if (s === 'titolo' || s === 'pausa') for (const e of document.querySelectorAll<HTMLElement>('.summary')) summary(e);
  document.querySelector<HTMLElement>(`#s-${s} [data-focus]`)?.focus({ preventScroll: true });
  requestAnimationFrame(() => renderer.resize());
}
function summary(e: HTMLElement): void {
  e.replaceChildren();
  const maps = players === 2 ? settings.duo : [settings.solo];
  for (const m of maps) { const d = document.createElement('div'); d.textContent = ACTIONS.map((a) => `${ACTION_NAMES[a]} ${m[a].slice(0, 2).map(keyLabel).join('/')}`).join('   '); e.append(d); }
}
function newGame(n: 1 | 2): void {
  players = n; audio.unlock(); sim = inGym ? new Sim(palestra()) : new Sim(LEVELS[level]!(), n, start); endWait = 0; renderer.reset(sim); gym.attach(inGym ? sim : null); if (inGym) sim.visit(0); show('gioco');
}
let demoLevel = 0;
function title(): void { inGym = false; gym.attach(null); sim = new Sim(LEVELS[demoLevel]!()); demo = new Bot(); renderer.reset(sim); show('titolo'); }
/** la palestra si apre solo dal titolo: dalla sospensione interromperebbe la partita */
function openControls(): void { back = screen; $('b-gym').hidden = back !== 'titolo'; show('comandi'); controls.open(players === 2); }
let aboutPage = 0;
function about(page: number): void {
  aboutPage = page; renderAbout($('a-body'), $('a-title'), page);
  $('b-about-next').textContent = ABOUT[(page + 1) % ABOUT.length]!.title;
  show('about'); $('s-about').scrollTop = 0;
}
function backToOptions(): void { show('comandi'); controls.open(players === 2); }
function result(): void {
  const won = sim.status === 'vinto', c = sim.colour, secs = Math.floor(sim.tick / HZ);
  $('r-title').textContent = won ? `${sim.level.name}, completato` : 'Silenzio';
  $('r-dyn').textContent = won ? dynamics(c) : ''; $('r-dyn').hidden = !won;
  $('r-stats').textContent = `Colore ${Math.floor(c * 100)}%, spartito ${sim.frags} di ${sim.level.frags.length}, rumori intonati ${sim.kills}, tempo ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  $('r-score').textContent = sim.score.toLocaleString('it-IT'); const next = LEVELS[level + 1]; $('b-next').hidden = !(won && next); $('b-again').classList.toggle('main', !(won && next)); if (won && next) $('b-next').textContent = `Avanti: ${next().name}`;
  show('esito');
  if (won && next) $('b-next').focus({ preventScroll: true });
}
input.onMenu = () => {
  if (screen === 'gioco') show('pausa'); else if (screen === 'pausa') show('gioco');
  else if (screen === 'comandi') show(back); else if (screen === 'sposta') backToOptions(); else if (screen === 'about') show('titolo');
};

const sel = $<HTMLSelectElement>('start');
LEVELS.forEach((make, n) => {
  const l = make(), g = document.createElement('optgroup'); g.label = `${n + 1}. ${l.name}, ${l.theme.toLowerCase()}`;
  l.checkpoints.forEach((c, i) => g.append(new Option(i === 0 ? `${n + 1}. ${l.name}` : c.name, `${n}:${i}`))); sel.append(g);
});
sel.onchange = () => { [level, start] = sel.value.split(':').map(Number) as [number, number]; };
/** passa allo schema seguente dall'inizio */
function next(): void { level = Math.min(LEVELS.length - 1, level + 1); start = 0; sel.value = `${level}:0`; newGame(players); }
const on = (id: string, fn: () => void): void => { $(id).addEventListener('click', fn); };
on('b-1', () => newGame(1)); on('b-gym', () => { inGym = true; newGame(1); }); on('b-2', () => newGame(2)); on('b-controls', openControls); on('b-controls2', openControls);
on('b-resume', () => { audio.unlock(); show('gioco'); }); on('b-quit', title); on('b-restart', () => newGame(players));
on('b-again', () => newGame(players)); on('b-next', next); on('b-title', title); on('b-back', () => show(back)); on('b-menu', () => input.onMenu()); on('b-done', () => input.onMenu());
on('b-about', () => about(0)); on('b-about-next', () => about((aboutPage + 1) % ABOUT.length)); on('b-about-back', () => show('titolo'));
controls.onEditTouch = () => show('sposta');

const pauseAway = (): void => { input.clear(); if (screen === 'gioco') show('pausa'); };
addEventListener('blur', pauseAway); document.addEventListener('visibilitychange', () => { if (document.hidden) pauseAway(); });
addEventListener('resize', () => renderer.resize()); new ResizeObserver(() => renderer.resize()).observe($('c'));
addEventListener('pointerdown', (e) => { document.body.classList.toggle('touching', e.pointerType === 'touch' || document.body.classList.contains('touching')); audio.unlock(); }, true);
if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touching');

const deliver = (ev: readonly GameEvent[], sound: boolean): void => { for (const e of ev) { renderer.onEvent(e); if (sound) audio.onEvent(e); } };
let last = performance.now(), acc = 0;
function frame(now: number): void {
  requestAnimationFrame(frame);
  acc = Math.min(acc + ((now - last) / 1000) * (inGym ? gym.speed : 1), 0.1); last = now;
  // tolleranza: a 60 Hz esatti si fa un tick per fotogramma, senza battimenti
  let n = 0;
  while (acc > 1 / HZ - 0.002 && n < 6) { tick(); acc -= 1 / HZ; n++; }
  if (acc < 0) acc = 0;
  if (n > 0) renderer.draw(sim, screen !== 'titolo');
}
function tick(): void {
  input.pollMenu();
  if (screen === 'titolo') {
    sim.step([demo.step(sim)]); deliver(sim.events, false);
    if (sim.status !== 'gioco' && ++endWait > 180) { endWait = 0; demoLevel = (demoLevel + 1) % LEVELS.length; sim = new Sim(LEVELS[demoLevel]!()); demo = new Bot(); renderer.reset(sim); }
    return;
  }
  if (screen !== 'gioco') return;
  sim.step(auto ? [demo.step(sim)] : input.read()); input.consumed(); deliver(sim.events, true); audio.follow(sim); if (inGym) gym.follow(sim);
  if (sim.status !== 'gioco' && ++endWait > 100) { endWait = 0; result(); }
}
/** gancio per le prove automatiche dell'interfaccia */
(globalThis as unknown as { controtempo: unknown }).controtempo = { get sim() { return sim; }, renderer, get screen() { return screen; }, demo(n: number) { demoLevel = n; title(); }, bot() { auto = true; demo = new Bot(); }, FP };

void loadLayout().then(() => { for (const e of document.querySelectorAll<HTMLElement>('.summary')) summary(e); });
title(); renderer.resize(); requestAnimationFrame(frame);
