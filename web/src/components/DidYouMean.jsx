"use client";

import React, { useEffect, useState } from "react";
import { suggestWords } from "../api.js";

// Suggestions for a searched word that looks misspelled, [] if it looks fine. Only
// a hint: the search itself always runs with what was typed.
export function useSuggestions(word, lang) {
  const [found, setFound] = useState({ word: "", list: [] });
  useEffect(() => {
    if (!word || /\s/.test(word)) return undefined;
    let stale = false;
    suggestWords([word], lang)
      .then((all) => !stale && setFound({ word, list: all[word] || [] }))
      .catch(() => {}); // no hint then
    return () => {
      stale = true;
    };
  }, [word, lang]);
  return found.word === word ? found.list : [];
}

export const suggestionText = (list) => (list.length ? `Meintest du ${list.map((w) => `„${w}“`).join(" oder ")}?` : "");

export default function DidYouMean({ suggestions, lang, onPick }) {
  if (suggestions.length === 0) return null;
  return (
    <p className="did-you-mean">
      Meintest du{" "}
      {suggestions.map((w, i) => (
        <React.Fragment key={w}>
          {i > 0 && (i === suggestions.length - 1 ? " oder " : ", ")}
          <button type="button" lang={lang} onClick={() => onPick(w)}>
            {w}
          </button>
        </React.Fragment>
      ))}
      ?
    </p>
  );
}
