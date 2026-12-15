# Figurer: utseende, ansikt, bevegelse, våpen og kamp

## Det brukeren har bedt om

- «karakteren trenger mer følelser i øynene», og munnen skal følge stemmen.
- «karakterene skal reflekere høydene og utsende/vekt til ekte personene alltid, husk det». Er noen uvanlig høy, lav eller tung, skal videoen si det.
- Figurene kles ut som det videoen handler om, men beholder hodet sitt.
- Våpen sitter i hånden og går aldri gjennom kroppen. Detaljerte rustninger.
- «jeg vil helst ha litt dramatisk slåssing»: korte kamper der de flytter seg, fra ulike vinkler. Ikke ting som bare eksploderer.
- Verden påvirker figuren.
- Han likte ikke historien om Rex. Han liker figurene i Musashi-videoen veldig godt.

## Slik virker det

- `actor.js`: `KIND` er artene, `PERSON` gir mennesker egen hud, hår og øyne. `buildActor` bygger, `POSES` og `addMotion` beveger, `drawActor` tegner.
- **Ansiktet** er en tekstur. `FEEL` har 15 uttrykk som tall (lokk, bryn, pupill, tårer), og `mixFeel` glir mellom dem. `mouthAt` glir mellom munnformene. `_stress` i `stage.js` lar bryn, blikk og blunking følge trykket i stemmen.
- **Kropp:** `look3d.height` (cm) og `look3d.build` (slim, normal, strong, heavy). `bodyOf` i `data.js` regner ut målestokken, 165 cm = 1.
- **Kostymer og utstyr:** navn og nøkkelord i `COSTUMES` og `GEAR` i `data.js`, modellene i `SUITS` og `GEAR3D` i `gear.js`. Rustning, våpen og grep i `armor.js` (`ARMOR`, `WEAPONS`, `HOLDS`).
- **Våpen:** grepet ligger i (0,0,0), og våpenet peker langs +y. `reach` regner ut armen fra våpenet, så hånden alltid sitter på grepet. `clearHold` vrir våpenet bort fra egen kropp, motstander og bakke. `weaponAt` gir hånd og spiss.
- **Kamp:** `fight.js` har 13 trekk i `MOVES` som nøkkelbilder for begge. `fightState` gir posituren, `fightCamera` kameraet, og `plan.fight.ev` er slagene musikken treffer. `scene.hold` er sekunder uten tale.

Nytt kostyme: legg det i `COSTUMES` med nøkkelord, i `SUITS`, i `BY_COSTUME` i `voices.js` (si fra til lyd), og kjør `poly-check`.

## Fallgruver vi har gått i

- Båtmannen fikk samuraisverd, og åren gikk gjennom beina til Kojirō. Se alltid på stillbilder av alle figurer i alle scener, ikke bare hovedpersonen.
- Musashi i båten så først ikke ut som seg selv. Samme figur må ha samme hud, hår og klær overalt.
- Snakker videoen om noe figuren er kjent for (to sverd), må det også vises.
- Sjekk kilder for høyde og utseende. Er høyden ukjent, brukes gjennomsnittet for tiden, og manuset påstår ikke noe.
- Ingen figurer fra Warhammer, filmer, spill, romaner eller manga.

## Målt 15.12.2026

- `poly-check`: ingen hull.
- `weapon-check`: 0 etter retting i begge prøver (99 og 42 steder ble rettet av `clearHold`).

## Ideer

- Flere kamptrekk uten våpen og med flere enn to figurer.
- Flere menneskeansikter. `PERSON` styres i dag av kostymet.
