/** Testi di About. `head` è un titoletto, le altre righe sono paragrafi. */
export interface AboutPage { title: string; body: readonly ({ head: string } | string)[] }

export const ABOUT: readonly AboutPage[] = [
  { title: 'La storia', body: [
    'Una volta il mondo suonava. Ogni cosa aveva la sua nota, e ogni nota il suo colore.',
    'Poi è arrivata la Cacofonia: tutti i rumori insieme, nessuno che ascoltasse l’altro. I colori si sono spenti e gli strumenti sono rimasti lì, giganteschi e vuoti.',
    'A suonare ancora è uno solo, con un’ancia e poco più. Attraversa tamburi, tasti, corde e ottoni, e si costruisce addosso uno strumento che non esiste.',
    'I rumori non li distrugge: li intona. Qualcuno ritrova la propria voce e comincia a seguirlo.',
    'Dentro il flauto impara che non si può suonare con tutti insieme. Nell’organo scopre che c’è qualcosa di peggio del rumore: il silenzio. Sott’acqua le note si spengono e nessuno lo sente, sui pendoli impara che il tempo può dondolare. E quando gli portano via l’orchestra, deve ritrovarla un musicista alla volta.',
    'Perché un accordo, da soli, non si può fare.',
  ] },
  { title: 'Com’è fatto', body: [
    { head: 'Com’è nato' }, 'Parlandone con Claude, a voce e in chat: ogni idea discussa insieme, poi costruita e provata.',
    { head: 'Architettura' }, 'Un solo file HTML in TypeScript, senza librerie. Funziona anche senza rete.',
    { head: 'Tempo' }, 'Simulazione deterministica a 60 passi al secondo. A 112,5 battiti al minuto ogni nota dura un numero intero di passi.',
    { head: 'Suono e disegno' }, 'Nessun file audio né immagine: musica, rumori e grafica nascono dal codice.',
    { head: 'Verifica' }, 'Requisiti e rischi tracciati. A ogni versione un giocatore automatico deve finire tutti gli schemi, da ogni punto di partenza.',
  ] },
];

export function renderAbout(root: HTMLElement, title: HTMLElement, page: number): void {
  const p = ABOUT[page]!;
  title.textContent = p.title;
  root.replaceChildren(...p.body.map((b) => { const e = document.createElement(typeof b === 'string' ? 'p' : 'h3'); e.textContent = typeof b === 'string' ? b : b.head; return e; }));
}
