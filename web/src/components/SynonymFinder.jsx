"use client";

import React, { useEffect, useState } from "react";

import { fetchSynonyms } from "../api.js";
import ThesaurusCredit from "./ThesaurusCredit.jsx";
import WordChip from "./WordChip.jsx";

// Synonyms for one word of the poem, grouped by meaning. `target` is
// { word, syllables }. Mount it with a new `key` per word.
export default function SynonymFinder({ target, onInsert, onClose }) {
  const { word, syllables } = target;
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [sameOnly, setSameOnly] = useState(false);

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
      if (e.key === "Escape") onClose();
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
          <h2 className="finder-title">Synonyme für „{word}“</h2>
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
      <div className="finder-results" aria-live="polite">
        {error && <p className="finder-note">Die Suche hat nicht geklappt. Versuch es gleich noch mal.</p>}
        {data && groups.length === 0 && (
          <p className="finder-note">
            {data.groups.length > 0
              ? "Kein Synonym mit dieser Silbenzahl."
              : `Für „${word}“ sind keine Synonyme bekannt.`}
          </p>
        )}
        {groups.map((words, i) => (
          <div key={i} className="synonym-group">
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
          </div>
        ))}
        {groups.length > 0 && <ThesaurusCredit />}
      </div>
    </aside>
  );
}
