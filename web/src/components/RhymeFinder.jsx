"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";

import { searchRhymes, fetchWordDetail } from "../api.js";
import { LANGS } from "../constants.js";
import { insertableWords } from "../utils.js";
import { focusUnlessTouch } from "../focus.js";
import { fitsSlots } from "../poem.js";
import FilterBar from "./FilterBar.jsx";
import LangDropdown from "./LangDropdown.jsx";
import Pill from "./Pill.jsx";
import WordChip from "./WordChip.jsx";
import WordList from "./WordList.jsx";
import DidYouMean, { suggestionText, useSuggestions } from "./DidYouMean.jsx";
import RhymeGroup from "./RhymeGroup.jsx";
import SkeletonGrid from "./SkeletonGrid.jsx";
import WordDetailPanel from "./WordDetailPanel.jsx";
import { MeterDots } from "../views/wissenswelt/_widgets.jsx";

// One word rarely fills more open syllables than this, so no preset then.
const MAX_PRESET = 5;
// All rhymes at once, so the filter counts are right.
const LIMIT = 3000;
const SHOWN = 150;

// Same buckets as the main search: 6 means "6 or more".
const bucket = (r) => Math.min(r.syllable_count || 0, 6);

// Words from `endings` are stressed elsewhere than the verse by definition, so
// the check would drop the whole group.
const fits = (r, slots) => r.group === "endings" || fitsSlots(r.stress_pattern, slots);

function countBy(list, key) {
  const counts = {};
  for (const r of list) {
    const k = key(r);
    if (k) counts[k] = (counts[k] || 0) + 1;
  }
  return counts;
}

// The rhyme search inside the poem editor. `target` describes the spot:
// { line, missing, slots, partners: { sure, words } }. `line` is null for a free
// search. Mount it with a new `key` per spot.
export default function RhymeFinder({ target, lang, onInsert, onClose }) {
  const { line, missing, slots, partners } = target;
  const first = partners.sure ? partners.words[0] : "";
  const hasRhythm = /[01]/.test(slots);

  const [draft, setDraft] = useState(first);
  const [word, setWord] = useState(first);
  const [sourceLang, setSourceLang] = useState(lang);
  const [targetLang, setTargetLang] = useState(lang);
  const [fitOnly, setFitOnly] = useState(hasRhythm);
  const [syllables, setSyllables] = useState(null);
  const [meter, setMeter] = useState(null);
  const [pos, setPos] = useState(null);
  const [results, setResults] = useState(null);
  const [error, setError] = useState(false);
  const [detail, setDetail] = useState({ word: null, data: null, loading: false });
  const chosen = useRef(false); // the user picked a syllable count
  const inputRef = useRef(null);
  const titleRef = useRef(null);
  const suggestions = useSuggestions(word, sourceLang);

  useEffect(() => {
    (first ? titleRef : inputRef).current?.focus({ preventScroll: true });
  }, [first]);

  useEffect(() => {
    function onKey(e) {
      if (e.key === "Escape" && !e.defaultPrevented && !detail.word) onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, detail.word]);

  useEffect(() => {
    setResults(null);
    setError(false);
    setMeter(null);
    setPos(null);
    if (!word) return undefined;
    let stale = false;
    searchRhymes({
      word,
      source_lang: sourceLang,
      target_langs: [targetLang],
      sort_mode: "balanced",
      limit: LIMIT,
      verse: true,
    })
      .then((data) => {
        if (stale) return;
        const found = insertableWords(data.results || []);
        // A word appears once, in the best group it belongs to.
        const all = [...found];
        for (const group of ["compounds", "near", "endings"]) {
          const seen = new Set(all.map((r) => r.word.toLowerCase()));
          const words = insertableWords(data[group] || []).filter((r) => !seen.has(r.word.toLowerCase()));
          all.push(...words.map((r) => ({ ...r, group })));
        }
        // Preset exactly what is missing, or nothing if no word has that length.
        if (!chosen.current) {
          const match = missing > 0 && missing <= MAX_PRESET && all.some((r) => bucket(r) === missing && fits(r, slots));
          setSyllables(match ? missing : null);
        }
        setResults(all);
      })
      .catch(() => !stale && setError(true));
    return () => {
      stale = true;
    };
  }, [word, sourceLang, targetLang, missing, slots]);

  const pool = useMemo(
    () => (results || []).filter((r) => !fitOnly || fits(r, slots)),
    [results, fitOnly, slots],
  );
  const keep = {
    syllables: (r) => !syllables || bucket(r) === syllables,
    meter: (r) => !meter || r.meter === meter,
    pos: (r) => !pos || r.pos === pos,
  };
  const shown = pool.filter((r) => keep.syllables(r) && keep.meter(r) && keep.pos(r));
  const shownPure = shown.filter((r) => !r.group);
  const shownCompounds = shown.filter((r) => r.group === "compounds");
  const shownNear = shown.filter((r) => r.group === "near");
  const shownEndings = shown.filter((r) => r.group === "endings");
  // Each filter counts what it would show together with the others. Only the meter
  // ignores the syllable count: most meters exist for one length only, so choosing
  // one replaces it. A chosen value stays in the list even when nothing is left.
  const counts = {
    syllables: countBy(pool.filter((r) => keep.meter(r) && keep.pos(r)), bucket),
    meter: { ...(meter && { [meter]: 0 }), ...countBy(pool.filter(keep.pos), (r) => r.meter) },
    pos: { ...(pos && { [pos]: 0 }), ...countBy(pool.filter((r) => keep.syllables(r) && keep.meter(r)), (r) => r.pos) },
  };

  function search(next) {
    const w = next.trim();
    setDraft(w);
    setWord(w);
  }

  async function openDetail(result) {
    setDetail({ word: result, data: null, loading: true });
    const data = await fetchWordDetail(result.word, result.language).catch(() => null);
    setDetail((d) => (d.word === result ? { word: result, data, loading: false } : d));
  }

  const searching = Boolean(word) && results === null && !error;

  return (
    <>
      <aside className="finder" aria-label={line ? `Reimsuche für Vers ${line}` : "Reimsuche"}>
        <div className="finder-head">
          <div>
            <h2 className="finder-title" ref={titleRef} tabIndex={-1}>{line ? `Reim für Vers ${line}` : "Reime suchen"}</h2>
            {missing > 0 && (
              <p className="finder-need">
                {missing === 1 ? "Es fehlt 1 Silbe" : `Es fehlen ${missing} Silben`}
                {hasRhythm && missing <= 12 && <MeterDots pattern={slots} label="Offene Silben" />}
              </p>
            )}
          </div>
          <button type="button" className="detail-close-btn" onClick={onClose} aria-label="Reimsuche schließen">
            ✕
          </button>
        </div>

        <form
          className="finder-form"
          onSubmit={(e) => {
            e.preventDefault();
            search(draft);
          }}
        >
          <label className="finder-label" htmlFor="finder-word">
            Reimt sich auf
          </label>
          <input
            id="finder-word"
            ref={inputRef}
            className="finder-input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => draft.trim() !== word && search(draft)}
            placeholder="Wort eingeben …"
            autoComplete="off"
            spellCheck="false"
            enterKeyHint="search"
          />
          {partners.words.length > 0 && (
            <div className="finder-pills" role="group" aria-label="Reimwörter aus deinem Text">
              {partners.words.slice(0, 5).map((w) => (
                <Pill key={w} active={w === word} onClick={() => search(w)}>
                  {w}
                </Pill>
              ))}
            </div>
          )}
          <div className="lang-row finder-langs">
            <LangDropdown langs={LANGS} value={sourceLang} onChange={setSourceLang} label="Quellsprache" />
            <span className="lang-arrow" aria-hidden="true">
              →
            </span>
            <LangDropdown langs={LANGS} value={targetLang} onChange={setTargetLang} label="Zielsprache" />
          </div>
        </form>

        {results && results.length > 0 && (
          <div className="finder-filters">
            <FilterBar
              syllableCount={syllables}
              syllableCounts={counts.syllables}
              onSyllableCount={(n) => {
                chosen.current = true;
                setSyllables(n);
              }}
              meterFilter={meter}
              meterCounts={counts.meter}
              onMeterFilter={(m) => {
                setMeter(m);
                if (m && !pool.some((r) => r.meter === m && keep.syllables(r) && keep.pos(r))) setSyllables(null);
              }}
              posFilter={pos}
              posCounts={counts.pos}
              onPosFilter={setPos}
            />
            {hasRhythm && (
              <label className="finder-check">
                <input type="checkbox" checked={fitOnly} onChange={(e) => setFitOnly(e.target.checked)} />
                Nur Wörter, deren Betonung in den Vers passt
                {results.some((r) => r.group === "endings") && " (außer „Gleiche Endung“)"}
              </label>
            )}
          </div>
        )}

        <p className="sr-only" role="status">
          {searching
            ? "Suche läuft …"
            : results
              ? `${shown.length || "Keine"} passende Wörter zu „${word}“. ${suggestionText(suggestions)}`
              : ""}
        </p>
        <div className="finder-results">
          <DidYouMean
            suggestions={suggestions}
            lang={sourceLang}
            onPick={(w) => {
              focusUnlessTouch(".finder-input");
              search(w);
            }}
          />
          {error && <p className="finder-note" role="alert">Die Suche hat nicht geklappt. Versuch es gleich noch mal.</p>}
          {searching && <SkeletonGrid />}
          {!word && (
            <p className="finder-note">
              {partners.words.length > 0
                ? "Wähl oben ein Wort aus deinem Text oder gib ein eigenes ein."
                : "Gib ein Wort ein, zu dem du einen Reim suchst."}
            </p>
          )}
          {results && shown.length === 0 && (
            <p className="finder-note">
              {results.length === 0
                ? `Kein Reim auf „${word}“ gefunden.`
                : `Kein Reim auf „${word}“ passt zu allen Filtern. Nimm einen heraus.`}
            </p>
          )}
          {shownPure.length === 0 && shown.length > 0 && (
            <p className="finder-note">Kein reiner Reim auf „{word}“ gefunden.</p>
          )}
          {shownPure.length > 0 && (
            <WordList className="finder-grid" label="Reine Reime">
              {shownPure.slice(0, SHOWN).map((r, i) => (
                <WordChip
                  key={`${r.word}-${i}`}
                  result={r}
                  index={Math.min(i, 12)}
                  onDetailClick={openDetail}
                  onInsert={onInsert}
                />
              ))}
            </WordList>
          )}
          <RhymeGroup kind="endings" count={shownEndings.length} className="finder-grid">
            {shownEndings.map((r, i) => (
              <WordChip
                key={`ending-${r.word}-${i}`}
                result={r}
                index={Math.min(i, 12)}
                onDetailClick={openDetail}
                onInsert={onInsert}
              />
            ))}
          </RhymeGroup>
          <RhymeGroup kind="compounds" count={shownCompounds.length} word={word} className="finder-grid">
            {shownCompounds.map((r, i) => (
              <WordChip
                key={`compound-${r.word}-${i}`}
                result={r}
                index={Math.min(i, 12)}
                onDetailClick={openDetail}
                onInsert={onInsert}
              />
            ))}
          </RhymeGroup>
          <RhymeGroup kind="near" count={shownNear.length} className="finder-grid">
            {shownNear.map((r, i) => (
              <WordChip
                key={`near-${r.word}-${i}`}
                result={r}
                index={Math.min(i, 12)}
                onDetailClick={openDetail}
                onInsert={onInsert}
              />
            ))}
          </RhymeGroup>
        </div>
      </aside>

      <WordDetailPanel
        selectedWord={detail.word}
        detailData={detail.data}
        detailLoading={detail.loading}
        onClose={() => setDetail({ word: null, data: null, loading: false })}
        onSearchWord={(w, wordLang) => {
          setDetail({ word: null, data: null, loading: false });
          if (wordLang) setSourceLang(wordLang);
          focusUnlessTouch(".finder-input");
          search(w);
        }}
      />
    </>
  );
}
