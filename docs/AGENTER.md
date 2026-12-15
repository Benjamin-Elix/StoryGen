# Flere agenter på StoryGen

Tre områder med hver sin overlevering: [LYD.md](LYD.md), [FIGURER.md](FIGURER.md) og [VIDEO.md](VIDEO.md).
Start en agent med: «Les CLAUDE.md, docs/AGENTER.md og docs/LYD.md. Du har ansvar for lyd. Oppgaven er …»

## Hvem eier hva

| Fil | Lyd | Figurer | Video |
|---|---|---|---|
| `server/pipeline/`: `kokoro` `tts` `cues` `score` `music` `audio` `sfx3d` `sounds`, `assets/orchestra/`, `public/voices/`, `public/shared/voices.js`, `public/shared/sound.js`, `public/js/sound-ui.js` | eier | | |
| `public/shared/poly/`: `actor` `armor` `gear` `fight`, `server/pipeline/lipsync.js` | | eier | |
| `public/shared/poly/`: `r3d` `textures` `worlds` `life3d` `island` `lighthouse` `ride` `things` `director`, `public/shared/renderer.js` og `captions.js`, `server/pipeline/`: `render` `render-worker` `thumbnail` `ffmpeg` | | | eier |

**Delte filer** (her kolliderer agentene):

| Fil | Hvem endrer hva |
|---|---|
| `poly/data.js` | Figurer: `SPECIES`, `HATS`, `OUTFITS`, `COSTUMES`, `GEAR`, `BUILDS`, `FIGHT_MOVES`. Video: `PLACES`, `THINGS`, `EFFECTS3D`, `THING_ACT`, `SHOTS3D`. `cleanStage3d` og `resolveStages3d`: bare én om gangen. |
| `poly/stage.js` | Figurer: `_actor`, `_fighter`, `_gear`, `_mouth*`, `_stress`, `_emotes`, `_fightBlade`, `_fightFx`. Video: `_thing`, `_drawThing`, `_camera`, `_shot`, `_blade`, `drawScene`, `_dots`, `_present`, `_measure`, `_labels`. Lyd: `polyPlans` og `polySfx`. |
| `server/pipeline/script.js` | Reglene til manus-AI-en. Alle kan trenge den. Én om gangen, små endringer. |
| `build.js`, `timeline.js`, `server/index.js`, `public/js/views/project.js`, `public/js/poly-ui.js`, `package.json` | Én om gangen. |
| `CLAUDE.md`, `README.md` | Bare den som slår sammen. Hver agent skriver det nye i sin egen `docs/`-fil. |

Trenger en agent å endre en fil den ikke eier, sier den fra i sluttsvaret i stedet for å gjøre det.

## Avtalene mellom områdene

Holder disse, kan områdene bygges hver for seg:

- **Stemmen bestemmer tiden.** Lengden på hver replikk styrer scenelengden. Endres stemme, tempo eller pauser, flyttes alt i bildet. Endres bare musikken, flyttes ingenting.
- **Ordene** i tidslinjen: `{ text, start, end, who, mood }`. Figurene bruker `who`, `mood` og tidene til munn, blikk og gester. Videoen bruker dem til klipp og ting som dukker opp på ordet.
- **Munnen:** `assets.scenes[id].mouth` er én bokstav (A–H, X) per bilde ved 24 fps, fra `lipsync.js`.
- **Regien** fra `planScene3d`: `plan.actors`, `plan.hits` (`{ t, fx, amp }`) og `plan.fight.ev` (`{ t, type, amp }` med `swing`, `clash`, `hit`, `finish`, `slam`). Musikken og lydeffektene leser disse. Nye typer hendelser må også inn i `cues.js` og `sfx3d.js`.
- **`stage3d`** (feltene står i CLAUDE.md) er det manuset, redigeringen og motoren har til felles. Nye felt må gjennom `cleanStage3d`, ellers forsvinner de.

## Slik jobber flere samtidig

Hver agent trenger sin egen arbeidskopi, ellers skriver de over hverandre. Fra StoryGen-mappa:

```
git worktree add ../StoryGen-lyd -b lyd
git worktree add ../StoryGen-figurer -b figurer
git worktree add ../StoryGen-video -b video
```

I hver kopi: kjør `npm install`, og sett disse så agentene ikke deler port eller testdata. Stemmemodellen (ca. 350 MB) kan deles.

| | Lyd | Figurer | Video |
|---|---|---|---|
| `PORT` | 3081 | 3082 | 3083 |
| `STORYGEN_GPU_PORT` (falsk GPU) | 7881 | 7882 | 7883 |
| `STORYGEN_DATA` | `tmp/sgdata` i egen kopi | samme | samme |
| `STORYGEN_VOICES` | `voices` i hovedmappa | samme | samme |

Regelen i CLAUDE.md om at ingen gjør commit eller push uten at brukeren ber om det, gjelder også her. Brukeren må altså si at agentene får lagre på sin egen gren.

**Slå sammen én gren om gangen.** Etter hver: kjør sjekkene under, og lag prøven på nytt. Rekkefølgen figurer → video → lyd er enklest, for lyden leser regien fra de to andre.

## Hva som går fortere, og hva som ikke gjør det

- **Fortere:** å bygge. Lyd er nesten helt uavhengig av de to andre. Figurer og video deler `data.js` og `stage.js`, så der er gevinsten mindre.
- **Ikke fortere:** å rendre. Målt på 2 CPU-kjerner uten skjermkort: 20 min for 3 min 20 s video (5 bilder i sekundet). Tre agenter som rendrer samtidig på samme maskin, deler de samme kjernene. Test derfor med stillbilder og lydmiks, og render én samlet video til slutt.
- **Ikke fortere:** små rettelser. Da koster det mer å sette tre agenter inn i saken enn å gjøre det i én chat.

## Prøver og sjekker

Sett alltid `STORYGEN_DATA` til en egen mappe først (PowerShell: `$env:STORYGEN_DATA = "tmp\sgdata"`).

| Kommando | Hva den gjør |
|---|---|
| `node scripts/dev/sample.mjs musashi` (eller `harrowmere`, og `mix` bakerst for lydmiks) | Lager et prøveprosjekt med stemme og munn, uten manus-AI. Skriver ut mappa. |
| `node scripts/dev/poly-frames.mjs <mappe> ut.jpg 5` | Ark med stillbilder |
| `node scripts/dev/poly-check.mjs` | Hull i modeller. Skal si «Ingen hull i noen av modellene.» |
| `node scripts/dev/weapon-check.mjs <mappe>` | Våpen gjennom kroppen. Skal si 0 etter retting. |
| `node scripts/dev/flicker-check.mjs` | Blinking per sted |
| `node scripts/dev/music-check.mjs` (`<mappe>` eller `--lyd`) | Stemningsvalg, styrke, harmoni, ugyldige prøver |
| `python scripts/dev/voice-check.py <mappe> <verktøymappe>` | Naturlighet og tydelighet per stemme |

Prøv alltid minst to ulike historier (`musashi` og `harrowmere`). Det som bygges, skal virke like godt for alle videoer.
