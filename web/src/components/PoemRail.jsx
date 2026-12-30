"use client";

import React, { useEffect, useRef, useState } from "react";

import { LANGS } from "../constants.js";
import { POEM_FORMS } from "../poemForms.js";
import { Link } from "../router.jsx";

const ICONS = {
  form: <path d="M4 5h12M4 9h8M4 13h12M4 17h6" />,
  stress: (
    <>
      <path d="M13.5 9.5v7" />
      <circle cx="9.5" cy="13" r="3.6" />
      <path d="m10 6.5 3-3.5" />
    </>
  ),
  outline: <path d="M3 14h3M8.5 14h3M14 14h3M4.5 8.5v.01M10 8.5v.01M15.5 8.5v.01" />,
  spelling: <path d="M3.5 11 7 3l3.5 8M4.7 8.4h4.6M10 15.2l2.4 2.3 5-6" />,
  lang: (
    <>
      <circle cx="10" cy="10" r="7" />
      <path d="M3 10h14M10 3c2.4 2 3.2 4.4 3.2 7s-.8 5-3.2 7c-2.4-2-3.2-4.4-3.2-7s.8-5 3.2-7Z" />
    </>
  ),
  rhyme: (
    <>
      <circle cx="9" cy="9" r="5.5" />
      <path d="M13.2 13.2 17 17" />
    </>
  ),
  synonym: <path d="M4 7h11l-3-3M16 13H5l3 3" />,
  copy: (
    <>
      <rect x="7" y="7" width="10" height="10" rx="2" />
      <path d="M13 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" />
    </>
  ),
  check: <path d="m4 10.5 4 4 8-9" />,
  fresh: <path d="M11 3H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8ZM10 9v5M7.5 11.5h5" />,
  help: (
    <>
      <circle cx="10" cy="10" r="7" />
      <path d="M8 8.2a2 2 0 1 1 2.8 1.9c-.5.2-.8.6-.8 1.1v.3M10 13.8v.01" />
    </>
  ),
};

function Icon({ name }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  );
}

function RailButton({ icon, label, badge, ...rest }) {
  return (
    <button type="button" className={`rail-btn${badge ? " has-badge" : ""}`} title={label} aria-label={label} {...rest}>
      <Icon name={icon} />
      <span className="rail-label">{label}</span>
      {badge && (
        <span className="rail-badge" aria-hidden="true">
          {badge}
        </span>
      )}
    </button>
  );
}

// Everything that isn't the poem: toggles, form, language, tools. Sits at the
// side on wide screens and in a row above the text on phones.
export default function PoemRail({
  form,
  onForm,
  showStress,
  onShowStress,
  showOutline,
  onShowOutline,
  showSpelling,
  onShowSpelling,
  langChoice,
  detected,
  onLang,
  onRhymes,
  onSynonyms,
  synonymsHint,
  onCopy,
  copied,
  onNew,
  hasText,
}) {
  const [open, setOpen] = useState(null); // "form" | "lang" | "help"
  const ref = useRef(null);

  const openerRef = useRef(null);

  // The focus moves into the opened panel: to the chosen option or the text.
  useEffect(() => {
    if (!open) return undefined;
    openerRef.current = ref.current.querySelector('[aria-expanded="true"]');
    const panel = ref.current.querySelector(".rail-popout");
    (panel.querySelector('[aria-pressed="true"]') || panel).focus({ preventScroll: true });
    const onDown = (e) => !ref.current?.contains(e.target) && setOpen(null);
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  function handleKeyDown(e) {
    if (e.key !== "Escape" || !open) return;
    e.preventDefault();
    openerRef.current?.focus();
    setOpen(null);
  }

  const popout = (id) => ({
    "aria-expanded": open === id,
    onClick: () => setOpen(open === id ? null : id),
  });
  const code = langChoice === "auto" ? detected : langChoice;
  const langLabel = code ? LANGS.find((l) => l.code === code).label : "Auto-Spracherkennung";

  return (
    <div
      className="poem-rail"
      ref={ref}
      onKeyDown={handleKeyDown}
      onBlur={(e) => open && e.relatedTarget && !ref.current.contains(e.relatedTarget) && setOpen(null)}
    >
      <div className="rail-inner">
        <div className="rail-list" role="group" aria-label="Werkzeuge">
          <RailButton icon="fresh" label="Neu anfangen" disabled={!hasText} onClick={onNew} />
          <RailButton icon="form" label={form ? form.name : "Gedichtform"} {...popout("form")} />
          <RailButton icon="lang" label={langLabel} badge={code || "auto"} {...popout("lang")} />
          <span className="rail-gap" />
          <RailButton icon="stress" label="Betonung" aria-pressed={showStress} onClick={() => onShowStress(!showStress)} />
          <RailButton icon="outline" label="Umriss" aria-pressed={showOutline} onClick={() => onShowOutline(!showOutline)} />
          {onShowSpelling && (
            <RailButton
              icon="spelling"
              label="Rechtschreibung"
              aria-pressed={showSpelling}
              onClick={() => onShowSpelling(!showSpelling)}
            />
          )}
          <span className="rail-gap" />
          <RailButton icon="rhyme" label="Reime suchen" onClick={onRhymes} />
          {onSynonyms && (
            <RailButton icon="synonym" label="Synonyme" disabled={synonymsHint} onClick={onSynonyms} />
          )}
          <span className="rail-gap" />
          <RailButton icon={copied ? "check" : "copy"} label={copied ? "Kopiert" : "Kopieren"} disabled={!hasText} onClick={onCopy} />
          <RailButton icon="help" label="Hilfe" {...popout("help")} />
        </div>

        {open === "form" && (
          <div className="rail-popout" role="group" tabIndex={-1} aria-label="Gedichtform">
            <div className="rail-scroll">
              {[{ id: null, name: "Frei", short: "Dein erster Vers gibt den Umriss für die nächsten vor." }, ...POEM_FORMS].map(
                (f) => (
                  <button
                    key={f.id || "frei"}
                    type="button"
                    className="rail-option"
                    aria-pressed={(form?.id || null) === f.id}
                    onClick={() => {
                      onForm(f.id);
                      setOpen(null);
                    }}
                  >
                    <strong>{f.name}</strong>
                    <span>{f.short}</span>
                  </button>
                ),
              )}
              <Link className="rail-more" to={`/wissenswelt/gedichtformen${form ? `#${form.id}` : ""}`}>
                Beispiele und mehr zu den Formen
              </Link>
            </div>
          </div>
        )}

        {open === "lang" && (
          <div className="rail-popout rail-popout--small" role="group" tabIndex={-1} aria-label="Sprache des Gedichts">
            {[{ code: "auto", label: "Automatisch erkennen" }, ...LANGS].map((l) => (
              <button
                key={l.code}
                type="button"
                className="rail-option"
                aria-pressed={langChoice === l.code}
                onClick={() => {
                  onLang(l.code);
                  openerRef.current?.focus();
                  setOpen(null);
                }}
              >
                <strong>{l.label}</strong>
              </button>
            ))}
          </div>
        )}

        {open === "help" && (
          <div className="rail-popout rail-help" role="group" aria-label="Hilfe" tabIndex={-1}>
            <p>
              Ein gelber Akzent heißt betont, ein Punkt unbetont. Klick darauf, wenn Reimwelt falsch liegt, oder drück{" "}
              <kbd>Strg</kbd> <kbd>.</kbd> auf der Silbe.
            </p>
            <p>
              Fehlt am Versende ein Wort, klick rechts auf die Lupe oder drück <kbd>Strg</kbd> <kbd>Enter</kbd>. Siehst du zwei
              Lupen, ist das Reimschema noch offen: Fahr darüber, dann wird das passende Reimwort markiert. Für eine Lücke
              mitten im Vers tipp <kbd>___</kbd>.
            </p>
            <p>
              Bleib mit der Maus kurz auf einem Wort, dann siehst du Reime und Synonyme dafür. Am Handy tipp ins Wort und nimm
              die Symbole in der Leiste.
            </p>
            <p>
              Eine Wellenlinie heißt: Das Wort ist vielleicht falsch geschrieben. Setz den Cursor hinein, dann siehst du
              Vorschläge. „Rechtschreibung“ in der Leiste schaltet das aus.
            </p>
            <p>
              Dein Text bleibt in diesem Browser gespeichert. Zum Nachschlagen gehen nur einzelne Wörter an unseren Server.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
