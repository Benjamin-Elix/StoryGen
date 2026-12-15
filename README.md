# StoryGen Studio

Skriv en idé, så får du en ferdig animert YouTube-video med stemme, musikk og undertekster. Du kan lage både vanlige 16:9-videoer og 9:16-videoer for Shorts og TikTok. Videoene kan være fra 1 minutt til 2 timer lange.

Alt kjører lokalt på din egen PC. Du trenger ingen konto eller betaling for å komme i gang.

## Kom i gang

1. Dobbeltklikk **`start.bat`**. Første gang installeres det som trengs, og det tar omtrent ett minutt.
2. Nettleseren åpner **http://localhost:3000** av seg selv.
3. Velg kategori, skriv idéen din og trykk **✨ Lag video automatisk**.

Første gang du åpner siden, får du en kort omvisning som viser hvor alt er. Du får også en omvisning første gang du åpner en video. Hele veiledningen ligger under **📖 Veiledning** i toppmenyen. Der står det også hvordan du laster opp til YouTube, og der kan du starte omvisningen på nytt.

Du kan også starte fra en terminal med `npm start`.

**Krav:** [Node.js](https://nodejs.org) 20 eller nyere, [ffmpeg](https://ffmpeg.org) i PATH (`winget install Gyan.FFmpeg`) og internett, som brukes til den gratis tekst-AI-en og til å laste ned stemmene første gang (ca. 350 MB).

## Slik lages en video

| Steg | Hva skjer | Hvem gjør det |
|---|---|---|
| 1. Manus | Hook, scener, bildebeskrivelser, tittel, beskrivelse og tagger | Claude (valgfritt) → gratis AI (Pollinations) → offline-maler |
| 2. Stemme | Naturlig opplesning med ord-for-ord-tidskoder | Kokoro på din egen PC (gratis, 23 stemmer). Nettstemmene fra Microsoft kan også velges, og er reserve sammen med Windows-stemmen |
| 3. Bilder | Ett bilde per scene | Lokal GPU (SDXL) → gratis nett-AI → generert kunst |
| 4. Animasjon | Kamerabevegelse med dybde (3D-effekt), overganger, partikler, filmkorn, fargetema, tittel og avslutning – eller tegnefilm med figurer som snakker (se under) | StoryGen-motoren (samme motor i forhåndsvisning og MP4); dybdekart fra lokal GPU |
| 5. Musikk | Musikk komponeres for hver video og dempes automatisk under stemmen | StoryGen (fri for opphavsrett og Content ID) |
| 6. Ferdig | MP4 (H.264, 1080p), miniatyrbilde, .srt-undertekster og YouTube-tekst | ffmpeg (NVIDIA NVENC eller CPU) |

**Kategorier:** What If, History, Mysteries, Space, Science, Scary Stories, Top 10 & Facts, Animals & Nature, Biography, Myths & Legends, Motivation, Stories & Fairy Tales, Future & Tech og Fritt valg. Hver kategori har sin egen manusstil, stemme, bildestil, fargetema og musikk.

**Språk:** videoene lages på engelsk. Du kan godt skrive idéen på norsk, men manus, stemme, teksting og YouTube-tekst blir likevel på engelsk.

### To måter å jobbe på

- **✨ Lag video automatisk** lager alt i én operasjon, fra idé til MP4.
- **📝 Lag manus først** lar deg lese og endre manuset før stemme og bilder lages.

På prosjektsiden kan du:

- endre teksten, bildebeskrivelsen, teksten på skjermen og kamerabevegelsen for hver scene
- flytte, legge til og slette scener, og lage nye bilder for én og én scene
- bytte fargetema, undertekststil, stemme, tempo og musikk
- se resultatet med en gang i forhåndsvisningen (lydstyrken justerer du med glidebryteren ved høyttaleren, eller med M for av/på)

Bare det du har endret, lages på nytt.

### Lange videoer (20 min – 2 timer)

Under **📚 Lange videoer med kapitler** kan du velge 20 min, 30 min, 45 min, 1 time, 1,5 time eller 2 timer.

- **Manus:** først lages en plan med 5–18 kapitler, deretter skrives ett kapittel om gangen. Hvert kapittel får hele planen og slutten av forrige kapittel, så teksten henger sammen. Den gratis AI-en svarer med høyst ca. 550 ord om gangen, så med den skrives hvert kapittel i noen mindre deler som fortsetter der forrige stoppet. Manuset til en video på 2 timer tar da ca. 45 minutter; med Claude går det raskere.
- **Kapitler:** hvert nytt kapittel får en tittel i bildet. Kapitlene med tidspunkter legges nederst i YouTube-beskrivelsen, så YouTube lager kapitler automatisk.
- **Tid og plass:** en video på 2 timer har ca. 425 scener og bilder. Med lokal GPU tar den typisk 1–2 timer å lage, og MP4-filen blir ca. 7 GB (8 Mbit/s, YouTubes anbefaling for 1080p).
- **Ingenting går tapt:** manus (kapittel for kapittel), stemmer, bilder og videodeler på 5 minutter lagres underveis. Stopper jobben, fortsetter den der den slapp neste gang.
- **YouTube:** videoer over 15 minutter krever at kontoen er bekreftet på [youtube.com/verify](https://www.youtube.com/verify).

## Bilder: lokal GPU (anbefalt)

Har du et NVIDIA-skjermkort med minst 8 GB minne, kan du dobbeltklikke **`install-gpu.bat`**. Den installerer en lokal bildegenerator (DreamShaper XL Lightning) og dybdemodellen til 3D-effekten. Installasjonen laster ned omtrent 7 GB til mappen `gpu\`.

Etterpå tar hvert bilde 4–6 sekunder, uten grenser og uten internett. StoryGen starter generatoren selv når den trenger bilder. Under **Innstillinger** kan du stoppe den, så frigjøres minnet på skjermkortet.

**Skarpere bilder** (på som standard): bildet lages først i 1344×768. Så forstørres det til 2016×1152, og modellen tegner det på nytt i full størrelse med ekte detaljer og skarpe streker. Det tar ca. 2–3 sekunder ekstra per bilde og bruker samme modell, så ingenting nytt lastes ned. Under **Innstillinger → 🖼️ Bilder** kan du slå det av. Bilder du allerede har laget, blir skarpere først når du lager dem på nytt («🎨 Ny bakgrunn»). Test på skjermkortet: `gpu\.venv\Scripts\python.exe gpu\server.py --hirestest` lager tre bilder til sammenligning: `gpu\hirestest-0-base.jpg`, `gpu\hirestest-1-upscaled.jpg` og `gpu\hirestest-2-sharp.jpg`.

Vil du at bildene **bare** skal lages på ditt eget skjermkort, velger du **Bildekilde: Lokal GPU** under Innstillinger. Da brukes aldri nett-AI; starter ikke skjermkortet, får du en feilmelding i stedet.

Med «Automatisk» brukes gratis nett-AI (Pollinations) når du ikke har lokal GPU. Uten nøkkel svarer den omtrent én gang per 45 sekunder, så den lager ca. ett bilde i minuttet. En gratis nøkkel fra [enter.pollinations.ai](https://enter.pollinations.ai) fjerner ventetiden, og den legger du inn under Innstillinger.

Vil du fjerne den lokale bildegeneratoren, sletter du mappene `gpu\.venv` og `gpu\models`.

### Dybde (3D-effekt)

Med lokal GPU lager StoryGen også et **dybdekart** for hvert bilde (Depth Anything V2 Small, ca. 0,05 sekunder per bilde). Når kameraet beveger seg, flyttes hver piksel etter hvor nær den er. Forgrunnen glir mer enn bakgrunnen, og ved zoom vokser nære ting raskere enn fjerne, så stillbildene får dybde som et ekte kameraopptak. Effekten gjør renderingen ca. 10–30 % tregere.

- Styrken stiller du under **🎨 Stil → Dybde (3D-effekt)**. 0 slår effekten av.
- Effekten følger kamerabevegelsen: står kameraet stille, står også dybden stille.
- Prosjekter fra før effekten fantes, får dybdekart når du trykker **🔄 Oppdater forhåndsvisning**.
- Uten lokal GPU får videoene vanlig kamerabevegelse.

## 3D-verden (low-poly)

Under **Animasjonsstil** på «✨ Ny video» er **3D-verden (low-poly)** valgt som standard. Hele videoen animeres i 3D, uten bilder og uten skjermkort:

- **Figuren** (rev, bjørn, frosk, robot og flere) forteller, beveger munnen i takt med stemmen og bytter positur hele tiden. Du bytter figur, klær, farge og hodeplagg under **🎨 Stil → 🦊 Figurer**.
- **Programleder eller historie:** la figuren fortelle alt, eller velg **🎭 Historie der figurene snakker sammen**. Da har hver figur sin egen stemme, og fortelleren fyller bare inn. Replikkene endrer du i **📝 Manus**, og stemmene i **🎨 Stil → Figurer**.
- **Riktig størrelse:** gi figurene høyde i centimeter og kroppsbygning under **🎨 Stil → Figurer**, så står ekte personer i riktig målestokk ved siden av hverandre.
- **Kostymer:** figurene kles ut som det videoen handler om (ridder, kraftdrakt, romer, viking, astronaut og flere), men beholder hodet sitt.
- **Kamper:** velg handlingen **Slåss** med to figurer i scenen. Da får du en koreografert duell med eget kamera, gnister og sakte film. Under **📝 Manus** velger du trekkene, hvem som vinner, og hvor mange sekunder kampen får uten tale. «Stirrer hverandre ned» → «Raske hugg som bommer» → «Ett avgjørende slag» gir en samuraiduell.
- **Verden påvirker figuren:** bølgen skyller ham med seg, tornadoen løfter ham, ufoen stråler ham opp, og han tar på seg badering, dykkermaske, skjerf eller paraply når det trengs.
- **Steder:** over 20 verdener, for eksempel japansk øy ved daggry, by, strand, månen, vulkanland, borg og laboratorium, med dag, solnedgang, natt og uvær.
- **Ting:** rundt 85 ting, for eksempel jordkloden, vulkan, dinosaur, rakett, skip og hjerne. De dukker opp på ordet de hører til, og kan eksplodere, deles i to, snurre, brenne, fryse eller skytes opp.
- **Filmmusikk:** musikken skrives på nytt for hver video og spilles med ekte innspilte instrumenter. Den følger historien: uro før det smeller, slag som treffer hendelsene, stillhet og sorg etterpå. Klangen følger stedet (Japan, middelalder, antikken, ørken, rommet). Velg musikk for én scene under **📝 Manus**, eller én stemning for hele videoen under **🎙️ Stemme og musikk**.
- **Stemmer med følelse:** sinne, sorg, frykt og iver endrer melodi, tempo og pauser i stemmen.
- **Kamera og lyd:** kameraet skifter vinkel for hver del av setningen, og lydene (dunk, smell, sus) kommer akkurat når det skjer.
- **Redigering:** på hver scene i **📝 Manus** velger du sted, tid, humør, handling og opptil tre ting. «Auto» lar StoryGen velge ut fra teksten.

## Tegnefilm med snakkende figurer

Under **Animasjonsstil** på «✨ Ny video» kan du velge **✏️ Tegnefilm med snakkende figur** i stedet for **🖼️ Bilder med 3D-dybde**. Da blir videoen en enkel 2D-tegnefilm:

- **Figurer:** tegnede figurer med tykke svarte streker og flate farger. En forteller (programleder som passer til kategorien) er med i de fleste scenene, og AI-en lager figurene i historien (for eksempel en keiser med laurbærkrans og toga, eller en ridder med rustning og sverd).
- **Bevegelse:** figurene gestikulerer i takt med setningene, går og løper inn, peker, jubler, trekker på skuldrene, slåss og dukker seg. Bildeutsnittet skifter mellom helbilde og nærbilde. Figurene animeres i 24 bilder i sekundet, som tegnefilm.
- **Slåsskamper** («Slåss» med to figurer): de bytter på å angripe. Hvert angrep har et tilløp, et fartssveip etter våpenet og et treff. Den som blir truffet, slås bakover og ser stjerner. Den andre kan også blokkere (skjoldet løftes, «CLANG!») eller dukke unna («MISS!»). Ved treff kommer det tegneserieord («POW!», «WHAM!»), støvskyer, risting og en rask innzooming. Buer skyter piler som synes i lufta. En tredje figur ser på fra siden.
- **Følelser og reaksjoner:** figurene reagerer på ordene i fortellingen. På «suddenly» får de et utropstegn og skvetter. På «exploded» rister bildet og alle dukker seg. På «furious» kommer det damp ut av ørene, på «laughed» ler de, og på «idea» lyser en lyspære. Hjerter, svetteperler og spørsmålstegn kommer på samme måte. De som hører på, reagerer på sin måte. Handlinger i teksten blir gjort: «jumped» gir et hopp, «ran» gir løping med støvsky og «tripped» gir en snubling.
- **Ting i scenen:** figurene bruker ting rundt seg. Ved et **bål** varmer de hendene, og flammene lyser opp figurene. Ved et **bord** og en **talerstol** lener de seg på platen, og på utrop og sinte ord slår de i bordet så tingene hopper. På en **trone**, en **stein** eller **kasser** sitter de. Er figuren redd, gjemmer den seg bak kassene. AI-en velger ting der det passer, og du kan selv velge under **🪑 Ting** på hver scene.
- **Lys og forgrunn:** figurene får fargetonen fra bakgrunnen, så de hører hjemme i bildet. Om kvelden og i mørke rom blir de også mørkere. Utendørs står gress, busker og steiner uskarpt i forgrunnen og glir litt mer enn bakgrunnen når kameraet beveger seg.
- **Munnen følger stemmen:** StoryGen analyserer fortellerstemmen og lager munnformer for hvert bilde (lukket munn på m/b/p, tenner mot leppa på f/v, runde lepper på o/u).
- **Bakgrunner:** ett enkelt tegnet bakgrunnsbilde per scene, uten personer, laget med den vanlige bildekilden (lokal GPU anbefales). Med lokal GPU får bakgrunnen svak dybde: nære ting glir litt mer enn fjerne mens kameraet kjører rolig inn (styrke under **🎨 Stil → ✨ Effekter → Dybde i bakgrunnen**).
- **Liv i bakgrunnen:** tegnede elementer i samme stil som figurene beveger seg i bakgrunnen: skyskygger som driver over landskapet, fugler, stjerner, regn, snø, lyn, tåke, løv, røyk, gnister, flakkende ildlys, støv i lyset, biler, hestekjerrer, ryttere og fly. StoryGen velger dem ut fra bakgrunnslyden og bakgrunnsbeskrivelsen (innendørs blir det ildlys og støv, ikke vær). Lydeffekter med noe som beveger seg, vises i takt med lyden: en bil kjører forbi akkurat når bilen høres, et lyn slår ned på tordenskrallet, og en eksplosjon rister bildet. Smeller det i scenen (et hardt slag, et slag i bordet, en eksplosjon), letter en fugleflokk fra bakken og flyr bort. Du kan velge selv under **🌤️ Liv i bakgrunnen** på hver scene i **📝 Manus**, eller slå det av under **🎨 Stil → ✨ Effekter**. Planen lages av manus-AI-en også uten lyd-AI-en.
- **Redigering:** under **🎨 Stil → 🧑‍🎨 Figurer** endrer du navn og utseende (kjønn, alder, kropp, hår, klær, hodeplagg, ting i hånden osv.) og legger til eller fjerner figurer. På hver scene i **📝 Manus** velger du hvem som snakker, hvem som er med, humøret, hva de gjør og hvilken ting som står i scenen. «Auto» lar StoryGen velge ut fra teksten. Endringer vises i forhåndsvisningen med en gang.
- **Miniatyrbildet** får hovedfiguren stort med et overrasket ansikt ved siden av teksten.

Du kan bytte animasjonsstil for et prosjekt under **🎨 Stil → 🎬 Animasjonsstil**. Da må bildene lages på nytt (trykk «🔄 Oppdater forhåndsvisning»). Skriv gjerne manuset på nytt også, så AI-en lager figurer og regi for hver scene.

## Stemningslyd og lydeffekter

Med lyd-AI-en på skjermkortet får videoene lyd som passer til det som skjer, i tillegg til musikken:

- **Bakgrunnslyd:** lyden av stedet scenen foregår, for eksempel trafikk og biler som kjører forbi, vind over sletta, en folkemengde eller knitrende bål. Scener på rad på samme sted deler ett sammenhengende lydspor, og når stedet skifter, glir lyden over i den neste.
- **Lydeffekter:** korte lyder for det som skjer i fortellingen (en port som brytes opp, sverd som slår mot hverandre, en hest som vrinsker). Hver effekt starter på ordet den hører til.
- **Miksen:** bakgrunnslyden og effektene dempes når fortelleren snakker, akkurat som musikken.

AI-en som skriver manuset, velger lydene (mens stemmen og bildene lages). Lydene lages så med **MOSS-SoundEffect v2.0** på skjermkortet, noen sekunder per lyd. Like lyder lages bare én gang. Du kan endre lydene under **🔊 Lyd** på hver scene i **📝 Manus**: beskrivelsene er på engelsk, og «↺ La AI-en velge» lar AI-en velge på nytt. Under **🎙️ Stemme og musikk → 🔊 Stemningslyd** slår du lyden av og på og justerer volumet. Eldre prosjekter får stemningslyd når du trykker **🔄 Oppdater forhåndsvisning** eller lager videoen på nytt.

Lyd-AI-en installeres som siste steg i `install-gpu.bat` (ca. 11 GB, lastes til `gpu\models`). Bildemodellen og lydmodellen får ikke plass i skjermkortminnet samtidig, så GPU-serveren bytter mellom dem: først lages alle bildene, så alle lydene. Uten lyd-AI-en får videoene bare musikk.

## Manus: koble til Claude (valgfritt)

Uten oppsett skrives manusene av gratis AI (Pollinations). Den svarer maks én gang per 45 sekunder uten nøkkel, så lager du flere videoer rett etter hverandre, venter StoryGen automatisk på tur – du ser nedtellingen på skjermen. Den gratis AI-en svarer med høyst ca. 550 ord om gangen, så manus til videoer på over ca. 2 minutter skrives i noen få deler (plan først, så avsnitt for avsnitt) – det tar 1–4 minutter. Svarer den ikke i det hele tatt, stopper jobben med en forklaring, så du kan prøve igjen eller bytte manuskilde.

Claude gir bedre manus, og du kobler det til på en av disse måtene:

1. **Enklest:** åpne en terminal og kjør `ant auth login`. Da logger du inn i nettleseren, og det er ingen nøkkel å kopiere. Velg så **Claude** under Innstillinger → Manus.
2. **Eller:** lag en API-nøkkel på [console.anthropic.com](https://console.anthropic.com/settings/keys) og lim den inn under Innstillinger. Du kan også sette miljøvariabelen `ANTHROPIC_API_KEY`.

Standardmodellen er Claude Opus 5.5. Du kan bytte til Sonnet 5.5 eller Haiku 5.5. Hvis Claude ikke svarer, bruker StoryGen gratis AI automatisk, så videoen blir laget uansett.

## Opplasting til YouTube

1. Last ned MP4-filen og miniatyrbildet fra prosjektsiden.
2. Gå til [studio.youtube.com](https://studio.youtube.com) og velg **Opprett** → **Last opp videoer**.
3. Kopier tittel, beskrivelse og tagger fra YouTube-fanen i StoryGen.
4. Last opp miniatyrbildet. Hvis du vil, kan du også laste opp `.srt`-filen under **Undertekster**.
5. YouTube spør om **endret eller syntetisk innhold**. Svar *ja* hvis videoen har realistiske KI-bilder av ekte personer, steder eller hendelser.

**Tips:** Sjekk faktaene i manuset før du publiserer, særlig i kategoriene History, Science og Biography. Gjør gjerne videoene dine personlige med egen vinkel, egne tekster og egne valg. Det hjelper både seerne og muligheten til å tjene penger på kanalen.

## Filer og mapper

```
start.bat           start appen
install-gpu.bat     installer lokal bildegenerator (valgfritt)
server/             webserver og produksjonsløype (Node.js)
public/             nettsiden
public/shared/      videomotoren (brukes både i nettleseren og ved rendering)
gpu/                lokal bildegenerator (Python)
data/projects/      prosjektene dine: manus, lyd, bilder og ferdige videoer
scripts/            testskript (npm test lager en kort testvideo)
scripts/dev/        utviklerverktøy: testbilder av tegnefilm-scener, falsk GPU, nettlesertest
docs/               overlevering per område (lyd, figurer, video) og arbeidsdeling for agenter
CLAUDE.md           veiledning til Claude når du fortsetter utviklingen i en ny chat
```

Hvert prosjekt ligger i `data\projects\<id>\`. Den ferdige videoen heter det samme som tittelen.

## Feilsøking

- **«Fant ikke ffmpeg»:** installer ffmpeg (`winget install Gyan.FFmpeg`) og start på nytt.
- **Ingen stemme eller «Windows-stemme brukes»:** Edge-stemmene trenger internett, og Microsofts tjeneste avviser av og til en forespørsel. StoryGen prøver da flere ganger av seg selv. Får en scene likevel Windows-stemmen, trykker du «🔄 Oppdater forhåndsvisning» litt senere, så prøves Edge-stemmen igjen for akkurat de scenene.
- **Bildene ser abstrakte ut («Generert»):** bildekilden var ikke tilgjengelig. Trykk «🎨 Nytt bilde» på scenen, eller installer lokal GPU.
- **Port 3000 er opptatt:** StoryGen kjører allerede. Åpne http://localhost:3000.
- **Testvideo fra kommandolinjen:** `npm test` (se `scripts/smoke-test.js` for valg).

## Lisenser

- **Skrifttyper:** Google Fonts (SIL Open Font License).
- **Bildemodell:** DreamShaper XL Lightning (CreativeML Open RAIL++-M) og SDXL VAE fp16-fix (MIT).
- **Dybdemodell:** Depth Anything V2 Small (Apache-2.0).
- **Lydmodell:** MOSS-SoundEffect v2.0 fra OpenMOSS (Apache-2.0). Koden ligger i `gpu/moss_soundeffect_v2` (se `STORYGEN.md` der for endringene).
- **Stemmer:** Kokoro-82M (Apache-2.0), og Microsoft Edge Read Aloud for nettstemmene. Uttalen lages med eSpeak NG (GPL-3.0) gjennom npm-pakken `phonemizer`.
- **Musikk:** komponert av StoryGen og spilt med opptak fra VSCO 2 Community Edition og VCSL (Versilian Studios, CC0).
- **Grafikk:** laget av StoryGen selv.
