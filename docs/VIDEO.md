# Video: steder, ting, kamera og rendering

## Det brukeren har bedt om

- «jeg vil ha animasjoner og alt», ikke et stillbilde bak figuren.
- «verden skal alltid føle levende»: aldri tom horisont, alltid noe som rører seg.
- Ingen hull i modellene: «alltid gå nøye gjennom når scenen blir bygget». Bakken skal ikke blinke.
- Vis det fortelleren snakker om. Snakker han om et langt sverd, må det synes at det er langt.
- Ikke samme klipp flere ganger med ulik zoom. Ulike vinkler og god fortelling, med oppbygging og info.
- Han vil til slutt lage videoer på rundt en time.
- **Aldri** lag eller send videoen om jorda som slutter å snurre.

Bakgrunnene i Musashi-videoen syntes han var veldig bra.

## Slik virker det

- `r3d.js`: egen 3D-motor i ren JavaScript (ingen WebGL), så nettleseren og rendringen bruker samme kode. `Builder` lager modeller. `occlude` gir kontaktskygger, `bloom` glød.
- `worlds.js`: 27 steder med himmel (`SKIES`) og vær. Nye steder må ha `horizon` og `LIFE` i `life3d.js`, `PLACES` i `data.js` og helst egne utsikter i `VIEWS` i `director.js`. Større steder har egen fil (`island.js`, `lighthouse.js`).
- `things.js`: 98 ting. Ny ting: modellen i `MODELS`, navn og nøkkelord i `THINGS`.
- `director.js`: `planScene3d` deler fortellingen i biter og gir hver bit positur, utsnitt og ting på ordet. `stage3d.views` styrer utsnittene: navn fra `SHOTS3D`, eller tall for stedets egne utsikter.
- `ride.js`: det verden gjør med figuren (bølge, tornado, ufo, sort hull, hai).
- `stage.js`: tegner bildet, kamera, effekter, målestreker og navnelapper.
- `render.js` fordeler bildene på arbeidertråder og sender dem til ffmpeg (NVENC når det finnes).

## Fallgruver vi har gått i

- Flater som ligger oppå hverandre, blinker. Striper og dekor på bakken må ha `bias > 0`.
- Triangler går mot klokka sett utenfra. Feil vei gir hull. Kjør `poly-check` etter hver modell.
- Samme utsnitt to ganger på rad er ett langt klipp. Regissøren må ellers bytte vinkel, ikke bare zoom.
- Den gamle tegnefilmen og bildestilen deler `renderer.js` og `timeline.js`. De skal se helt like ut etter endringer i 3D-stilen.

## Målt 15.12.2026

- Hastighet: 20 min for 3 min 20 s (5987 bilder i 1080p, 2 CPU-kjerner, uten skjermkort). Ikke målt på brukerens PC.
- Blinking (`flicker-check`): de fleste steder under 1 %. Høyest: fyrtårnet 3,4 %, øya 2,9 %, Roma 1,4 %, havna 1,3 %, laboratoriet 1,3 %. Start der.

## Viktigst framover

1. **Behold bildet når bare lyden er endret.** `stepRender` tegner i dag alle bildene på nytt selv om bare musikken er byttet. Lagres bildesporet med en nøkkel for tidslinje, stil og motorversjon, tar ny musikk sekunder i stedet for minutter.
2. **Render scene for scene** og bruk uendrede scener om igjen. Det trengs for timeslange videoer, der én rettelse ellers betyr full rendering.
3. Videoer på en time: kapitler finnes og grensen er to timer, men 3D-stilen er aldri prøvd så langt.
4. Dører, hester og flere ting figurene kan bruke i 3D-verdenen.
