"use client";

import { useCallback, useEffect, useState } from "react";

import { suggestWords } from "./api.js";
import { wordsOf } from "./poem.js";

const DELAY = 500;
const BATCH = 40;
const LANGS = ["de", "en"];

// Words of the poem that look misspelled. Returns typoOf(token): suggestions, or
// null if the word is fine, unchecked or on the `ignored` list. The word being
// typed (`typing`) is only checked once the caret has left it.
export function useSpelling({ text, typing, lang, enabled, ignored }) {
  const [checked, setChecked] = useState({}); // "de:Zeitt" → ["Zeit"]
  const active = enabled && LANGS.includes(lang);

  useEffect(() => {
    if (!active) return undefined;
    const fresh = [...new Set(wordsOf(text))]
      .filter((w) => w !== typing && w.length > 3 && !/['’]/.test(w) && !checked[`${lang}:${w}`])
      .slice(0, BATCH);
    if (fresh.length === 0) return undefined;
    let stale = false;
    const t = setTimeout(() => {
      suggestWords(fresh, lang)
        .then((found) => {
          if (stale) return;
          setChecked((all) => ({ ...all, ...Object.fromEntries(fresh.map((w) => [`${lang}:${w}`, found[w] || []])) }));
        })
        .catch(() => {}); // the next edit tries again
    }, DELAY);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [active, text, typing, lang, checked]);

  return useCallback(
    (token) => {
      if (!active || !token || token.gap || ignored.includes(token.text.toLowerCase())) return null;
      const found = checked[`${lang}:${token.text}`];
      if (!found?.length) return null;
      // At the start of a verse "Vieleicht" stays capitalised.
      const raise = /^\p{Lu}/u.test(token.text);
      return found.map((w) => (raise ? w[0].toUpperCase() + w.slice(1) : w));
    },
    [active, checked, ignored, lang],
  );
}
