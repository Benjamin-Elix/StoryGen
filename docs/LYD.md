# Lyd: stemmer, musikk og lydeffekter

## Det brukeren har bedt om

- «vil ikke høre noe robot». Stemmene skal være veldig naturlige og passe til figuren.
- «musikken må matche scenen, det var bare den samme kjedlig beaten om og om igjen, vil ha spennede musikk … når det trengts og trist alt som matcher hendelsene».
- I historier snakker figurene med hver sin stemme, og fortelleren fyller bare inn.
- «alt dette skal bli brukt fremover også til andre prosjekter, vil ikke få mindre kvalitet selvom det er en annen historie».

Brukeren har ennå ikke sagt hva han synes om lyden i versjon 3. Spør etter tidspunkt og stemme før noe stort bygges om.

## Slik virker det

**Stemmene** (`kokoro.js`, `voices.js`): Kokoro-82M kjører lokalt i Node.
- 23 stemmer, mange er blandinger (`mix`) av grunnstemmer. `matchVoice` velger etter art, kostyme og navn. Brukerens valg går foran.
- `withControls` åpner modellen og legger inn fire styringer: tonehøyde, melodi, trykk og støtte. Derfor kan en stemme gjøres mørkere uten å bli forvrengt.
- `DELIVERY` sier hvordan hver følelse leses: melodi, tone, tempo, trykk og pause. `breathe` legger pauser mellom setningene, `polish` gjør klangen jevn, og `room` gir rommet scenen foregår i (`ROOMS` i `build.js`).
- Modellen gir nøyaktig tid per ord.

**Musikken** (`cues.js` → `score.js` → `audio.js`):
1. `planCues` leser humør, handling, regi og ord i hele historien. `bestPath` velger stemningen for alle scenene samtidig, så et tilfeldig ord ikke bytter musikk. Kamper deles i stillhet, kamp og etterpå.
2. `paletteFor` velger klang og skala: `japan`, `desert`, `north`, `space`, `antique` eller `modern`.
3. `compose` lager ett hovedtema per video og varierer det. `PROG` er akkordene, `STYLE` er tempo og styrke per stemning. Slag i `hits` treffer hendelsene.
4. `ScoreStream` spiller med ekte opptak fra `assets/orchestra/` (VSCO 2 CE og VCSL, CC0). Virker i biter, så lange videoer ikke fyller minnet.
5. `buildMix` demper musikken under tale og jevner ut til −14 LUFS.

Styring: `scene.music` (valget «🎵 Musikk» på scenen) overstyrer. `style.musicAuto: false` gir én stemning i hele videoen. Den gamle synthmusikken i `music.js` er reserve og «Synthwave».

**Lydeffekter:** `sfx3d.js` lager lyder til hendelsene i 3D-stilen. `sounds.js` styrer MOSS-lydmodellen på skjermkortet.

## Fallgruver vi har gått i

- Aldri endre tonehøyde ved å spille av i annen fart. Det var det som ga robotlyden.
- Korte replikker («One breath.») avslører dårlige blandinger. Gamle George falt til 3,4 der. Mål alltid på dem.
- Britiske blandinger uttalte «sword» som «sod». Derfor har George, gammel mann og onyx amerikansk uttale.
- Musikkvalg scene for scene ga samme stemning i hele andre historier. Derfor `bestPath`.
- Ørkenskalaen skar seg når tonene lå tett (løst ved å spre dem), og en liggende basstone i spenning ble kjedelig (den flytter seg nå hver andre takt).
- Endres noe i lyden uten at innstillingene endres, må versjonen i nøkkelen økes (`'v3'`/`'d2'` i `voiceKey`, `'m3'` i `mixKey` i `build.js`). Ellers brukes den gamle lydfila.
- Nye stemmer: lag også ny prøve i `public/voices/`.
- **Prøvd og forkastet:** Pocket TTS (kutter korte replikker, ned i 1,6) og Supertonic 3 (ikke bedre enn Kokoro).

## Målt 15.12.2026

| Stemme i prøven | Naturlighet (1–5) | Lavest |
|---|---|---|
| Musashi-prøven: forteller / Kojirō / båtmann / Musashi | 4,42 / 4,34 / 4,43 / 4,30 | 3,87 |
| Harrowmere: forteller / Vael / Brannoc | 4,46 / 4,33 / 4,05 | 3,88 |

Gammel George lå på 4,11. Talegjenkjenningen tar alle ord unntatt navn (Kojiro, Vael). Musikken har 0 ugyldige prøver og under 3 % sammenstøt, bortsett fra spenning (4 %, med vilje). Alt dette er målt. Claude kan ikke høre, så brukerens ører avgjør.

## Ikke testet, og ideer

- Ikke testet: stemmene og musikken på brukerens PC, musikk over en hel time, og at manus-AI-en fyller ut `music`.
- `warlord` (Brannoc) er svakest. Svært dype stemmer taper mest naturlighet.
- Mer skuespill i stemmene: Qwen3-TTS 1.7B (Apache-2.0) på brukerens skjermkort. Krever stor nedlasting og eget Python-miljø. Foreslått, ikke godkjent av brukeren og ikke prøvd.
