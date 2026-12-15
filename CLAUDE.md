# StoryGen Studio – veiledning for Claude

StoryGen gjør en idé om til en ferdig YouTube-video (manus → stemme → bilder → animasjon → MP4). Brukeren bygger dette sammen med Claude over mange chatter. Denne fila er overleveringen mellom dem. README.md beskriver funksjonene for brukeren.

**Jobber du med ett område, les også fila for det:** `docs/LYD.md` (stemmer, musikk), `docs/FIGURER.md` (utseende, ansikt, våpen, kamp), `docs/VIDEO.md` (steder, ting, kamera, rendering). Der står brukerens ønsker, fallgruver, målinger og åpne punkter. `docs/AGENTER.md` sier hvem som eier hvilke filer når flere agenter jobber samtidig.

## Arbeidsregler (fra brukeren)

- **Svar på norsk.** StoryGen-grensesnittet er på norsk, men **videoene (manus, stemme, tekst i bildet) er alltid på engelsk**.
- **Bilder lages bare på brukerens eget skjermkort** (RTX 4080, 16 GB, `imageProvider: local`). Ikke foreslå nett-AI for bilder.
- **Ikke rør brukerens prosjekter** i `data/projects/`. Test på en kopi (se «Testing» under).
- **Stopp bare prosesser du har startet selv**, og bare med task-ID eller PID. Brukeren har andre python-prosesser i gang (bl.a. Claude-utvidelser) som ikke skal røres. Sjekk at ingen jobb kjører før du stopper StoryGen.
- **Ingen git-commit eller push** uten at brukeren ber om det. Repoet ligger på GitHub (`Benjamin-Elix/StoryGen`, gren `main`).
- Brukeren vil ha **ekte animasjon, ikke stillbilder i bakgrunnen**. Derfor er 3D-stilen (`lowpoly`) standard for nye videoer. Forbildet var en low-poly-video med snakkende dyr og ting som dukker opp på ordet.
- Det brukeren har bedt om for 3D-stilen, gjelder alltid: **ingen hull i modellene** (kjør `poly-check.mjs` etter hver endring i modeller), **aldri tom horisont** og alltid liv på stedet, **verden påvirker figuren** (bølgen drar ham med, han tar på seg badering), figurene **kles ut som det videoen handler om men beholder hodet sitt**, og i historier **snakker figurene med hverandre** med hver sin stemme mens fortelleren bare fyller inn. Stemmene skal være så naturlige som mulig.
- Brukeren vil ha **øyne som viser følelser**, **våpen som sitter i hånden**, detaljerte rustninger og bakgrunner med dybde, og **korte, dramatiske kamper** der de flytter seg – ikke ting som bare eksploderer. Han likte ikke historien om Rex.
- Horus/Keiseren og andre Warhammer-figurer kan ikke lages eller gjenfortelles som video. Prøven i stedet er den egne historien «The Last Light of Harrowmere» (fyrvokteren Vael og vrakherren Brannoc).
- Ikke kopier figurer, merkevare eller stil fra en bestemt YouTube-kanal, et spill eller en film. Lag egne varianter.
- Lydmodell-testen (`gpu\.venv\Scripts\python.exe gpu\server.py --soundtest`) ble stoppet av tillatelsessystemet da Claude prøvde å kjøre den. La brukeren kjøre den selv. Ikke gå rundt det.

## Kjøre

- `start.bat` (eller `node server/index.js --open`) gir http://localhost:3000. Etter kodeendringer i `public/` må brukeren trykke **Ctrl+F5**. Etter endringer i `server/` må serveren startes på nytt.
- GPU-serveren (`gpu/server.py`, port 7861, DreamShaper XL Lightning + Depth Anything + MOSS-SoundEffect) startes av StoryGen selv når den trengs (`autoStartGpu`). Installeres med `install-gpu.bat` (venv i `gpu/.venv`).
- Miljøvariabler: `PORT`, `STORYGEN_DATA` (datamappe, standard `data/`), `STORYGEN_GPU_PORT`, `STORYGEN_VOICES` (mappa med stemmemodellen, standard `voices/`), `STORYGEN_RENDER_THREADS`, `FFMPEG_PATH`.
- Krav: Node ≥ 20 (brukeren har Node 24), ESM, Express, vanilla JS uten byggesteg. ffmpeg med NVENC.

## Oppbygning

- `server/index.js`: API og ruter. Jobber kjøres via `jobRoute` → `server/pipeline/build.js`:
  - `runScript`, `runAssets`, `runRender`, `runAuto`.
- `server/pipeline/`:
  - `script.js`: manus med Claude (zod-skjema `StageSchema`, regler i `STAGE_RULES`) og en offline-reserve.
  - `images.js`: start av GPU-serveren, bilder lokalt / procedural, og `hires` (skarpere bilder).
  - `timeline.js` (`buildTimeline`).
  - `render.js` + `render-worker.js`: tegning i worker-tråder med @napi-rs/canvas, så ffmpeg/NVENC.
  - `kokoro.js`: de naturlige lokale stemmene (Kokoro-82M, Apache-2.0, ONNX Runtime i Node, uten Python). Modellen (ca. 350 MB) hentes fra GitHub til `voices/` første gang. Gir nøyaktig tid per ord. `stepVoice` i `build.js` leser hver replikk med figurens stemme og limer dem sammen. Reserve: nettstemmen som ligner (`edgeTwin`), så Windows.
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

### 3D-stilen (`public/shared/poly/`, `animation: 'lowpoly'`)

30 fps, ingen bilder, ingen GPU. Egen 3D-motor i ren JavaScript (ingen WebGL), så samme kode virker i nettleseren og i arbeidertrådene.

| Fil | Innhold |
|---|---|
| `r3d.js` | Motoren: matriser, `Builder` (box, lathe, ball, rod, extrude …), z-buffer, teksturer, lys, tåke, skygger, `dot` (partikler), klipping (`cut`) og eksplosjon (`boom`). |
| `textures.js` | 64-pikslers teksturer tegnet av kode, og kartet på jordkloden. |
| `actor.js` | Figurene (`KIND` = arter, `buildHat`, `POSES`, `addMotion`, `drawActor`). Ansiktet er en tekstur. |
| `things.js` | `MODELS`: 98 ting. Nye ting: legg modellen her og navn + nøkkelord i `THINGS` i `data.js`. |
| `worlds.js` | 27 steder (`W`), himmel per tid på døgnet (`SKIES`) og vær. |
| `life3d.js` | `horizon` (lag med åser, fjell, skyline, øyer … 360° rundt hvert sted) og `LIFE` (alt som lever og beveger seg). Nye steder må ha begge. |
| `gear.js` | `SUITS` (kostymene) og `GEAR3D` (utstyr: badering, dykkermaske, skjerf, paraply, sverd …). Hodet er alltid figurens eget. |
| `armor.js` | Detaljerte rustninger (`ARMOR`: keeper, wrecker, mech), våpen (`WEAPONS`: grepet i (0,0,0), peker langs +y) og hvordan de holdes (`HOLDS`). Armene regnes ut fra våpenet (`reach` i `actor.js`), så grepet alltid sitter i hånden. |
| `fight.js` | Koreograferte kamper: `MOVES` (slash, smash, sweep, duck, lock, charge, circle, stare, feint, onestrike) som nøkkelbilder for begge, sakte film, treffstopp og eget kamera (`fightCamera`). Brukes når `action: 'fight'` og to figurer; `stage3d.moves` og `stage3d.win` styrer. `scene.hold` = sekunder uten tale etter replikkene. |
| `island.js` | Stedene «Japansk øy ved daggry», «Robåt i sundet» (figurene sitter og står i båten, `bob`) og «Japansk fiskevær». Båten og sliren i vannet styres av `r.story`, som `stage.js` setter. |
| `lighthouse.js` | Stedet «Fyrtårn i storm». Egne utsikter når fortelleren snakker ligger i `VIEWS` i `director.js`. |
| `ride.js` | Det verden gjør med figuren: `sweep` (bølge), `lift` (tornado), `abduct` (ufo), `pull` (sort hull), `lunge` (hai, dinosaur …). Rene funksjoner av tiden; kameraet følger etter. `THING_ACT` i `data.js` sier hvilke ting som gjør hva. |
| `data.js` | Gyldige valg med norske navn, nøkkelord, `cleanStage3d`, og `resolveStages3d` (velger alt som mangler ut fra teksten). |
| `director.js` | `planScene3d`: deler fortellingen i biter, med ny positur og nytt kamera per bit, og ting og hendelser på ordet. |
| `stage.js` | `PolyStage` (samme grensesnitt som `ToonStage`), kamera, effekter, miniatyrbilde, `polySfx`. |

- I manuset: `script.cast3d` og `scene.stage3d = { place, time, cast, mood, action, wear, show: [{ thing | custom, word, effect, label }] }`. Figurene har `look3d.costume`, `voice` og `voiceStyle`. `project.storytelling` er `host` eller `story`; i en historie har scenen `dialogue: [{ who: figur | 'narrator', text, mood }]`, og `narration` er alltid replikkene til sammen. Ordene i tidslinjen har da `who` og `mood`. AI-en svarer med `cast` og `stage`, og `normalizeScript` gjør dem om.
- Claude kan bygge egne ting av enkle former (`thing: 'custom'`). Den gratis AI-en får ikke det valget (for korte svar).
- Lydene som følger hendelsene, lages i `server/pipeline/sfx3d.js`.
- Koordinater: y opp, bakken y = 0, figuren ca. 2 høy, kameraet ser mot −z. Trekanter går mot klokka sett utenfra.
- **Styrt fortelling:** `stage3d.views` = hvilke utsikter fra `VIEWS` fortelleren viser, én per bit (−1 = figurene). `stage3d.drop` = utstyr fra kostymet som er borte i scenen (f.eks. pannebåndet etter duellen).
- **Egne mennesker:** `person` på et kostyme i `data.js` gir arten `man` egen hud, hår og øyne (`PERSON` i `actor.js`).
- **Ekte personer skal se ut som seg selv:** høyde, kroppsbygning og utseende skal følge kildene (`look3d.height` i cm og `look3d.build`: slim, normal, strong, heavy). Figurene tegnes i målestokk (`bodyOf`, 165 cm = 1). Var noen uvanlig høy, lav eller tung for sin tid, skal manuset si det. Er høyden ukjent, brukes gjennomsnittet for tiden, og det påstås ikke noe om den.
- **Vis det som blir sagt:** snakker manuset om et sverd, skal sverdet være i bildet. `views` kan være navn på utsnitt (`SHOTS3D`: close, medium, full, profile, back, low, top, hands, blade, thing, group, all) eller tall for stedets egne utsikter. Samme utsnitt to ganger på rad blir ett langt klipp. Ellers skifter regissøren vinkel, så det samme bildet aldri kommer igjen med bare en ny zoom.
- **Alene med våpenet:** trekkene `show`, `swallow` og `twin` virker med én figur. `stage3d.measure = { id: 'about 180 cm' }` tegner målestrek. Ting kan ha `tags` (navnelapper på deler).
- **Våpen går aldri gjennom kroppen:** `clearHold` i `actor.js` flytter hånden og vrir våpenet bort fra egen kropp, motstanderen (`s.foe`) og bakken.
- **Munn og øyne:** `mouthAt` glir mellom munnformene (åpning, bredde, runde lepper, tenner), og `_stress` i `stage.js` lar bryn, blikk og blunking følge trykket i stemmen.
- **Prøvevideoer:** lag prøven av det vi faktisk jobber med. Ikke lag videoen om jorda som slutter å snurre; brukeren har bedt om å slippe den.
- **Historiske temaer:** sjekk kildene før manuset skrives, og la videoen si hva som er sagn. Ingenting fra romaner, manga eller spill om personene.
- Test: `node scripts/dev/poly-frames.mjs <prosjektmappe> <ut.jpg>`. `AUTO=1` viser hva StoryGen velger uten regi.
- **Øyne:** `FEEL` i `actor.js` er uttrykkene som tall (lokk, bryn, pupill, tårer), og `mixFeel` glir mellom dem.
- **Blinking:** teksturer har mindre utgaver (`mipsOf`) og materialer har `bias` for flater som ligger oppå hverandre. Nye striper eller dekor på bakken må ha `bias > 0`.
- **Dybde:** `r.occlude()` (kontaktskygger), `r.bloom()` (glød), `spec` på metall og `rim` per sted.
- **Hullsjekk:** `node scripts/dev/poly-check.mjs [ut.jpg]` ser på alle ting, figurer og steder fra mange vinkler og feiler hvis baksiden av en flate synes. Skal skrive «Ingen hull i noen av modellene.».
- **Alt skal virke for alle historier.** Forbedringer lages i motoren og reglene, ikke for én video. Test alltid på flere ulike historier (`server/pipeline/cues.js` kan prøves på ren tekst).
- **Musikken:** `cues.js` leser hele historien og velger stemning per scene (`bestPath`), og finner slagene som skal treffe hendelser. `score.js` komponerer (ett hovedtema per video, `PALETTES` = klang og skala etter sted og kultur, `STYLE` = tempo og styrke) og spiller med ekte opptak i `assets/orchestra/` (CC0, bygget med `scripts/dev/build-orchestra.py`). `scene.music` overstyrer. `style.musicAuto: false` gir én stemning. Synthmusikken i `music.js` er bare reserve og «Synthwave».
- **Fremføring:** `DELIVERY` i `voices.js` (melodi, tone, tempo, trykk, pauser per følelse) sendes inn i selve stemmemodellen (`withControls` i `kokoro.js`), så klangen ikke forvrenges. Ikke senk eller løft stemmer ved å spille dem av i annen fart: det låter som en robot. Nye blandinger skal måles på helt korte replikker («One breath.») og sjekkes med talegjenkjenning.
- Stemmer: `public/shared/voices.js` (23 lokale stemmer, noen er blandinger, og `matchVoice` som velger etter art, kostyme og navn). Lydprøvene i `public/voices/` er laget på forhånd, én per stemme.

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
6. **Prøver og sjekker for 3D-stilen:** `sample.mjs` (ferdig prøveprosjekt uten manus-AI), `poly-check.mjs`, `weapon-check.mjs`, `flicker-check.mjs`, `music-check.mjs` og `voice-check.py`. Se tabellen i `docs/AGENTER.md`.
7. Stopp alle testservere du startet når du er ferdig, og sjekk at portene er ledige.

En testkopi av et Djengis Khan-prosjekt (8 scener, figurene `host` og `genghis`, id `20261214-214429-52aeee`) lå i forrige økts scratchpad under `sgdata/projects/`. Den er trolig borte. Lag i så fall en ny kopi som beskrevet over.

## Status (15.12.2026)

Nytt i denne chatten:
- Nye stemmer med fremføring per følelse, og filmmusikk som følger historien (se `docs/LYD.md`). Brukeren har fått Musashi-videoen versjon 3 med dette, men ikke svart på lyden ennå.
- Historiske videoer om ekte personer: japansk øy, robåt og fiskevær, ekte høyder og kroppsbygning, to sverd, måling på skjermen, våpen som aldri går gjennom kroppen, ny munn og nye øyne.
- `docs/` med overlevering per område, og sjekkeverktøy i `scripts/dev/`.
- Nye øyne, rustninger, våpengrep, kampsystem, fyrtårnet, kanon som skyter (`fire`), og slutt på blinkingen i bakken. Standard pikselstørrelse er nå `fine`; `sharp` (720) er den mest detaljerte.
- Naturlige lokale stemmer, fast hovedstemme (☆ ved stemmevalget → `settings.defaultVoice`), historier med replikker, 20 kostymer, utstyr, horisont og liv på alle steder, og at verden tar tak i figuren.
- 3D-stilen (se over), med redigering av sted, ting og effekter på hver scene i Manus-fanen og figurvalg under Stil.
- Svarer ingen tekst-AI, **stopper jobben med en forklaring**. Før ble hele videoen laget av den faste malen (`offline`) uten at det var tydelig. Malen brukes nå bare når brukeren velger den i Innstillinger.
- Korte manus fra gratis AI: scenene kommer før beskrivelse og tagger, og hele scener beholdes når svaret blir kuttet.

Ikke testet: manus fra en ekte tekst-AI i 3D-stilen og i historier (chatten hadde ikke nett til AI-ene), Edge-stemmene og NVENC sammen med 3D-stilen, og nedlastingen av stemmemodellen på Windows.

Mulig neste steg for enda mer uttrykksfulle stemmer: en større modell på skjermkortet (f.eks. Chatterbox eller Qwen3-TTS).

Fra chatten før:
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
