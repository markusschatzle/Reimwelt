import { notFound } from "next/navigation";
import {
  isLocale,
  resolveSection,
  ROUTE_SEGMENTS,
  ENDING_SEGMENTS,
  WRITE_SEGMENTS,
  LOCALES,
} from "../../../src/routes.js";
import ReimePage from "../../../src/views/ReimePage.jsx";
import EndungenPage from "../../../src/views/EndungenPage.jsx";
import DichtenPage from "../../../src/views/DichtenPage.jsx";

const SEGMENTS = {
  rhymes: ROUTE_SEGMENTS,
  endings: ENDING_SEGMENTS,
  write: WRITE_SEGMENTS,
};

// Prebuild the tool landings (rhymes, endings, poem editor) for each language.
export function generateStaticParams({ params }) {
  const lang = params?.lang;
  if (!lang || !ROUTE_SEGMENTS[lang]) return [];
  return Object.values(SEGMENTS).map((map) => ({ section: map[lang] }));
}

const COPY = {
  rhymes: {
    de: {
      title: "Reimmaschine & Reimlexikon – Reime finden",
      description:
        "Kostenlose Reimmaschine: Gib ein Wort ein und finde sofort phonetisch passende Reime. Reimlexikon mit Lautschrift, Metrum und Häufigkeit – für Lyrik, Rap und Gedichte.",
    },
    en: {
      title: "Rhyme Finder – Rhyme Dictionary Online",
      description:
        "Free online rhyme finder: enter a word and instantly find phonetically matching rhymes with IPA, meter and frequency. Perfect for poetry, lyrics and songwriting.",
    },
  },
  endings: {
    de: {
      title: "Wörter nach Endung – Reimlexikon",
      description: "Finde alle deutschen Wörter mit einer bestimmten Endung – mit Reimen und Aussprache.",
    },
    en: {
      title: "Words by ending – Rhyme Dictionary",
      description: "Find all words sharing a given ending – with rhymes and pronunciation.",
    },
  },
  write: {
    de: {
      title: "Gedicht schreiben mit Silbenzähler und Reimhilfe",
      description:
        "Schreib Gedichte, Reime und Songtexte: Reimwelt zählt die Silben, erkennt Betonung, Versmaß und Reimschema und sucht dir das fehlende Reimwort. Mit Vorlagen für Haiku, Elfchen, Limerick und Sonett.",
    },
    en: {
      title: "Write a poem with syllable counter and rhyme finder",
      description:
        "Write poems, rhymes and lyrics: Reimwelt counts syllables, detects stress, meter and rhyme scheme, and finds the rhyme you are missing. With templates for haiku, limerick and sonnet.",
    },
  },
};

export function generateMetadata({ params }) {
  const { lang, section } = params;
  const resolved = isLocale(lang) ? resolveSection(lang, section) : null;
  if (!resolved) return {};
  const copy = COPY[resolved.type][lang] || COPY[resolved.type].de;

  // hreflang alternates make sense for the tool landings (same content, two
  // languages), unlike word pages which are language-specific.
  const languages = {};
  for (const l of LOCALES) {
    const seg = SEGMENTS[resolved.type][l];
    if (seg) languages[l] = `/${l}/${seg}`;
  }

  return {
    title: copy.title,
    description: copy.description,
    alternates: { canonical: `/${lang}/${section}`, languages },
    robots: { index: true, follow: true },
  };
}

export default function SectionPage({ params }) {
  const { lang, section } = params;
  if (!isLocale(lang)) notFound();
  const resolved = resolveSection(lang, section);
  if (!resolved) notFound();

  if (resolved.type === "rhymes") {
    return (
      <>
        <h1 className="sr-only">Reime finden</h1>
        <ReimePage lang={lang} />
      </>
    );
  }
  if (resolved.type === "write") return <DichtenPage lang={lang} />;
  return (
    <>
      <h1 className="sr-only">Wörter mit einer Endung finden</h1>
      <EndungenPage lang={lang} />
    </>
  );
}
