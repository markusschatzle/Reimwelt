// ---------------------------------------------------------------------------
// Fixed poem forms: shared by the editor (outline) and the Wissenswelt article.
//
// A line is either { p } (stress pattern, 1 = stressed, 0 = unstressed),
// { n } (syllable count only) or { w } (word count). `r` is the rhyme letter.
// ---------------------------------------------------------------------------

const J11 = "01010101010"; // fünfhebiger Jambus, weibliche Endung
const J10 = "0101010101"; //  fünfhebiger Jambus, männliche Endung

const lines = (letters, patternFor) =>
  [...letters].map((r) => ({ r, p: patternFor(r) }));

export const POEM_FORMS = [
  {
    id: "haiku",
    name: "Haiku",
    short: "Drei Verse mit 5, 7 und 5 Silben, ohne Reim.",
    stanzas: [[{ n: 5 }, { n: 7 }, { n: 5 }]],
  },
  {
    id: "tanka",
    name: "Tanka",
    short: "Fünf Verse mit 5, 7, 5, 7 und 7 Silben, ohne Reim.",
    stanzas: [[{ n: 5 }, { n: 7 }, { n: 5 }, { n: 7 }, { n: 7 }]],
  },
  {
    id: "elfchen",
    name: "Elfchen",
    short: "Elf Wörter, verteilt auf fünf Verse: 1, 2, 3, 4 und wieder 1.",
    stanzas: [[{ w: 1 }, { w: 2 }, { w: 3 }, { w: 4 }, { w: 1 }]],
  },
  {
    id: "limerick",
    name: "Limerick",
    short: "Fünf Verse im Reimschema aabba, die mittleren zwei sind kürzer.",
    stanzas: [lines("aabba", (r) => (r === "a" ? "010010010" : "01001"))],
  },
  {
    id: "volkslied",
    name: "Volksliedstrophe",
    short: "Vier Verse im dreihebigen Jambus, Kreuzreim, 7 und 6 Silben im Wechsel.",
    stanzas: [lines("abab", (r) => (r === "a" ? "0101010" : "010101"))],
  },
  {
    id: "stanze",
    name: "Stanze",
    short: "Acht Verse im fünfhebigen Jambus: dreimal Kreuzreim, dann ein Paarreim.",
    stanzas: [lines("abababcc", (r) => (r === "b" ? J10 : J11))],
  },
  {
    id: "sonett",
    name: "Sonett",
    short: "Vierzehn Verse im fünfhebigen Jambus: zwei Quartette, zwei Terzette.",
    stanzas: [
      lines("abba", () => J11),
      lines("abba", () => J11),
      lines("cdc", () => J11),
      lines("dcd", () => J11),
    ],
  },
];

export function findForm(id) {
  return POEM_FORMS.find((f) => f.id === id) || null;
}
