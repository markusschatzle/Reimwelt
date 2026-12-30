"use client";

import React, { useEffect, useRef, useState } from "react";

import { fetchSynonyms } from "../api.js";
import ThesaurusCredit from "./ThesaurusCredit.jsx";
import WordChip from "./WordChip.jsx";
import WordList from "./WordList.jsx";

// Synonyms for one word of the poem, grouped by meaning. `target` is
// { word, syllables }. Mount it with a new `key` per word.
export default function SynonymFinder({ target, onInsert, onClose }) {
  const { word, syllables } = target;
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [sameOnly, setSameOnly] = useState(false);
  const titleRef = useRef(null);

  useEffect(() => titleRef.current?.focus({ preventScroll: true }), []);

  useEffect(() => {
    let stale = false;
    fetchSynonyms(word)
      .then((d) => !stale && setData(d))
      .catch(() => !stale && setError(true));
    return () => {
      stale = true;
    };
  }, [word]);

  useEffect(() => {
    function onKey(e) {
      if (e.key === "Escape" && !e.defaultPrevented) onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  // "Schön" at the start of a verse is still the adjective "schön".
  const raise = data?.matched && /^\p{Lu}/u.test(word) && /^\p{Ll}/u.test(data.matched);
  const groups = (data?.groups || [])
    .map((g) => g.words.filter((w) => !sameOnly || w.syllables === syllables))
    .filter((words) => words.length > 0);

  return (
    <aside className="finder" aria-label={`Synonyme für ${word}`}>
      <div className="finder-head">
        <div>
          <h2 className="finder-title" ref={titleRef} tabIndex={-1}>Synonyme für „{word}“</h2>
          {data?.inflected && (
            <p className="finder-need">
              Grundform „{data.matched}“. Auch die Synonyme stehen in der Grundform.
            </p>
          )}
        </div>
        <button type="button" className="detail-close-btn" onClick={onClose} aria-label="Synonyme schließen">
          ✕
        </button>
      </div>
      <div className="finder-filters">
        <label className="finder-check">
          <input type="checkbox" checked={sameOnly} onChange={(e) => setSameOnly(e.target.checked)} />
          Nur Wörter mit {syllables === 1 ? "1 Silbe" : `${syllables} Silben`}, wie jetzt
        </label>
      </div>
      <p className="sr-only" role="status">
        {data ? `${groups.flat().length || "Keine"} Synonyme für „${word}“` : error ? "" : "Suche läuft …"}
      </p>
      <div className="finder-results">
        {error && <p className="finder-note" role="alert">Die Suche hat nicht geklappt. Versuch es gleich noch mal.</p>}
        {data && groups.length === 0 && (
          <p className="finder-note">
            {data.groups.length > 0
              ? "Kein Synonym mit dieser Silbenzahl."
              : `Für „${word}“ sind keine Synonyme bekannt.`}
          </p>
        )}
        {groups.map((words, i) => (
          <WordList key={i} className="synonym-group" label={`Bedeutung ${i + 1}`}>
            {words.map((w) => {
              const shown = raise ? w.word[0].toUpperCase() + w.word.slice(1) : w.word;
              return (
                <WordChip
                  key={w.word}
                  result={{ word: shown }}
                  note={w.levels.join(", ")}
                  index={0}
                  onInsert={onInsert}
                />
              );
            })}
          </WordList>
        ))}
        {groups.length > 0 && <ThesaurusCredit />}
      </div>
    </aside>
  );
}
