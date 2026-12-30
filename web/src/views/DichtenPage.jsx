"use client";

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { analyzeWords } from "../api.js";
import { METER_LABELS } from "../constants.js";
import {
  analyzePoem,
  beatsLabel,
  detectLang,
  moveMarks,
  needsFallback,
  rhymeChoices,
  schemeName,
  wordsOf,
} from "../poem.js";
import { findForm } from "../poemForms.js";
import ConfirmDialog from "../components/ConfirmDialog.jsx";
import PoemRail from "../components/PoemRail.jsx";
import RhymeFinder from "../components/RhymeFinder.jsx";
import SynonymFinder from "../components/SynonymFinder.jsx";
import WordPopup, { SpellingPopup, SpellingRow } from "../components/WordPopup.jsx";
import { useSpelling } from "../useSpelling.js";

const STORAGE_KEY = "reimwelt-poem";
const LOOKUP_DELAY = 250;
const LOOKUP_BATCH = 200;
const HOVER_DELAY = 450;
const HOVER_LEAVE = 250;
const POPUP_WIDTH = 300;

// Read out for a verse: "Vers 3: 7 von 11 Silben, Reim a"
function describeLine(line, typoOf) {
  const inWords = line.template?.kind === "words";
  const have = inWords ? line.words : line.count;
  const size = line.template?.size || 0;
  const unit = inWords ? (have === 1 ? "Wort" : "Wörter") : have === 1 ? "Silbe" : "Silben";
  const typos = line.tokens.filter((t) => typoOf(t)).map((t) => `„${t.text}“`);
  return [
    `Vers ${line.formIndex + 1}: ${have}${size > 0 && size !== have ? ` von ${size}` : ""} ${unit}`,
    line.letter && `Reim ${line.letter}`,
    typos.length > 0 && `vielleicht falsch geschrieben: ${typos.join(", ")}`,
  ]
    .filter(Boolean)
    .join(", ");
}

// ---------------------------------------------------------------------------
// Small parts
// ---------------------------------------------------------------------------

function Slots({ slots }) {
  return (
    <span className="poem-slots" aria-hidden="true">
      {[...slots].map((s, i) => (
        <span
          key={i}
          className={`poem-slot is-${s}`}
          style={{ left: `calc(var(--slot) * ${s === "w" ? i * 2 : i} + 8px)` }}
        />
      ))}
    </span>
  );
}

function SearchIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <circle cx="9" cy="9" r="5.5" />
      <path d="M13.2 13.2 17 17" />
    </svg>
  );
}

// The same text as in the textarea, but invisible: it only carries the stress
// marks and the outline, so both always sit exactly under the right letters.
function MirrorText({ line, aim, typoOf, showStress, showOutline, onToggleSyllable }) {
  const out = [];
  let at = line.start;
  for (const token of line.tokens) {
    if (token.start > at) out.push(line.text.slice(at - line.start, token.start - line.start));
    at = token.start + token.text.length;
    if (token.gap) {
      out.push(token.text);
      continue;
    }
    const syllables = token.parts.map((part, k) => {
      const stressed = token.resolved[k] === 1;
      return (
        <span key={k} className="poem-syl">
          {part}
          <button
            type="button"
            tabIndex={-1}
            className={`poem-mark${stressed ? " is-stressed" : ""}`}
            title={stressed ? "Betont. Klick für unbetont" : "Unbetont. Klick für betont"}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onToggleSyllable(token, k, !stressed)}
          />
        </span>
      );
    });
    out.push(
      <span key={`w${token.start}`} className={`poem-word${token.start === aim ? " is-aim" : ""}${typoOf(token) ? " is-typo" : ""}`} data-start={token.start}>
        {showStress ? syllables : token.text}
      </span>,
    );
  }
  out.push(line.text.slice(at - line.start));
  return (
    <span aria-hidden="true">
      {out.map((node, i) => (typeof node === "string" ? <React.Fragment key={i}>{node}</React.Fragment> : node))}
      {showOutline && line.open && !line.gap && <Slots slots={line.open} />}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function DichtenPage({ lang: siteLang = "de" }) {
  const [text, setText] = useState("");
  const [marks, setMarks] = useState([]);
  const [formId, setFormId] = useState(null);
  const [showStress, setShowStress] = useState(true);
  const [showOutline, setShowOutline] = useState(true);
  const [showSpelling, setShowSpelling] = useState(true);
  const [ignored, setIgnored] = useState([]); // words that are right as they are, in lower case
  const [spellingAt, setSpellingAt] = useState(null); // where the suggestions for the word at the caret go
  const [status, setStatus] = useState(""); // read out by screen readers
  const [langChoice, setLangChoice] = useState("auto");
  const [caret, setCaret] = useState(0);
  const [words, setWords] = useState({});
  const [finder, setFinder] = useState(null); // open rhyme search
  const [synonyms, setSynonyms] = useState(null); // open synonym search
  const [copied, setCopied] = useState(false);
  const [offline, setOffline] = useState(false);
  const [hover, setHover] = useState(null); // word popup under the mouse
  const [asking, setAsking] = useState(null); // delete the poem? { formId } is the form to go on with
  const [aim, setAim] = useState(null); // start of the word a search button would rhyme with

  const areaRef = useRef(null);
  const sheetRef = useRef(null);
  const hoverTimer = useRef(null);
  const hoverStart = useRef(null);
  const restored = useRef(false);
  const triedFallback = useRef(new Set());
  const selectAfter = useRef(null);

  // --- draft in localStorage ---
  useEffect(() => {
    // Only once: React's strict mode runs this twice in development, and the second
    // run would no longer find the ?form= from the address.
    if (restored.current) return;
    let hasDraft = false;
    try {
      const d = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (d) {
        hasDraft = Boolean(d.text?.trim());
        setText(d.text || "");
        setMarks(Array.isArray(d.marks) ? d.marks : []);
        setFormId(findForm(d.formId) ? d.formId : null);
        setShowStress(d.showStress !== false);
        setShowOutline(d.showOutline !== false);
        setShowSpelling(d.showSpelling !== false);
        setIgnored(Array.isArray(d.ignored) ? d.ignored : []);
        setLangChoice(d.langChoice || "auto");
        const end = (d.text || "").length;
        setCaret(end);
        selectAfter.current = [end, end];
      }
    } catch {
      // Storage blocked or draft unreadable: start with an empty page.
    }
    // The article links here with ?form=haiku. A poem already started keeps its form.
    const wanted = new URLSearchParams(window.location.search).get("form");
    if (findForm(wanted)) {
      if (!hasDraft) setFormId(wanted);
      window.history.replaceState(window.history.state, "", window.location.pathname);
    }
    restored.current = true;
    // Ready to write: the caret blinks as soon as the page is there.
    areaRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!restored.current) return undefined;
    const t = setTimeout(() => {
      try {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({ text, marks, formId, showStress, showOutline, showSpelling, ignored, langChoice }),
        );
      } catch {
        // Private mode without storage: the poem just isn't kept.
      }
    }, 300);
    return () => clearTimeout(t);
  }, [text, marks, formId, showStress, showOutline, showSpelling, ignored, langChoice]);

  // --- analysis ---
  const detected = useMemo(() => detectLang(text, words), [text, words]);
  const lang = langChoice === "auto" ? detected || siteLang : langChoice;
  const form = findForm(formId);
  const poem = useMemo(
    () => analyzePoem({ text, words, lang, marks, form }),
    [text, words, lang, marks, form],
  );
  const active = useMemo(() => text.slice(0, caret).split("\n").length - 1, [text, caret]);

  // The word being typed isn't finished, so it is neither checked nor transcribed yet.
  const typing = text.slice(0, caret).match(/[\p{L}'’]+$/u)?.[0];
  const typoOf = useSpelling({ text, typing, lang, enabled: showSpelling, ignored });

  // The button may be gone after an edit or a caret move, without a leave event.
  useEffect(() => setAim(null), [text, active]);

  // --- look up new words, only single words ever leave the page ---
  useEffect(() => {
    const all = [...new Set(wordsOf(text))].filter((w) => w.length <= 60);
    const fresh = all.filter((w) => !words[w]);
    const unknown = all.filter(
      (w) => w !== typing && needsFallback(words[w], lang) && !triedFallback.current.has(`${lang}:${w}`),
    );
    if (fresh.length === 0 && unknown.length === 0) return undefined;
    let stale = false;
    const t = setTimeout(async () => {
      try {
        const batch = fresh.length > 0 ? fresh.slice(0, LOOKUP_BATCH) : unknown.slice(0, 12);
        const found = await analyzeWords(batch, fresh.length > 0 ? null : lang);
        if (fresh.length === 0) batch.forEach((w) => triedFallback.current.add(`${lang}:${w}`));
        if (stale) return;
        setOffline(false);
        const complete = Object.fromEntries(batch.map((w) => [w, found[w] || {}]));
        setWords((prev) => ({ ...prev, ...complete }));
      } catch {
        if (!stale) setOffline(true);
      }
    }, LOOKUP_DELAY);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [text, words, lang, typing]);

  // React's onSelect misses a caret moved without key or mouse, for example with
  // the drag handle on phones.
  useEffect(() => {
    function onSelectionChange() {
      const area = areaRef.current;
      if (area && document.activeElement === area) setCaret(area.selectionStart);
    }
    document.addEventListener("selectionchange", onSelectionChange);
    return () => document.removeEventListener("selectionchange", onSelectionChange);
  }, []);

  // On small screens the search covers the lower half: keep the verse above it.
  const searching = finder !== null || synonyms !== null;
  useEffect(() => {
    if (searching && window.matchMedia("(max-width: 640px)").matches) {
      document.querySelector(".poem-line.is-active")?.scrollIntoView({ block: "start" });
    }
  }, [searching]);

  // --- editing ---
  const changeText = useCallback(
    (next, position) => {
      clearTimeout(hoverTimer.current);
      hoverStart.current = null;
      setHover(null);
      setMarks((m) => moveMarks(m, text, next));
      setText(next);
      setCaret(position);
    },
    [text],
  );

  // Goes through the browser's own editing command so Ctrl+Z still works.
  const replaceRange = useCallback(
    (from, to, insert) => {
      const area = areaRef.current;
      area.focus();
      area.setSelectionRange(from, to);
      if (!document.execCommand("insertText", false, insert)) {
        changeText(text.slice(0, from) + insert + text.slice(to), from + insert.length);
      }
    },
    [text, changeText],
  );

  useEffect(() => {
    if (!selectAfter.current) return;
    const [from, to] = selectAfter.current;
    selectAfter.current = null;
    areaRef.current?.setSelectionRange(from, to);
  }, [text]);

  const toggleSyllable = useCallback((token, syl, stress) => {
    setMarks((all) => [
      ...all.filter((m) => !(m.start === token.start && m.syl === syl)),
      { start: token.start, word: token.text, syl, stress },
    ]);
  }, []);

  const wordAtCaret =
    poem.lines[active]?.tokens.find(
      (t) => !t.gap && t.start <= caret && caret <= t.start + t.text.length,
    ) || null;

  function toggleAtCaret() {
    const token = wordAtCaret;
    if (!token) return;
    let end = token.start;
    let k = token.parts.findIndex((p) => (end += p.length) >= caret);
    if (k < 0) k = token.parts.length - 1;
    const stress = token.resolved[k] !== 1;
    toggleSyllable(token, k, stress);
    setStatus(`„${token.parts[k]}“ ${stress ? "betont" : "unbetont"}`);
  }

  // --- spelling of the word at the caret ---
  const typoAtCaret = !searching && typoOf(wordAtCaret);
  const typoStart = typoAtCaret ? wordAtCaret.start : null;
  const typoWord = typoAtCaret ? wordAtCaret.text : null;
  useLayoutEffect(() => {
    const el = typoStart !== null && sheetRef.current.querySelector(`.poem-word[data-start="${typoStart}"]`);
    if (!el) {
      setSpellingAt(null);
      return;
    }
    const boxes = el.getClientRects();
    const box = boxes[boxes.length - 1];
    const sheet = sheetRef.current.getBoundingClientRect();
    const width = Math.min(POPUP_WIDTH, sheet.width);
    setSpellingAt({
      start: typoStart,
      left: Math.max(0, Math.min(box.left - sheet.left - 14, sheet.width - width)),
      top: box.bottom - sheet.top + 6, // keeps the wavy line visible
    });
    setStatus(`„${typoWord}“ ist vielleicht falsch geschrieben. Mit Tab zu den Vorschlägen.`);
  }, [typoStart, typoWord]);

  function fixSpelling(token, word) {
    replaceRange(token.start, token.start + token.text.length, word);
    setStatus(`Ersetzt durch „${word}“`);
  }

  function ignoreSpelling(token) {
    setIgnored((all) => [...all, token.text.toLowerCase()]);
    setHover(null);
    areaRef.current?.focus();
  }

  const spellingProps = (token) => ({
    word: token.text,
    suggestions: typoOf(token),
    lang,
    onPick: (w) => fixSpelling(token, w),
    onIgnore: () => ignoreSpelling(token),
  });

  // --- read out a verse once it is written: after the caret leaves an edited one ---
  const latest = useRef(null);
  latest.current = { poem, typoOf };
  const entered = useRef({ index: 0, text: "" });
  useEffect(() => {
    const { index, text: before } = entered.current;
    const now = poem.lines[active]?.text ?? "";
    const left = poem.lines[index];
    entered.current = { index: active, text: now };
    if (index === active || !restored.current || !left || left.blank || left.text === before) return undefined;
    // Wait for the dictionary, so that the count isn't an estimate.
    const t = setTimeout(() => {
      const line = latest.current.poem.lines[index];
      if (line && !line.blank) setStatus(describeLine(line, latest.current.typoOf));
    }, 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  // --- rhyme search ---
  const canSearch = (line) =>
    Boolean(line.gap) || (line.missing > 0 && line.template?.kind === "syllables" && !line.blank);

  function openFinder(index, partners = rhymeChoices(poem, index, form)[0]) {
    const line = poem.lines[index];
    setAim(null);
    setSynonyms(null);
    setFinder({
      index,
      line: line.formIndex + 1,
      missing: line.template?.kind === "syllables" ? line.missing : 0,
      slots: line.open,
      partners,
    });
  }

  // Free search, not tied to an open verse. Picked words go to the caret.
  function searchFreely(word) {
    setSynonyms(null);
    setHover(null);
    setFinder({ index: null, line: null, missing: 0, slots: "", partners: { sure: Boolean(word), words: word ? [word] : [] } });
  }

  function insertAtCaret(word) {
    const inside = wordAtCaret && caret > wordAtCaret.start;
    const at = inside ? wordAtCaret.start + wordAtCaret.text.length : caret;
    const lead = at > 0 && !/\s/.test(text[at - 1]) ? " " : "";
    const trail = /[\p{L}_]/u.test(text[at] || "") ? " " : "";
    replaceRange(at, at, lead + word + trail);
  }

  function insertWord(result) {
    if (finder.index === null) {
      insertAtCaret(result.word);
      setFinder(null);
      return;
    }
    const line = poem.lines[finder.index];
    if (!line) return;
    const count = result.syllable_count || 1;
    const rest = finder.missing > count;
    // A shorter word leaves a marked gap in front of it, ready to type into.
    const insert = `${rest ? "___ " : ""}${result.word}`;
    let from;
    let to;
    let lead = "";
    if (line.gap) {
      from = line.gap.start;
      to = from + line.gap.text.length;
    } else {
      from = line.start + line.text.trimEnd().length;
      to = line.start + line.text.length;
      lead = from > line.start ? " " : "";
    }
    if (rest) selectAfter.current = [from + lead.length, from + lead.length + 3];
    replaceRange(from, to, lead + insert);
    setFinder(null);
  }

  function openSynonyms(token) {
    setFinder(null);
    setHover(null);
    setSynonyms({ word: token.text, start: token.start, syllables: token.stress.length });
  }

  // --- popup under the word the mouse rests on ---
  useEffect(() => () => clearTimeout(hoverTimer.current), []);

  const leaveWord = useCallback(() => {
    clearTimeout(hoverTimer.current);
    hoverStart.current = null;
    hoverTimer.current = setTimeout(() => setHover(null), HOVER_LEAVE);
  }, []);

  function handlePointerMove(e) {
    if (e.pointerType !== "mouse" || e.buttons) return;
    // The textarea lies on top, so look the word up by its position.
    let box = null;
    const el = [...sheetRef.current.querySelectorAll(".poem-word")].find((w) => {
      box = [...w.getClientRects()].find(
        (r) => e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom,
      );
      return box;
    });
    const start = el ? Number(el.dataset.start) : null;
    if (start === hoverStart.current) return;
    if (start === null) {
      leaveWord();
      return;
    }
    clearTimeout(hoverTimer.current);
    hoverStart.current = start;
    const sheet = sheetRef.current.getBoundingClientRect();
    const left = Math.max(0, Math.min(box.left - sheet.left - 14, sheet.width - POPUP_WIDTH));
    const top = box.bottom - sheet.top;
    hoverTimer.current = setTimeout(() => setHover({ start, left, top }), HOVER_DELAY);
  }

  const hovered = hover && poem.lines.flatMap((l) => l.tokens).find((t) => !t.gap && t.start === hover.start);

  function replaceWord(result) {
    const { word, start } = synonyms;
    // The poem may have been edited while the panel was open.
    if (text.slice(start, start + word.length) === word) {
      replaceRange(start, start + word.length, result.word);
    }
    setSynonyms(null);
  }

  const closeFinder = useCallback(() => {
    setFinder(null);
    setSynonyms(null);
    areaRef.current?.focus();
  }, []);

  function handleKeyDown(e) {
    if (e.key === "Escape" && (hover || spellingAt)) {
      e.preventDefault();
      setHover(null);
      setSpellingAt(null);
      return;
    }
    if (!(e.ctrlKey || e.metaKey)) return;
    if (e.key === ".") {
      e.preventDefault();
      toggleAtCaret();
    } else if (e.key === "Enter" && poem.lines[active] && canSearch(poem.lines[active])) {
      e.preventDefault();
      openFinder(active);
    }
  }

  async function copyPoem() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setStatus("Gedicht kopiert");
      setTimeout(() => setCopied(false), 1600);
    } catch {
      areaRef.current?.select();
    }
  }

  // A form's outline doesn't fit verses written without it, so it needs an empty
  // page. Going back to "Frei" only drops the outline and keeps the text.
  function chooseForm(id) {
    if (id && id !== formId && text.trim()) {
      setAsking({ formId: id });
      return;
    }
    setFormId(id);
    areaRef.current?.focus();
  }

  function deletePoem() {
    setFormId(asking.formId);
    setAsking(null);
    setText("");
    setMarks([]);
    setCaret(0);
    setHover(null);
    setFinder(null);
    setSynonyms(null);
    areaRef.current?.focus();
  }

  function keepPoem() {
    setAsking(null);
    areaRef.current?.focus();
  }

  // --- summary of the stanza the caret is in ---
  const current = poem.lines[active];
  const stanza = current?.stanza !== undefined ? poem.stanzas[current.stanza] : null;
  const scheme = stanza && !form ? schemeName(stanza.map((i) => poem.lines[i].letter)) : null;
  const meter =
    current?.fit && !current.gap && current.missing === 0 && !/x/.test(current.template?.slots || "") && current.template?.kind !== "words"
      ? `${beatsLabel(current.fit.pattern)} ${METER_LABELS[current.fit.meter]}`
      : null;
  const facts = [meter, scheme].filter(Boolean);

  return (
    <div className={`poem-page${searching ? " has-finder" : ""}`}>
      <h1 className="sr-only">Gedicht schreiben</h1>
      <PoemRail
        form={form}
        onForm={chooseForm}
        showStress={showStress}
        onShowStress={setShowStress}
        showOutline={showOutline}
        onShowOutline={setShowOutline}
        showSpelling={showSpelling}
        onShowSpelling={["de", "en"].includes(lang) ? setShowSpelling : null}
        langChoice={langChoice}
        detected={detected}
        onLang={setLangChoice}
        onRhymes={() => searchFreely(wordAtCaret?.text || "")}
        onSynonyms={lang === "de" ? () => openSynonyms(wordAtCaret) : null}
        synonymsHint={!wordAtCaret}
        onCopy={copyPoem}
        copied={copied}
        onNew={() => setAsking({ formId })}
        hasText={Boolean(text.trim())}
      />

      <div className="poem-main">
        <div className="poem-sheet" ref={sheetRef} onPointerMove={handlePointerMove} onPointerLeave={leaveWord}>
          <div className="poem-mirror" role="group" aria-label="Silben und Reime">
            {poem.lines.map((line, i) => {
              // Once you've moved on, a short verse counts as intended. Only fixed
              // forms and explicit gaps keep pointing at it.
              const open = i === active || Boolean(form) || Boolean(line.gap);
              const words_ = line.template?.kind === "words";
              const have = words_ ? line.words : line.count;
              const size = open && line.template ? line.template.size : 0;
              const choices = open && canSearch(line) ? rhymeChoices(poem, i, form) : [];
              // Top button for the upper verse, bottom button for the lower one.
              const buttons = [...choices].sort((a, b) => (a.end?.start ?? 0) - (b.end?.start ?? 0));
              return (
                <div key={i} className={`poem-line${i === active ? " is-active" : ""}`}>
                  {!line.blank && (
                    <>
                      <span className="sr-only">{describeLine(line, typoOf)}</span>
                      <span className="poem-number" aria-hidden="true">
                        {line.formIndex + 1}
                      </span>
                    </>
                  )}
                  <MirrorText
                    line={line}
                    aim={aim}
                    typoOf={typoOf}
                    showStress={showStress}
                    showOutline={showOutline && open}
                    onToggleSyllable={toggleSyllable}
                  />
                  <span className="poem-gutter">
                    {buttons.length > 0 && (
                      <span className={`poem-searches${buttons.length > 1 ? " is-split" : ""}`}>
                        {buttons.map((choice) => {
                          const on = choice.end ? ` auf „${choice.end.text}“ (Vers ${choice.verse})` : "";
                          const point = () => setAim(choice.end?.start ?? null);
                          return (
                            <button
                              key={choice.end?.start ?? "free"}
                              type="button"
                              className="poem-search"
                              onClick={() => openFinder(i, choice)}
                              onMouseEnter={point}
                              onMouseLeave={() => setAim(null)}
                              onFocus={point}
                              onBlur={() => setAim(null)}
                              title={`Reim${on} suchen${choice === choices[0] ? ", Strg + Enter" : ""}`}
                              aria-label={`Reim${on} für Vers ${line.formIndex + 1} suchen`}
                            >
                              <SearchIcon />
                              {choice.verse}
                            </button>
                          );
                        })}
                      </span>
                    )}
                    {!line.blank && (
                      <span className="poem-count" aria-hidden="true" title={words_ ? "Wörter" : "Silben"}>
                        {have}
                        {size > 0 && size !== have ? `/${size}` : ""}
                      </span>
                    )}
                    <span aria-hidden="true" className={`poem-letter${line.rhymed ? " is-rhymed" : ""}`}>
                      {line.letter || (line.blank && showOutline ? line.template?.rhyme : null)}
                    </span>
                  </span>
                </div>
              );
            })}
            {showOutline &&
              poem.ghosts.map((g, i) => (
                <div key={`g${i}`} className="poem-line" aria-hidden="true">
                  {g && <Slots slots={g.slots} />}
                  {g?.rhyme && (
                    <span className="poem-gutter">
                      <span className="poem-letter">{g.rhyme}</span>
                    </span>
                  )}
                </div>
              ))}
          </div>
          <textarea
            ref={areaRef}
            className="poem-input"
            value={text}
            onChange={(e) => changeText(e.target.value, e.target.selectionStart)}
            onSelect={(e) => setCaret(e.target.selectionStart)}
            onKeyDown={handleKeyDown}
            placeholder={showOutline && form ? "" : "Dein erster Vers …"}
            aria-label="Dein Gedicht"
            aria-describedby="poem-keys"
            lang={lang}
            spellCheck="false"
            autoCapitalize="sentences"
            autoCorrect="off"
            autoComplete="off"
          />
          {spellingAt && typoAtCaret && spellingAt.start === typoStart && !hovered && (
            <SpellingPopup
              left={spellingAt.left}
              top={spellingAt.top}
              {...spellingProps(wordAtCaret)}
              onClose={() => {
                setSpellingAt(null);
                areaRef.current?.focus();
              }}
            />
          )}
          {hovered && (
            <WordPopup
              key={hovered.text}
              word={hovered.text}
              lang={hovered.info ? hovered.lang : lang}
              left={hover.left}
              top={hover.top}
              onPointerEnter={() => clearTimeout(hoverTimer.current)}
              onPointerMove={(e) => e.stopPropagation()}
              onRhyme={insertAtCaret}
              onSynonym={(w) => replaceRange(hovered.start, hovered.start + hovered.text.length, w)}
              onAllRhymes={() => searchFreely(hovered.text)}
              onAllSynonyms={() => openSynonyms(hovered)}
              spelling={typoOf(hovered) && <SpellingRow {...spellingProps(hovered)} />}
            />
          )}
        </div>

        <p id="poem-keys" className="sr-only">
          Strg und Punkt wechselt die Betonung der Silbe am Cursor. Strg und Eingabe sucht einen Reim für den Vers.
        </p>
        <p className="sr-only" role="status">
          {offline ? "Das Wörterbuch ist gerade nicht erreichbar." : status}
        </p>
        <p className="poem-facts">
          {offline
            ? "Das Wörterbuch ist gerade nicht erreichbar. Silben und Betonung sind geschätzt."
            : facts.join(" · ")}
        </p>
      </div>

      {finder && (
        <RhymeFinder
          key={`${finder.index}-${finder.line}-${finder.slots}-${finder.partners.words[0] || ""}`}
          target={finder}
          lang={lang}
          onInsert={insertWord}
          onClose={closeFinder}
        />
      )}
      {synonyms && (
        <SynonymFinder
          key={`${synonyms.start}-${synonyms.word}`}
          target={synonyms}
          onInsert={replaceWord}
          onClose={closeFinder}
        />
      )}
      {asking && (
        <ConfirmDialog
          title="Gedicht löschen?"
          confirmLabel="Löschen"
          cancelLabel="Behalten"
          onConfirm={deletePoem}
          onCancel={keepPoem}
        >
          {asking.formId !== formId
            ? `Für die Form „${findForm(asking.formId).name}“ brauchst du ein leeres Blatt. Dein Text lässt sich danach nicht wiederherstellen.`
            : "Du fängst mit einem leeren Blatt an. Dein Text lässt sich danach nicht wiederherstellen."}
        </ConfirmDialog>
      )}
    </div>
  );
}
