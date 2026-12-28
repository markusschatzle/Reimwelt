"use client";

import React, { useEffect, useState } from "react";

import { fetchSynonyms, searchRhymes } from "../api.js";
import { insertableWords } from "../utils.js";
import ThesaurusCredit from "./ThesaurusCredit.jsx";

const SHOWN = 6;
const cache = new Map(); // "rhymes:de:Mond" → words

const LOADERS = {
  rhymes: (word, lang) =>
    searchRhymes({
      word,
      source_lang: lang,
      target_langs: [lang],
      sort_mode: "balanced",
      limit: 60,
      verse: true,
    }).then((d) => insertableWords(d.results || []).map((r) => r.word)),
  synonyms: async (word, lang) => {
    if (lang !== "de") return [];
    const d = await fetchSynonyms(word);
    // A base form can't replace an inflected word without rewriting it.
    return d.inflected ? [] : [...new Set(d.groups.flatMap((g) => g.words.map((w) => w.word)))];
  },
};

// null while loading, false if it failed
function useWords(kind, word, lang) {
  const key = `${kind}:${lang}:${word}`;
  const [words, setWords] = useState(() => cache.get(key) || null);
  useEffect(() => {
    if (cache.has(key)) return undefined;
    let stale = false;
    LOADERS[kind](word, lang)
      .then((found) => {
        cache.set(key, found);
        if (!stale) setWords(found);
      })
      .catch(() => !stale && setWords(false));
    return () => {
      stale = true;
    };
  }, [kind, key, word, lang]);
  return words;
}

function Row({ title, hint, words, onPick, onAll, allLabel }) {
  return (
    <div className="word-popup-row">
      <p className="word-popup-title">
        {title} <span>{hint}</span>
      </p>
      <div className="word-popup-words">
        {words.slice(0, SHOWN).map((w) => (
          <button key={w} type="button" onClick={() => onPick(w)}>
            {w}
          </button>
        ))}
        <button type="button" className="is-all" onClick={onAll}>
          {allLabel}
        </button>
      </div>
    </div>
  );
}

// Quick rhymes and synonyms for the word under the mouse. Always opens below the
// word, the stress marks are above it.
export default function WordPopup({ word, lang, left, top, onRhyme, onSynonym, onAllRhymes, onAllSynonyms, ...hover }) {
  const rhymes = useWords("rhymes", word, lang);
  const synonyms = useWords("synonyms", word, lang);
  const hint = rhymes === null ? "suche …" : rhymes === false ? "gerade nicht erreichbar" : "nichts gefunden";

  return (
    <div
      className="word-popup"
      style={{ left, top }}
      role="group"
      aria-label={`Vorschläge für ${word}`}
      onMouseDown={(e) => e.preventDefault()} // keep the caret where it is
      {...hover}
    >
      <Row
        title="Reime"
        hint={rhymes?.length ? "am Cursor einsetzen" : hint}
        words={rhymes || []}
        onPick={onRhyme}
        onAll={onAllRhymes}
        allLabel="Suche öffnen"
      />
      {synonyms?.length > 0 && (
        <>
          <Row
            title="Synonyme"
            hint="Wort ersetzen"
            words={synonyms}
            onPick={onSynonym}
            onAll={onAllSynonyms}
            allLabel="Alle zeigen"
          />
          <ThesaurusCredit />
        </>
      )}
    </div>
  );
}
