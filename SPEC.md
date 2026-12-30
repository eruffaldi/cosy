# Controtempo, specifica

I test citati per ID sono in `src/tests/app.test.ts`. "Manuale" = da verificare su dispositivo.

## Requisiti utente
- **UR-01** Il gioco shall funzionare come singolo file HTML, su telefono e computer.
- **UR-02** Il giocatore shall combattere suonando note di durata diversa, come lame.
- **UR-03** Il giocatore shall poter congelare il mondo con una pausa musicale.
- **UR-04** Ogni tipo di mostro shall richiedere un modo proprio di affrontarlo.
- **UR-05** Il mondo shall essere in grigio e colorarsi dove passano le note.
- **UR-06** Il giocatore shall costruire uno strumento raccogliendo pezzi che danno mosse.
- **UR-07** Destri e mancini shall poter giocare senza configurare nulla; due persone su una sola tastiera.
- **UR-13** Il giocatore shall poter provare ogni elemento isolato, senza penalità.
- **UR-14** Il giocatore shall poter leggere la storia del gioco e com'è fatto, dalla schermata iniziale.
- **UR-15** Il colore shall servire a proseguire anche fuori dalle stanze.
- **UR-09** I nemici shall essere rumori, che le note intonano.
- **UR-10** Zone di silenzio shall richiedere di essere riempite di colore per proseguire.
- **UR-11** Il giocatore shall raccogliere gregari che formano un'orchestra, necessaria contro i rumori più difficili.
- **UR-12** Gli schemi shall formare temi, con ogni elemento ripresentato in combinazione.
- **UR-17** Ogni schema dal secondo shall finire con un mostro suo, nella forma e nel modo di batterlo.
- **UR-16** Chi devia dalla strada shall trovare oggetti che danno punti in più, mai necessari.
- **UR-08** Lo scorrimento shall poter seguire una direzione arbitraria.

## Requisiti di sistema
| ID | Requisito | Da | Modulo | Verifica |
|---|---|---|---|---|
| SR-001 | Il pacchetto shall essere un HTML senza richieste di rete, codice Base64 in contenitore non eseguibile | UR-01 | scripts/bundle.ts | Ispezione |
| SR-010 | La camera shall seguire una spezzata qualsiasi definita dallo schema | UR-08 | render/camera.ts | Manuale |
| SR-011 | Ogni schema shall essere finibile con i soli comandi di gioco | UR-01 | game/level.ts | Test (bot) |
| SR-013 | Ogni schema shall essere finibile partendo da ciascun ritornello | UR-12 | game/level.ts | Test (bot) |
| SR-012 | In due, chi resta fuori schermo shall raggiungere il compagno | UR-07 | game/sim.ts | Test |
| SR-020 | A parità di comandi lo stato shall essere identico | UR-01 | game/sim.ts | Test |
| SR-021 | I valori musicali shall essere tick interi: 112,5 BPM, 60 Hz, semiminima 32 | UR-02 | game/const.ts | Test |
| SR-022 | `game/` shall non dipendere da rendering, audio o DOM | UR-01 | game/ | Test |
| SR-030 | La durata della pressione shall scegliere fra 4 valori di nota | UR-02 | game/types.ts | Test |
| SR-031 | Le note shall consumare una riserva di una battuta | UR-02 | game/sim.ts | Test |
| SR-032 | Al rilascio la nota shall viaggiare e colorare in modo permanente | UR-02, UR-05 | game/sim.ts | Test |
| SR-033 | La quota del giocatore shall decidere altezza e tinta della nota | UR-05 | game/sim.ts | Test |
| SR-034 | La tinta shall dipendere da durata (famiglia) e altezza (sfumatura): 20 tinte distinte | UR-05 | game/types.ts | Test |
| SR-035 | Suonare a tempo (±5 tick) shall dare solo vantaggi, mai essere necessario | UR-02 | game/sim.ts | Ispezione |
| SR-040 | La pausa shall essere un oggetto monouso che ferma rumori, sbuffi e tempo per 128 tick, non i giocatori | UR-03 | game/sim.ts | Test |
| SR-041 | La pausa shall non consumare la riserva di note | UR-03 | game/sim.ts | Test |
| SR-042 | La pausa premuta entro 8 tick da una nota breve shall attivarsi appena la nota è partita | UR-03 | game/sim.ts | Test |
| SR-050 | Il Ronzio shall essere vulnerabile solo quando si assottiglia | UR-04, UR-09 | game/sim.ts | Test |
| SR-051 | Il Larsen shall restituire la nota assorbita, e cedere a una seconda nota di durata diversa entro 48 tick o a una nota in pausa | UR-04, UR-09 | game/sim.ts | Test |
| SR-052 | Il Rumore bianco shall cedere solo alla semibreve | UR-04, UR-09 | game/sim.ts | Test |
| SR-054 | Il Fischio shall cedere solo a semicroma e semiminima | UR-04, UR-09 | game/sim.ts | Test |
| SR-053 | Una corda colpita da una nota shall far cadere i mostri che regge | UR-04 | game/sim.ts | Test |
| SR-060 | Il salto premuto al contatto con un tamburo shall dare un rimbalzo più alto | UR-06 | game/sim.ts | Test |
| SR-061 | Le corde shall essere percorribili, solide solo dall'alto | UR-08 | game/sim.ts | Test |
| SR-062 | Ogni sbuffo shall essere annunciato per 24 tick | UR-04 | game/sim.ts | Test |
| SR-063 | Il timpano shall dare il doppio salto | UR-06 | game/sim.ts | Test |
| SR-064 | Una caduta shall costare un quarto di vita e riportare al ritornello | UR-01 | game/sim.ts | Test |
| SR-065 | Finite le vite di tutti la partita shall terminare | UR-01 | game/sim.ts | Test |
| SR-066 | Il doppio salto shall raggiungere piena altezza anche con un tocco breve, con almeno 30 tick utili su mensole di 4 tile | UR-06 | game/sim.ts | Test |
| SR-067 | Altalena: il tasto premuto shall scendere e gli altri salire | UR-08, UR-12 | game/sim.ts | Test |
| SR-068 | Tasti a tempo: tasti vicini shall essere sempre alternati | UR-12 | game/sim.ts | Test |
| SR-069 | Il martelletto shall far rimbalzare sui rumori senza danno | UR-06 | game/sim.ts | Test |
| SR-06A | Il mantice shall limitare la caduta a 2 px/tick tenendo SALTO | UR-06 | game/sim.ts | Test |
| SR-070 | I preset shall non avere conflitti né usare Ctrl, Alt, Meta | UR-07 | input/bindings.ts | Test |
| SR-071 | Con entrambe le direzioni premute shall vincere l'ultima | UR-07 | input/bindings.ts | Test |
| SR-072 | Un conflitto in rimappatura shall proporre scambio o annullamento | UR-07 | input/bindings.ts, ui/controls.ts | Test |
| SR-073 | Impostazioni non valide shall tornare ai predefiniti | UR-07 | input/bindings.ts | Test |
| SR-074 | Alla perdita del fuoco i comandi shall azzerarsi e la partita sospendersi | UR-07 | index.ts | Manuale |
| SR-075 | I pulsanti touch shall essere specchiabili, ridimensionabili e spostabili | UR-07 | ui/touch.ts | Manuale |
| SR-090 | Una stanza shall chiudersi, non trattenere il colore delle note, riempirsi di una quota per rumore intonato e aprirsi piena | UR-10 | game/sim.ts | Test |
| SR-091 | Ogni gregario shall ripetere solo la propria durata, 32 tick dopo | UR-11 | game/sim.ts | Test |
| SR-092 | La Cacofonia shall cedere solo a N voci diverse entro 60 tick (un secondo) | UR-11 | game/sim.ts | Test |
| SR-095 | L'ingresso in una stanza shall valere come ritornello, anche senza toccarne il segno | UR-10 | game/sim.ts | Test |
| SR-094 | Gli scontri finali shall chiedere solo due voci, e solo semicrome o semiminime | UR-11 | game/level.ts | Test |
| SR-093 | Un gregario scordato shall tornare al tocco o da solo entro 600 tick | UR-11 | game/sim.ts | Test |
| SR-100 | La palestra shall avere una postazione raggiungibile direttamente per ogni rumore e meccanica | UR-13 | game/level.ts, ui/gym.ts | Test |
| SR-101 | In palestra danni e cadute shall non togliere vita, i rumori shall ricomparire, le stanze ripetersi | UR-13 | game/sim.ts | Test |
| SR-102 | Gli aiuti della palestra shall restare spenti negli schemi | UR-13 | game/sim.ts | Test |
| SR-103 | La palestra shall mostrare valore della nota, scarto dal tempo ed effetto, e offrire velocità 50, 75 e 100% | UR-13 | ui/gym.ts | Manuale |
| SR-110 | Un foro shall reggere da chiuso e lasciar cadere da aperto, mezza battuta ciascuno; le mensole nella salita di Canne reggono 88 tick su 128 | UR-12 | game/sim.ts | Test |
| SR-111 | La stanza che scende shall calare di un gradino per rumore intonato, fino all'uscita | UR-10 | game/sim.ts | Test |
| SR-112 | Al massimo tre gregari; il leggio shall scambiare l'ultimo della fila con chi aspetta, una volta per passaggio | UR-11 | game/sim.ts | Test |
| SR-113 | Un sigillo shall aprirsi solo con due voci della durata richiesta entro 60 tick | UR-11 | game/sim.ts | Test |
| SR-114 | Le richieste della Cacofonia shall contare voci diverse con le durate mostrate | UR-11 | game/sim.ts | Test |
| SR-115 | Il silenzio shall salire, rallentare sul colore fino al 30%, fermarsi in pausa, togliere un quarto al contatto | UR-15 | game/sim.ts | Test |
| SR-116 | Un accordo sulla Cacofonia che scorta la salita shall far arretrare il silenzio e togliere un accordo allo scontro finale | UR-11 | game/sim.ts | Test |
| SR-117 | In Tacet l'orchestra shall sparire e tornare un musicista alla volta, ognuno seguito dal suo sigillo | UR-11, UR-12 | game/level.ts | Test |
| SR-120 | About shall avere due pagine, storia e com'è fatto, raggiungibili dal titolo; la palestra dal fondo delle opzioni, se aperte dal titolo | UR-14 | ui/about.ts | Manuale |
| SR-130 | Ogni schema shall avere cinque frammenti di spartito: 500 punti l'uno, 3000 in più se completi; il bot li raccoglie tutti | UR-16 | game/level.ts, game/sim.ts | Test |
| SR-131 | Una pozza shall tirare giù le note del giocatore che le passano sopra | UR-12 | game/sim.ts | Test |
| SR-132 | In una pozza SALTO shall dare una bracciata, e un salto pieno a pelo d'acqua | UR-12 | game/sim.ts | Test |
| SR-133 | Una cascata che scorre shall accorciare di un valore, una volta sola, ogni nota di giocatori e gregari, e spegnere la semicroma; le intermittenti scorrono 150 tick su 256 | UR-12 | game/sim.ts | Test |
| SR-134 | Un pendolo shall portare chi ci sta sopra e fermarsi in pausa | UR-12 | game/sim.ts | Test |
| SR-135 | In Swing il bonus shall cadere in levare (tick 21 di 32) e i tasti pari stare su 76 tick su 128 | UR-12 | game/sim.ts | Test |
| SR-136 | Con la testa sott'acqua la riserva shall calare di 1 a tick e i gregari non rispondere; a riserva finita si perde un quarto | UR-12 | game/sim.ts | Test |
| SR-137 | Un pendolo fragile shall cedere dopo 160 tick di carico e tornare dopo 110 | UR-12 | game/sim.ts | Test |
| SR-140 | Ouverture shall finire con la Cacofonia, gli altri sette schemi con un mostro della forma del proprio strumento | UR-17 | game/bosses.ts, game/sim.ts | Test |
| SR-141 | Il bot shall battere ogni mostro partendo dalla stanza, in momenti diversi | UR-17 | game/bosses.ts, game/sim.ts | Test |
| SR-142 | Ogni attacco shall annunciarsi almeno 30 tick prima, nello stesso punto, 60 per martelli, pezzi e colonne, dentro la parte di stanza visibile sul telefono (asta, onda e coda: movimento visibile o tonfo) | UR-17 | game/bosses.ts, game/sim.ts | Test |
| SR-143 | In ogni tick shall esistere un posto senza pericolo a terra o su una mensola | UR-17 | game/bosses.ts, game/sim.ts | Test |
| SR-144 | L'accordo shall contare solo a mostro aperto; durata sbagliata o mostro chiuso non tolgono punti. Metronomo e Affanno sentono la prima voce da 40 tick prima | UR-17 | game/bosses.ts, game/sim.ts | Test |
| SR-145 | In due l'accordo shall riuscire senza gregari; da soli la richiesta shall contenere una nota di un gregario presente e non zittito | UR-17 | game/bosses.ts, game/sim.ts | Test |
| SR-146 | Negli scontri con forma shall esserci al massimo un rumore piccolo, 360 tick dopo l'ultimo, solo crepitio o fischio, nessuno col Riflesso | UR-17 | game/bosses.ts, game/sim.ts | Test |
| SR-147 | Il Bombardone, prendendo fiato (160 tick), shall tirare i giocatori di 1 px a tick e curvare le note verso di sé | UR-17 | game/bosses.ts, game/sim.ts | Test |
| SR-148 | L'Affanno shall aprire il foro annunciato dalla polvere (64 tick): chi ci resta sopra cade | UR-17 | game/bosses.ts, game/sim.ts | Test |
| SR-149 | Il Ripieno shall accettare la nota del giocatore solo dall'altezza della canna accesa | UR-17 | game/bosses.ts, game/sim.ts | Test |
| SR-150 | Il Riflesso shall imitare allo specchio con 8 tick di ritardo, ridare una nota nera dopo 32 tick e avere una copia falsa dal terzo accordo | UR-17 | game/bosses.ts, game/sim.ts | Test |
| SR-151 | Il Metronomo shall accelerare la corsa (96, 80, 64, 48, 40 tick) con apertura fissa di 96; in levare l'accordo vale 2; la massa regge il giocatore | UR-17 | game/bosses.ts, game/sim.ts | Test |
| SR-152 | Tacet shall essere attraversato dalle note sul grigio e colpibile con metà del suolo sotto di lui colorata; dopo l'accordo tamburino o flauto tace per 600 tick o fino al seguente | UR-17 | game/bosses.ts, game/sim.ts | Test |
| SR-080 | L'audio shall seguire l'orologio di simulazione, mai guidarlo | UR-02 | audio/audio.ts | Ispezione |

Scostamento dalla skill dei comandi: fino a 4 tasti per azione invece di 2, perché nel preset iniziale sono attivi insieme gli schemi per le due mani.

## Rischi
| ID | Rischio | Mitigazione |
|---|---|---|
| RISK-01 | Latenza audio (Bluetooth) che rende ingiusto il gioco | Il ritmo dà solo bonus; nessun requisito a tempo (SR-034) |
| RISK-02 | Schema non finibile dopo una modifica | Bot che gioca a ogni build (SR-011) |
| RISK-03 | Terreno illeggibile sugli sfondi | Sfondi chiari e sfocati, terreno scuro con bordo, pericoli sagomati |
| RISK-04 | Tinte indistinguibili per daltonici | Durata letta dalla forma; nessuna regola dipende dalla tinta |
| RISK-05 | `localStorage` assente | try/catch, impostazioni valide per la sessione |
| RISK-08 | Gregari persi, accordo impossibile, partita bloccata | Tornano sempre da soli (SR-093) |
| RISK-09 | Gregari che combattono al posto del giocatore | Suonano solo in risposta a una sua nota |
| RISK-10 | Formazione sbagliata davanti a un sigillo o a una richiesta | Leggio prima del sigillo e dentro le stanze finali; il gregario appena preso è sempre presente |
| RISK-11 | Silenzio che raggiunge subito chi riparte | Dopo una caduta torna almeno 9 tile sotto il ritornello |
| RISK-06 | Energia insufficiente davanti al Rumore bianco | La riserva si ricarica sempre in circa 1,6 s |
| RISK-07 | Tastiere che perdono combinazioni in due | Tasti in zone separate, prova dal vivo in Comandi, gamepad |

## Decisioni
| Stato | Decisione | Motivo |
|---|---|---|
| presa | La nota è lama, poi al rilascio parte | Un gesto, due usi |
| presa | Il colore resta | Diventa l'obiettivo dello schema |
| presa | Lo strumento è inventato | Accoglie pezzi di famiglie diverse |
| presa | La pausa ferma anche il tempo musicale | Alla ripresa mostri e musica restano allineati |
| presa | Pausa rara invece che sempre disponibile | Rendeva il gioco troppo facile |
| presa | La pausa raccolta dura una battuta, non un tempo | In mezzo secondo non si riesce a sfruttarla; da confermare giocando |
| presa | Gregari: massimo tre, risposta a canone, nessun tasto in più | Leggibile e giocabile su telefono |
| presa | Schemi 4–6 rompono la scaletta impara, combina, stanza, pezzo, boss | Dopo due schemi era prevedibile |
| presa | In Tacet l'orchestra suona al completo | È il finale: vale la pena sentirli tutti e quattro |
| presa | Niente minime né semibrevi negli scontri finali | Con i rumori che arrivano non c'è il tempo di tenerle; restano per sigilli e Rumore bianco |
| presa | Un mostro finale per titolo, proposte approvate il 2026-12-30 | La stessa Cacofonia ovunque era monotona |
| presa | Quando vinci il mostro esplode in note, non si trasforma nello strumento | Scelta di Emanuele |
| presa | Il Metronomo: si salta l'onda del tonfo, non l'asta, che scende dall'alto | Un'asta che ruota dall'alto non si può scavalcare |
| presa | L'acqua accorcia le note, non le allunga | Allungandole aiutava e basta |
| presa | Riflessi e Swing stanno prima di Tacet | Tacet è il finale della storia |
| proposta | Testo di About scritto da Claude | Da rivedere |
| aperta | Musica composta dall'autore al posto di quella generata | |
| aperta | Titolo | |
