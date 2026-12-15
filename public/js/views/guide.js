// «Veiledning»: slik lager du en video – og slik laster du den opp til YouTube.
import { h } from '../ui.js';
import { resetTours } from '../tour.js';

const b = (...t) => h('b', null, ...t);
const p = (...c) => h('p', null, ...c);
const li = (...c) => h('li', null, ...c);
const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
const step = (n, title, ...text) => h('div', { class: 'g-step' }, h('div', { class: 'g-num' }, String(n)), h('div', null, h('h3', null, title), ...text));
const faq = (q, ...a) => h('details', null, h('summary', null, q), ...a);

export function mount(root, { navigate }) {
  const sections = [];
  const section = (icon, title, ...content) => {
    const el = h('section', { class: 'card' }, h('h2', null, h('span', { 'aria-hidden': 'true' }, icon), title), ...content);
    sections.push([title, el]);
    return el;
  };

  const start = section(
    '🚀',
    'Kom i gang',
    h(
      'div',
      { class: 'g-steps' },
      step(
        1,
        'Velg kategori',
        p('Klikk på en kategori, for eksempel ', b('What If'), ', ', b('History'), ' eller ', b('Mysteries'), '. Kategorien bestemmer tonen i manuset, stemmen og stilen på bildene.'),
      ),
      step(
        2,
        'Skriv idéen din',
        p(
          'Skriv hva videoen skal handle om – ',
          b('gjerne på norsk'),
          '. Videoen blir alltid på engelsk. Jo mer konkret, jo bedre: «Hva om månen forsvant i morgen?» gir en bedre video enn bare «månen».',
        ),
        p('Står du fast? Klikk på et av eksemplene, eller trykk ', b('«🎲 Gi meg idéer»'), '.'),
      ),
      step(
        3,
        'Velg format, lengde og stemme',
        p(b('YouTube-video (16:9)'), ' er en vanlig liggende video. ', b('Shorts / TikTok (9:16)'), ' er en stående video for mobil, under ett minutt.'),
        p('Lengden velger du fra ', b('1 minutt'), ' til ', b('2 timer'), '. Videoer på 20 minutter eller mer får kapitler – se «Lange videoer» lenger ned.'),
        p('Velg også stemme (trykk ▶ for å høre den), hvor bildene skal lages, og hvordan undertekstene skal se ut.'),
      ),
      step(
        4,
        'Trykk «✨ Lag video automatisk»',
        p('StoryGen skriver manus, leser det inn, lager bilder, animasjon, musikk og undertekster. Anslått tid står under knappen.'),
        p('Vil du lese og endre teksten før stemme og bilder lages? Velg ', b('«📝 Lag manus først»'), ' i stedet.'),
      ),
      step(5, 'Last ned og legg ut', p('Når videoen er klar, trykker du ', b('«⬇️ Last ned video (MP4)»'), '. Under ser du hvordan du laster den opp til YouTube.')),
    ),
  );

  const during = section(
    '⏳',
    'Mens videoen lages',
    h(
      'ul',
      null,
      li('Øverst på prosjektsiden ser du hvor langt den har kommet: ', b('Manus → Stemme og bilder → Ferdig video'), '.'),
      li('Du kan trygt bytte side eller starte flere videoer. De lages etter tur, og alt lagres automatisk under ', b('«🎬 Mine videoer»'), '.'),
      li('Den første videoen etter at StoryGen er startet tar litt lenger tid, fordi skjermkortet først må laste inn bildemodellen.'),
      li(
        'Står det ',
        b('«Venter på tur hos gratis AI»'),
        '? Det er helt normalt. Den gratis tekst-AI-en svarer omtrent én gang per 45 sekunder, og StoryGen venter selv.',
      ),
    ),
  );

  const long = section(
    '📚',
    'Lange videoer',
    p('Under «📚 Lange videoer med kapitler» velger du ', b('20 min, 30 min, 45 min, 1 time, 1,5 time eller 2 timer'), '. Slik fungerer det:'),
    h(
      'ul',
      null,
      li(
        b('Manuset skrives kapittel for kapittel.'),
        ' Først lages en plan med 5–18 kapitler, så skrives ett kapittel om gangen. Den gratis tekst-AI-en svarer kort og bare ca. én gang per 45 sekunder, så den skriver hvert kapittel i noen mindre deler – manuset til en video på 2 timer tar da ca. 45 minutter. Med Claude går det raskere.',
      ),
      li(b('Kapitler i videoen og på YouTube.'), ' Hvert nytt kapittel får en tittel i bildet («CHAPTER 3»). Kapitlene med tidspunkter kommer automatisk nederst i beskrivelsen når du kopierer den, og da lager YouTube kapitler i videoen.'),
      li(b('Det tar tid.'), ' En video på 2 timer tar typisk rundt 2 timer å lage med lokal GPU: manus, stemme for flere hundre scener, et bilde per scene (ca. hvert 15. sekund) og rendering. Anslått tid står under knappen. Med gratis nett-bilder tar det mange timer.'),
      li(b('Ingenting går tapt.'), ' Stopper jobben (feil, avbrutt eller PC-en slått av), fortsetter den der den slapp når du trykker «↻ Prøv igjen» eller «✍️ Fortsett manuset». Ferdige kapitler, stemmer, bilder og videodeler beholdes.'),
      li(b('Stor fil.'), ' En video på 2 timer blir ca. 6–7 GB. Sørg for nok ledig plass på disken, og la opplastingen til YouTube få god tid.'),
      li(b('I Manus-fanen'), ' ligger scenene samlet per kapittel. Klikk på et kapittel for å åpne det, og endre kapitteltittelen øverst i kapitlet.'),
    ),
  );

  const edit = section(
    '✏️',
    'Endre videoen',
    p('Åpne videoen under «🎬 Mine videoer». Til høyre finner du fire faner:'),
    h(
      'ul',
      null,
      li(b('📝 Manus'), ' – endre teksten i hver scene, endre bildebeskrivelsen og lag et nytt bilde med ', b('«🎨 Nytt bilde»'), ', eller legg til og slett scener.'),
      li(b('🎨 Stil'), ' – fargetema, undertekster, animasjon, tittel i starten og «Abonner»-avslutning.'),
      li(b('🎙️ Stemme og musikk'), ' – bytt hovedstemme (▶ for å høre, ☆ for å bruke den i alle nye videoer) og tempo, og juster musikk og lydeffekter.'),
      li(b('▶️ YouTube'), ' – tittel, beskrivelse, tagger og miniatyrbilde, med kopier-knapper.'),
    ),
    h(
      'p',
      { class: 'mt' },
      'Etter endringer trykker du ',
      b('«🔄 Oppdater forhåndsvisning»'),
      ' for å se og høre dem – bare det som er endret, lages på nytt. Trykk så ',
      b('«🎬 Lag video på nytt»'),
      ' for å få en ny MP4.',
    ),
  );

  const youtube = section(
    '📤',
    'Last opp til YouTube',
    h(
      'ol',
      null,
      li('Last ned videoen (MP4) og miniatyrbildet fra prosjektsiden.'),
      li('Gå til ', link('https://studio.youtube.com', 'studio.youtube.com'), ' og logg inn. Trykk ', b('«Opprett»'), ' → ', b('«Last opp videoer»'), ' og velg MP4-filen.'),
      li('Åpne fanen ', b('▶️ YouTube'), ' i prosjektet, og kopier tittel og beskrivelse med ', b('«📋 Kopier»'), '-knappene.'),
      li('Last opp miniatyrbildet. Egne miniatyrbilder krever at YouTube-kontoen er bekreftet med telefonnummer.'),
      li('Videoer over 15 minutter krever også bekreftet konto. Det gjør du én gang på ', link('https://www.youtube.com/verify', 'youtube.com/verify'), '.'),
      li('Svar på om videoen er laget for barn.'),
      li(
        'Trykk ',
        b('«Vis mer»'),
        ': lim inn taggene, og svar ',
        b('«Ja»'),
        ' på spørsmålet om endret eller syntetisk innhold hvis videoen har realistiske KI-bilder av ekte personer, steder eller hendelser.',
      ),
      li('Valgfritt: last opp .srt-filen under ', b('«Undertekster»'), ', så blir teksten søkbar.'),
      li('Velg synlighet – ', b('Offentlig'), ', ', b('Ikke oppført'), ' eller ', b('Privat'), ' – og trykk ', b('«Publiser»'), '.'),
    ),
    h('p', { class: 'mt muted' }, '📱 Videoer i 9:16-format blir automatisk til YouTube Shorts.'),
  );

  const tips = section(
    '💡',
    'Tips for gode videoer',
    h(
      'ul',
      null,
      li(b('Gi idéen en vri.'), ' «Hva om …?», «Hvorfor …?» og «Den sanne historien om …» gir mer spennende manus enn ett enkelt ord.'),
      li(b('Bruk «Ekstra ønsker til manuset»'), ' for tone og vinkling, for eksempel «morsom tone», «nevn Norge» eller «avslutt med et spørsmål til seerne».'),
      li(b('Sjekk faktaene'), ' i History, Science og Biography før du publiserer. AI kan ta feil, særlig med årstall og navn.'),
      li(b('Gi kanalen ditt eget preg.'), ' YouTube kan nekte inntjening på masseproduserte videoer, så rediger manuset og velg bildene med omhu.'),
      li(b('Shorts'), ' fungerer best med en sterk første setning og ett tydelig poeng.'),
      li(b('Enda bedre manus:'), ' koble til Claude under «⚙️ Innstillinger». Uten Claude brukes en gratis tekst-AI.'),
      li(
        b('Bilder med ditt eget skjermkort:'),
        ' under «⚙️ Innstillinger» → «Bildekilde» velger du «Lokal GPU». Da lages alle bildene på skjermkortet ditt, aldri med nett-AI. Du kan likevel velge en annen kilde for én enkelt video på «✨ Ny video».',
      ),
      li(
        b('Dybde (3D-effekt):'),
        ' med lokal GPU lages det også et dybdekart for hvert bilde. Når kameraet beveger seg, glir forgrunn og bakgrunn hver for seg, så bildene får dybde som et ekte kameraopptak. Styrken justeres under «🎨 Stil» → «Dybde (3D-effekt)» (0 = av). Eldre prosjekter får effekten når du trykker «🔄 Oppdater forhåndsvisning».',
      ),
      li(
        b('3D-verden (low-poly):'),
        ' velg «3D-verden (low-poly)» under «Animasjonsstil». Hele videoen animeres i 3D, uten bilder: en figur forteller, og tingene det snakkes om dukker opp på riktig ord. På hver scene i «📝 Manus» velger du sted, tid på døgnet, humør og handling, og opptil tre ting med «På ordet» (når det skjer) og «Hva skjer» (eksploderer, deles i to, snurrer, fryser til is …). Står feltene på «Auto», velger StoryGen ut fra teksten. Figuren, kostymet og stemmen bytter du under «🎨 Stil» → «🦊 Figurer».',
      ),
      li(
        b('Historie med flere stemmer:'),
        ' velg «🎭 Historie der figurene snakker sammen» under «Animasjonsstil». Figurene snakker med hverandre med hver sin stemme, og fortelleren fyller bare inn. I «📝 Manus» ser du hver replikk og kan bytte hvem som sier den, hva de sier og hvordan de ser ut. En vanlig scene gjør du om med «🎭 Gjør om til replikker». Velg handlingen «Slåss» med to figurer for en duell, og bestem trekkene og vinneren under.',
      ),
      li(
        b('Tegnefilm med snakkende figur:'),
        ' velg «✏️ Tegnefilm med snakkende figur» under «Animasjonsstil» på «✨ Ny video» (eller under «🎨 Stil» i et prosjekt). Da får videoen tegnede figurer som forteller, gestikulerer, går og slåss foran enkle tegnede bakgrunner – i 24 bilder i sekundet, med munnen i takt med stemmen. Figurene endrer du under «🎨 Stil» → «🧑‍🎨 Figurer», og hvem som er med i hver scene, humøret, hva de gjør og hvilken ting som står der (bål, bord, trone, stein, kasser, talerstol), velger du på hver scene i «📝 Manus». I slåsskamper angriper de på tur, med treff, blokkeringer og tegneserieord som «POW!». Figurene reagerer også på ordene i fortellingen: et utropstegn på «suddenly», damp ut av ørene på «furious», og et hopp på «jumped». Ved bordet slår de i bordplaten på utrop, ved bålet varmer de hendene, og på tronen sitter de. Bakgrunnen lever også: skyskygger, fugler, regn, snø, røyk, trafikk og lyn i samme tegnestil – en bil kjører forbi akkurat når bilen høres. Hva som er med, velges automatisk, men kan endres under «🌤️ Liv i bakgrunnen» på hver scene. Med lokal GPU får bakgrunnen også svak 3D-dybde.',
      ),
      li(
        b('Stemningslyd og lydeffekter:'),
        ' med lyd-AI-en på skjermkortet får hver scene lyden av stedet (trafikk, vind, folkemengde …) og korte lydeffekter som starter på riktig ord i fortellingen. AI-en velger lydene selv, men du kan endre dem under «🔊 Lyd» på hver scene i «📝 Manus» (beskrivelsene skrives på engelsk). Av/på og volum finner du under «🎙️ Stemme og musikk» → «🔊 Stemningslyd».',
      ),
      li(
        b('Lydstyrke i forhåndsvisningen:'),
        ' dra glidebryteren ved siden av høyttaleren, eller bruk musehjulet over den. M slår lyden av og på. Det endrer bare avspillingen – ikke lyden i den ferdige videoen.',
      ),
    ),
  );

  const help = section(
    '🛟',
    'Hvis noe går galt',
    h(
      'div',
      { class: 'g-faq' },
      faq(
        'Det står «Venter på tur hos gratis AI»',
        p(
          'Det er normalt. Uten nøkkel svarer den gratis nett-AI-en omtrent én gang per 45 sekunder, og StoryGen venter selv med nedtelling. En gratis nøkkel fra ',
          link('https://enter.pollinations.ai', 'enter.pollinations.ai'),
          ' (legges inn under Innstillinger) fjerner ventetiden.',
        ),
      ),
      faq('Det står «Dette er bare en enkel mal-tekst»', p('Tekst-AI-en svarte ikke da manuset ble laget. Vent et minutt og trykk «✍️ Skriv manus på nytt».')),
      faq(
        'Én scene har en annen stemme',
        p('Den valgte stemmen svarte ikke, så en reservestemme ble brukt. Trykk «🔄 Oppdater forhåndsvisning» litt senere – da lages bare de scenene på nytt.'),
      ),
      faq('Et bilde passer ikke', p('Gå til fanen «📝 Manus», endre gjerne bildebeskrivelsen, og trykk «🎨 Nytt bilde» på scenen. Trykk så «🎬 Lag video på nytt».')),
      faq(
        'En lang video stoppet midt i',
        p('Trykk «↻ Prøv igjen» på prosjektsiden (eller «✍️ Fortsett manuset» hvis manuset ikke ble ferdig). Det som allerede er laget – kapitler, stemmer, bilder og ferdige videodeler – brukes om igjen, så jobben fortsetter der den stoppet.'),
      ),
      faq(
        'Det står «Ikke nok ledig plass på disken»',
        p('Lange videoer trenger mye plass mens de lages (en video på 2 timer opptil ca. 15 GB en kort stund, og ca. 7 GB når den er ferdig). Slett gamle prosjekter under «🎬 Mine videoer» eller frigjør plass på annen måte, og prøv igjen.'),
      ),
      faq('Det står «Server frakoblet»', p('StoryGen-vinduet er lukket. Dobbeltklikk på ', b('start.bat'), ' i StoryGen-mappen for å starte igjen.')),
      faq('Hvor ligger filene?', p('I mappen ', h('code', null, 'data\\projects'), ' inne i StoryGen-mappen. Trykk «📂 Mappe» på et prosjekt for å åpne den direkte.')),
      faq('Hvordan stopper jeg StoryGen?', p('Lukk det svarte vinduet som heter «StoryGen Studio», eller trykk Ctrl+C i det. Videoene dine blir liggende.')),
    ),
  );

  const keys = section(
    '⌨️',
    'Hurtigtaster',
    h(
      'div',
      { class: 'g-keys' },
      h('span', null, h('kbd', null, 'Ctrl'), ' + ', h('kbd', null, 'Enter')),
      h('span', null, 'i idéfeltet: lag video automatisk'),
      h('kbd', null, 'Mellomrom'),
      h('span', null, 'på prosjektsiden: spill av / pause'),
      h('span', null, h('kbd', null, '←'), ' ', h('kbd', null, '→'), ' ', h('kbd', null, 'Esc')),
      h('span', null, 'i omvisningen: forrige / neste / avslutt'),
    ),
  );

  const toc = h(
    'div',
    { class: 'chips toc' },
    ...sections.map(([title, el]) => h('button', { type: 'button', class: 'chip', onClick: () => el.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, title)),
  );

  root.append(
    h(
      'div',
      { class: 'guide' },
      h('h1', null, '📖 Veiledning'),
      h('p', { class: 'lead' }, 'Slik går du fra idé til ferdig video på YouTube. Ta gjerne omvisningen først – den viser deg rundt på under ett minutt.'),
      h(
        'div',
        { class: 'row mt' },
        h(
          'button',
          {
            type: 'button',
            class: 'btn primary',
            onClick: () => {
              resetTours();
              navigate('/');
            },
          },
          '🧭 Start omvisningen',
        ),
        h('a', { class: 'btn', href: '/', 'data-link': true }, '✨ Lag en video nå'),
      ),
      toc,
      start,
      during,
      long,
      edit,
      youtube,
      tips,
      help,
      keys,
    ),
  );
}
