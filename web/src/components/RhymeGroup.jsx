"use client";

import React from "react";
import WordList from "./WordList.jsx";

const TEXT = {
  compounds: {
    de: ["Zusammensetzungen", (word) => `Enthalten „${word}“ selbst.`],
    en: ["Compounds", (word) => `These contain “${word}” itself.`],
  },
  near: {
    de: ["Unreine Reime", () => "Klingen ähnlich, reimen sich aber nicht genau."],
    en: ["Near rhymes", () => "These sound similar but don’t rhyme exactly."],
  },
  endings: {
    de: ["Gleiche Endung", () => "Enden gleich, werden aber auf einer anderen Silbe betont."],
    en: ["Same ending", () => "These end the same but are stressed on another syllable."],
  },
};

const titleOf = (kind, lang) => TEXT[kind][lang === "en" ? "en" : "de"][0];

// Links above the pure rhymes that jump to the groups below them.
// `counts` is [[kind, count], …] in page order; empty groups get no link.
export function RhymeGroupLinks({ counts, lang = "de" }) {
  const shown = counts.filter(([, count]) => count > 0);
  if (!shown.length) return null;
  return (
    <nav className="rhyme-group-links" aria-label={lang === "en" ? "More groups" : "Weitere Gruppen"}>
      {shown.map(([kind, count]) => (
        <a key={kind} href={`#rhyme-group-${kind}`}>
          {titleOf(kind, lang)} <span>{count}</span>
        </a>
      ))}
    </nav>
  );
}

// Everything that isn't a pure rhyme gets a list of its own below the pure ones,
// never mixed in: `endings`, then `compounds`, then `near`.
// `children` are the word chips; renders nothing without them.
export default function RhymeGroup({ kind, count, word = "", lang = "de", className = "results-grid", children }) {
  if (!count) return null;
  const [title, hint] = TEXT[kind][lang === "en" ? "en" : "de"];
  const id = `rhyme-group-${kind}`;
  return (
    <section className="rhyme-group" data-kind={kind} aria-labelledby={id}>
      <h2 className="rhyme-group-title" id={id}>
        {title} <span>{count}</span>
      </h2>
      <p className="rhyme-group-hint">{hint(word)}</p>
      <WordList className={className} labelledBy={id}>{children}</WordList>
    </section>
  );
}
