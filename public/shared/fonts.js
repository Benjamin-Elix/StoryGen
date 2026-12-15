// Skrifttyper som brukes i videoene. Samme filer lastes i nettleseren (forhåndsvisning)
// og på serveren (@napi-rs/canvas), så tekst ser lik ut begge steder.
// Alle er fra Google Fonts (SIL Open Font License).

export const FONTS = [
  { family: 'SG Montserrat', file: 'Montserrat-800.ttf' },
  { family: 'SG Montserrat Black', file: 'Montserrat-900.ttf' },
  { family: 'SG Inter', file: 'Inter-400.ttf' },
  { family: 'SG Inter Semi', file: 'Inter-600.ttf' },
  { family: 'SG Inter Heavy', file: 'Inter-800.ttf' },
  { family: 'SG Bebas', file: 'BebasNeue-400.ttf' },
  { family: 'SG Cinzel', file: 'Cinzel-700.ttf' },
  { family: 'SG Orbitron', file: 'Orbitron-800.ttf' },
  { family: 'SG Creepster', file: 'Creepster-400.ttf' },
  { family: 'SG Playfair', file: 'PlayfairDisplay-700.ttf' },
  { family: 'SG Luckiest', file: 'LuckiestGuy-400.ttf' },
  { family: 'SG Oswald', file: 'Oswald-700.ttf' },
];

// Fallback-kjede (emoji/spesialtegn faller tilbake på systemfonter).
export function fontStack(family) {
  return `"${family}", "SG Inter Heavy", "Segoe UI", Arial, sans-serif`;
}
