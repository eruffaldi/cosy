# Controtempo

Arcade platform a tema musica, un solo file HTML senza dipendenze a runtime. Il titolo è provvisorio.

**Si gioca qui: https://eruffaldi.github.io/cosy/**

Il branch `main` contiene solo i sorgenti, `gh-pages` solo il gioco compilato.

## Uso
Serve solo Docker.

    make test    # typecheck e test, dentro il container
    make build   # test, poi dist/controtempo.html
    make dev     # http://localhost:3000, ricarica la pagina dopo ogni modifica

## Comandi predefiniti
| Azione | Un giocatore | G1 in due | G2 in due | Gamepad |
|---|---|---|---|---|
| Muovi | frecce, A D | A D | frecce | croce, stick |
| Salto | Z ↑ K W | F W | . ↑ | A |
| Nota | X L | G | / (- su tastiera italiana) | X |
| Pausa | C J | H | , | B |
| Sospendi | Esc, P | | | Start |

## Palestra
Dal titolo, in fondo a Opzioni. Una postazione per ogni elemento: la barra in alto cambia postazione e la rimette a posto. Dalla sospensione: velocità, aiuti, sagome di contatto, pezzi e gregari.

## Architettura
| Cartella | Contenuto | Può importare |
|---|---|---|
| `src/game` | simulazione deterministica, schemi, bot | solo sé stessa |
| `src/input` | tabelle dei comandi, tastiera, gamepad, touch | tipi di `game` |
| `src/render` | canvas 2D, camera su binario | `game` in lettura |
| `src/audio` | sintesi WebAudio, segue i tick | `game` in lettura |
| `src/ui` | schermata comandi, pulsanti touch | `input` |

Per aggiungere uno schema: in `src/game/level.ts` una funzione che usa `Pen` (disegna avanzando, elementi relativi al punto corrente), aggiunta a `LEVELS`. `way` descrive il percorso del bot: i test falliscono se lo schema non si finisce, anche partendo da ciascun ritornello.
Il codice è in Base64 in un contenitore non eseguibile, decodificato dopo il primo disegno della pagina.

## Attribuzioni
Nessun contenuto di terzi: grafica, suoni e musica sono generati dal codice. Strumenti di sviluppo: TypeScript (Apache 2.0), esbuild (MIT).
