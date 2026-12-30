"use client";

import React, { useMemo, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { METER_LABELS } from "../constants.js";
import ThesaurusCredit from "./ThesaurusCredit.jsx";

function StressPattern({ pattern }) {
  if (!pattern) return null;
  return (
    <div className="stress-dots">
      <span className="sr-only">
        {[...pattern].map((ch) => (ch === "1" ? "betont" : "unbetont")).join(", ")}
      </span>
      {pattern.split("").map((ch, i) => (
        <div
          key={i}
          className={`stress-dot ${ch === "1" ? "stressed" : "unstressed"}`}
          title={ch === "1" ? "betont" : "unbetont"}
        />
      ))}
    </div>
  );
}

// wiktextract emits metadata markers in the inflection list (the table type
// and a "no-table-tags" sentinel) that aren't real word forms — drop them.
const JUNK_INFLECTION_TAGS = new Set(["table-tags", "inflection-template"]);

function InflectionsTable({ inflections }) {
  if (!Array.isArray(inflections) || inflections.length === 0) return null;
  const rows = inflections
    .filter((inf) => inf && typeof inf === "object")
    .filter((inf) => {
      const tags = Array.isArray(inf.tags) ? inf.tags : [];
      return !tags.some((t) => JUNK_INFLECTION_TAGS.has(t));
    })
    .slice(0, 30);
  if (rows.length === 0) return null;

  return (
    <table className="inflections-table">
      <thead>
        <tr>
          <th>Form</th>
          <th>Tags</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((inf, i) => (
          <tr key={i}>
            <td>{inf.form || inf.word || "—"}</td>
            <td style={{ color: "var(--text-muted)" }}>
              {Array.isArray(inf.tags)
                ? inf.tags.join(", ")
                : String(inf.tags || "—")}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function WordDetailPanel({
  selectedWord,
  detailData,
  detailLoading,
  onClose,
  onSearchWord,
}) {
  const isOpen = !!selectedWord;
  const closeRef = useRef(null);
  const panelRef = useRef(null);
  const openerRef = useRef(null);

  // Portals to document.body, which doesn't exist during SSR. Render nothing
  // on the server / first client paint, then mount on the client.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    document.body.classList.toggle("detail-panel-open", isOpen);
    return () => document.body.classList.remove("detail-panel-open");
  }, [isOpen]);

  // The focus moves into the panel, and back to where it was afterwards.
  useEffect(() => {
    if (!isOpen) return undefined;
    openerRef.current = document.activeElement;
    closeRef.current?.focus();
    return () => {
      if (openerRef.current?.isConnected) openerRef.current.focus({ preventScroll: true });
    };
  }, [isOpen]);

  // Tab stays inside while it is open.
  function handleTab(e) {
    if (e.key !== "Tab") return;
    const all = [...panelRef.current.querySelectorAll("button, a[href]")];
    const edge = e.shiftKey ? all[0] : all[all.length - 1];
    if (document.activeElement !== edge) return;
    e.preventDefault();
    (e.shiftKey ? all[all.length - 1] : all[0]).focus();
  }

  // Close on Escape
  useEffect(() => {
    if (!isOpen) return;
    function handleKeyDown(e) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  function handleAudio() {
    if (detailData?.audio_url) {
      new Audio(detailData.audio_url).play().catch(() => {});
    }
  }

  function handleSynonymClick(word, lang) {
    openerRef.current = null; // the page puts the focus on the new search
    onSearchWord(word, lang);
    onClose();
  }

  const synonyms = useMemo(() => {
    if (!detailData?.synonyms) return [];
    return Array.isArray(detailData.synonyms) ? detailData.synonyms : [];
  }, [detailData]);

  const antonyms = useMemo(() => {
    if (!detailData?.antonyms) return [];
    return Array.isArray(detailData.antonyms) ? detailData.antonyms : [];
  }, [detailData]);

  // German meanings where we have them, otherwise the English ones, labelled.
  const german = detailData?.meanings_de;
  const definitions = useMemo(() => {
    if (german) return german.glosses;
    return Array.isArray(detailData?.definitions) ? detailData.definitions : [];
  }, [detailData, german]);
  const meaningsLabel = !german
    ? "Bedeutungen (auf Englisch)"
    : german.word === detailData.word
      ? "Bedeutungen"
      : `Bedeutungen von „${german.word}“`;

  if (!mounted) return null;

  return createPortal(
    <>
      <div
        className={`detail-overlay${isOpen ? " visible" : ""}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        onKeyDown={handleTab}
        inert={isOpen ? undefined : ""}
        className={`detail-panel${isOpen ? " open" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="detail-panel-title"
      >
        <div className="detail-header">
          <div className="detail-title-group">
            {selectedWord && (
              <>
                <h2 id="detail-panel-title" className="detail-word" lang={selectedWord.language}>
                  {selectedWord.word}
                </h2>
                {selectedWord.ipa && (
                  <div className="detail-ipa"><span className="sr-only">Lautschrift: </span>[{selectedWord.ipa}]</div>
                )}
              </>
            )}
          </div>
          <button
            ref={closeRef}
            type="button"
            className="detail-close-btn"
            onClick={onClose}
            aria-label="Schließen"
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>

        <p className="sr-only" role="status">
          {!selectedWord ? "" : detailLoading ? "Details werden geladen …" : detailData ? "Details geladen" : "Keine weiteren Daten"}
        </p>
        <div className="detail-body">
          {detailLoading && (
            <>
              <div className="skeleton-line" style={{ width: "60%" }} />
              <div className="skeleton-line" style={{ width: "40%" }} />
              <div className="skeleton-line" style={{ width: "80%" }} />
              <div className="skeleton-line" style={{ width: "55%" }} />
              <div className="skeleton-line" style={{ width: "70%" }} />
              <div className="skeleton-line" style={{ width: "45%" }} />
            </>
          )}

          {!detailLoading && detailData && (
            <>
              {/* Language / POS / Gender */}
              <div className="detail-section">
                <div className="detail-badges">
                  {detailData.language && (
                    <span className="detail-badge">
                      {detailData.language.toUpperCase()}
                    </span>
                  )}
                  {detailData.pos && (
                    <span className="detail-badge">{detailData.pos}</span>
                  )}
                  {detailData.gender && (
                    <span className="detail-badge">{detailData.gender}</span>
                  )}
                </div>
                {detailData.audio_url && (
                  <button className="detail-audio-btn" onClick={handleAudio}>
                    <span aria-hidden="true">▶</span> Anhören
                  </button>
                )}
              </div>

              {/* Hyphenation */}
              {detailData.hyphenation && (
                <div className="detail-section">
                  <h3 className="detail-section-label">Silbentrennung</h3>
                  <div className="detail-hyphenation">
                    {detailData.hyphenation.split("·").join(" · ")}
                  </div>
                </div>
              )}

              {/* Stress pattern + meter */}
              {(detailData.stress_pattern || detailData.meter) && (
                <div className="detail-section">
                  {detailData.stress_pattern && (
                    <>
                      <h3 className="detail-section-label">Betonung</h3>
                      <StressPattern pattern={detailData.stress_pattern} />
                    </>
                  )}
                  {detailData.meter && (
                    <div
                      style={{
                        marginTop: detailData.stress_pattern ? "8px" : 0,
                      }}
                    >
                      <span className="meter-badge">
                        {METER_LABELS[detailData.meter] || detailData.meter}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Definitions */}
              {definitions.length > 0 && (
                <div className="detail-section">
                  <h3 className="detail-section-label">{meaningsLabel}</h3>
                  <ol className="definitions-list" lang={german ? "de" : "en"}>
                    {definitions.map((def, i) => (
                      <li key={i}>
                        <span className="def-num" aria-hidden="true">{i + 1}.</span>
                        <span>{def}</span>
                      </li>
                    ))}
                  </ol>
                  {german && (
                    <p className="thesaurus-credit">
                      Aus dem{" "}
                      <a
                        href={`https://de.wiktionary.org/wiki/${encodeURIComponent(german.word)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        deutschen Wiktionary
                      </a>{" "}
                      (
                      <a
                        href="https://creativecommons.org/licenses/by-sa/4.0/deed.de"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        CC BY-SA 4.0
                      </a>
                      )
                    </p>
                  )}
                </div>
              )}

              {/* Etymology */}
              {detailData.etymology && (
                <div className="detail-section">
                  <h3 className="detail-section-label">Etymologie</h3>
                  <div className="etymology-block">{detailData.etymology}</div>
                </div>
              )}

              {/* Synonyms */}
              {synonyms.length > 0 && (
                <div className="detail-section">
                  <h3 className="detail-section-label">Synonyme</h3>
                  <div className="clickable-pills">
                    {synonyms.slice(0, 20).map((s, i) => {
                      const w =
                        typeof s === "string"
                          ? s
                          : s.word || s.sense || String(s);
                      return (
                        <button
                          key={i}
                          className="clickable-pill"
                          onClick={() =>
                            handleSynonymClick(w, detailData.language)
                          }
                        >
                          {w}
                        </button>
                      );
                    })}
                  </div>
                  {detailData.uses_openthesaurus && <ThesaurusCredit />}
                </div>
              )}

              {/* Antonyms */}
              {antonyms.length > 0 && (
                <div className="detail-section">
                  <h3 className="detail-section-label">Antonyme</h3>
                  <div className="clickable-pills">
                    {antonyms.slice(0, 20).map((s, i) => {
                      const w =
                        typeof s === "string"
                          ? s
                          : s.word || s.sense || String(s);
                      return (
                        <button
                          key={i}
                          className="clickable-pill"
                          onClick={() =>
                            handleSynonymClick(w, detailData.language)
                          }
                        >
                          {w}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Inflections */}
              {Array.isArray(detailData.inflections) &&
                detailData.inflections.length > 0 && (
                  <div className="detail-section">
                    <h3 className="detail-section-label">Flexion</h3>
                    <InflectionsTable inflections={detailData.inflections} />
                  </div>
                )}

              {/* Source note */}
              <div className="detail-source-note">
                Quelle: Wiktionary via kaikki.org
                {detailData.ipa_source && ` · IPA: ${detailData.ipa_source}`}
              </div>
            </>
          )}

          {!detailLoading && !detailData && selectedWord && (
            <p style={{ color: "var(--text-muted)", fontSize: "0.88rem" }}>
              Keine weiteren Daten verfügbar.
            </p>
          )}
        </div>
      </div>
    </>,
    document.body,
  );
}
