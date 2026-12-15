# StoryGen Studio – veiledning for Claude

StoryGen gjør en idé om til en ferdig YouTube-video (manus → stemme → bilder → animasjon → MP4). Brukeren bygger dette sammen med Claude over mange chatter. Denne fila er overleveringen mellom dem. README.md beskriver funksjonene for brukeren.

## Arbeidsregler (fra brukeren)

- **Svar på norsk.** StoryGen-grensesnittet er på norsk, men **videoene (manus, stemme, tekst i bildet) er alltid på engelsk**.
- **Bilder lages bare på brukerens eget skjermkort** (RTX 4080, 16 GB, `imageProvider: local`). Ikke foreslå nett-AI for bilder.
- **Ikke rør brukerens prosjekter** i `data/projects/`. Test på en kopi (se «Testing» under).
- **Stopp bare prosesser du har startet selv**, og bare med task-ID eller PID. Brukeren har andre python-prosesser i gang (bl.a. Claude-utvidelser) som ikke skal røres. Sjekk at ingen jobb kjører før du stopper StoryGen.
- **Ingen git-commit eller push** uten at brukeren ber om det. Repoet har ingen commits ennå. Alt er uregistrerte filer.
- Ikke kopier figurer, merkevare eller stil fra en bestemt YouTube-kanal, et spill eller en film. Lag egne varianter.
- Lydmodell-testen (`gpu\.venv\Scripts\python.exe gpu\server.py --soundtest`) ble stoppet av tillatelsessystemet da Claude prøvde å kjøre den. La brukeren kjøre den selv. Ikke gå rundt det.

## Kjøre

- `start.bat` (eller `node server/index.js --open`) gir http://localhost:3000. Etter kodeendringer i `public/` må brukeren trykke **Ctrl+F5**. Etter endringer i `server/` må serveren startes på nytt.
- GPU-serveren (`gpu/server.py`, port 7861, DreamShaper XL Lightning + Depth Anything + MOSS-SoundEffect) startes av StoryGen selv når den trengs (`autoStartGpu`). Installeres med `install-gpu.bat` (venv i `gpu/.venv`).
- Miljøvariabler: `PORT`, `STORYGEN_DATA` (datamappe, standard `data/`), `STORYGEN_GPU_PORT`, `STORYGEN_RENDER_THREADS`, `FFMPEG_PATH`.
- Krav: Node ≥ 20 (brukeren har Node 24), ESM, Express, vanilla JS uten byggesteg. ffmpeg med NVENC.

## Oppbygning

- `server/index.js`: API og ruter. Jobber kjøres via `jobRoute` → `server/pipeline/build.js`:
  - `runScript`, `runAssets`, `runRender`, `runAuto`.
- `server/pipeline/`:
  - `script.js`: manus med Claude (zod-skjema `StageSchema`, regler i `STAGE_RULES`) og en offline-reserve.
  - `images.js`: start av GPU-serveren, bilder lokalt / procedural, og `hires` (skarpere bilder).
  - `timeline.js` (`buildTimeline`).
  - `render.js` + `render-worker.js`: tegning i worker-tråder med @napi-rs/canvas, så ffmpeg/NVENC.
  - `tts.js`, `lipsync.js`, `audio.js`, `music.js`, `sounds.js`, `thumbnail.js`.
- `public/shared/renderer.js` (`VideoRenderer`): **samme tegnekode** brukes i nettleserens forhåndsvisning og i server-renderingen. Endringer her påvirker begge.
- `public/js/`: SPA-en.
  - `views/` inneholder create, project, library, settings og guide.
  - `toon-ui.js` er scene-velgeren for tegnefilm: figurer, humør, handling og 🪑 Ting.
  - Ellers `sound-ui.js` og `player.js`.
- `gpu/server.py`: HTTP-API-et `/generate` (med `hires`), `/depth`, `/sound` og `/health`, og testflaggene `--selftest`, `--hirestest` og `--soundtest`.

### Tegnefilm-motoren (`public/shared/toon/`)

24 fps. Hver scene har en `stage`: `{cast, mood, action, set}`. Gyldige verdier står i `data.js`:
- `MOODS`, `ACTIONS` (talk, fight, walk, run, cower …), `SETS`;
- `LOOK_OPTIONS` for hvordan figurene ser ut.

| Fil | Innhold |
|---|---|
| `anim.js` | `planScene` lager en plan per scene: plassering, gester, humør, emotes, slåsskamp (`planDuel`), hopp/løp/snubling (`planReactions`, som utløses av ord), ting i scenen (`planSet`) og kamerautsnitt (`shotAt`/`shotLayout`). `actorPose(t)` regner ut posituren per bilde. |
| `draw.js` | `drawToon` / Painter: tegner figuren fra en positur (hode, munn for leppesynk, kropp, armer, bein, rekvisitter). Valget `only: ['L','R']` tegner bare armene. |
| `stage.js` | `ToonStage`: tegner ett bilde i denne rekkefølgen: bakgrunn med dybde → liv → fx bak → ting (bak) → figurer → ting (foran) → armer over bordplata → lys fra bålet → forgrunn → fx foran. Fugler som letter (`_startlesOf`) utløses av store smell. |
| `fx.js` | Risting og slag-zoom (`planShake`/`planPunch`), «POW!»-ord, blokk, stjerner og piler. |
| `life.js` | Bakgrunnsliv: `LIFE_TYPES` (regn, snø, røyk, biler, fugler, stjerner …) og `drawStartle`. |
| `fore.js` | Uskarpt gress og stein i forgrunnen. |
| `sets.js` | Bål, bord (med slag i bordet), trone, stein, kasser (å gjemme seg bak) og talerstol. Konstantene `TABLE_H`, `PODIUM_H` og `isSeat`. |

Koordinater:
- Figurmål er i enheter av figurhøyden. y er negativ oppover i figuren.
- `pose.y` er positiv oppover. Painteren gjør `translate(0, -p.y)`.
- Gester er kanoniske: arm g på +x, arm k på −x, og de speiles etter `dir`.
- Overgangen mellom gester (`BLEND`) er 0,26 s.

## Testing (slik det er gjort hittil)

Verktøyene ligger i `scripts/dev/`. Legg utdata i scratchpad-mappa til økta, ikke i repoet.

1. **Rask bildetest uten server:** `node scripts/dev/toon-frames.mjs <prosjektmappe> <utmappe> [scene ...]`. Se på JPG-arkene med Read.
   - Den leser bare prosjektet og skriver aldri dit.
   - Uten valg lager den slåsskamper og reaksjoner. `SETS=1` gir ting i scenen, `KEEP=1` beholder prosjektets egne scener.
   - Valgene `PORTRAIT=1` og `AT=…` står forklart øverst i fila.
   - Den skriver også ms per bilde. Det har ligget på 25–40 ms i 1080p.
2. **Full test mot en isolert server** (ikke brukerens data):
   - Kopier et tegnefilm-prosjekt fra `data/projects/` til `<scratchpad>/sgdata/projects/`.
   - Start `node scripts/dev/mock-gpu.mjs 7871` (falsk GPU: dybde og lyd, ikke bilder).
   - Start serveren med `PORT=3077 STORYGEN_DATA=<scratchpad>/sgdata STORYGEN_GPU_PORT=7871 node server/index.js`.
   - Kjør så jobber via API-et (`POST /api/projects/:id/assets` og `/render`, `PUT /api/projects/:id`).
3. **Nettleser-test:** `node scripts/dev/browser.mjs <scenario.mjs>` starter en skjult Edge og samler konsollfeil og skjermbilder. Mønsteret står i `scripts/dev/scenario-example.mjs`.
4. **Røyktest:** `node scripts/smoke-test.js --animation cartoon --images procedural --format landscape` lager en hel video fra idé, uten GPU. Bruk `STORYGEN_DATA=<scratchpad>/sgdata`, så den ikke havner i brukerens bibliotek.
5. Sjekk alltid `node --check` på endrede JS-filer og `python -m py_compile gpu/server.py`.
6. Stopp alle testservere du startet når du er ferdig, og sjekk at portene er ledige.

En testkopi av et Djengis Khan-prosjekt (8 scener, figurene `host` og `genghis`, id `20261214-214429-52aeee`) lå i forrige økts scratchpad under `sgdata/projects/`. Den er trolig borte. Lag i så fall en ny kopi som beskrevet over.

## Status (15.12.2026)

Dette ble ferdig og testet i forrige chat:
- Følelser og reaksjoner som utløses av ord.
- Ekte slåsskamper: treff, blokk, dukking, piler og stjerner.
- Livligere kamera.
- Lys fra bakgrunnen på figurene, og uskarp forgrunn.
- Ting i scenen: bål, bord, trone, stein, kasser og talerstol, med sitting, gå-inn-og-sett-deg og gjemming. Manus-AI-en velger ting selv.
- Fugler som letter ved smell.
- Skarpere GPU-bilder (`sharpImages`, hires 1,5×, ca. +2,5 s per bilde).
- Rettelse: to figurer overlappet i halvnære bilder i stående format.

Åpne punkter og ideer:
- Brukeren har ikke kjørt `--soundtest` for MOSS-lydmodellen ennå.
- Gamle prosjekter får nye animasjoner først etter «🔄 Oppdater forhåndsvisning» / «Lag på nytt». De får skarpere bilder først etter «🎨 Ny bakgrunn».
- Brukerens ønsker framover: flytende, actionfylte og engasjerende videoer, figurer som viser følelser og bruker verden rundt seg, og bakgrunner med dybde og liv. Mulige neste steg er flere ting og samspill mellom figurer og bakgrunn (dører, hester, våpen på veggen …), samtaler med flere figurer, og flere slåssvarianter.
- Spør brukeren hva de så i sine egne videoer før du bygger stort. De sier gjerne «la meg prøve, så kan jeg si hva jeg mener».
