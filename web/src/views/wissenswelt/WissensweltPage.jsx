"use client";

import React from "react";
import { Link } from "../../router.jsx";
import { WissenToc } from "./_widgets.jsx";

// Table-of-contents entries — `id` matches the matching <h2 id> below.
const SECTIONS = [
  { id: "wie-es-funktioniert", label: "Wie es funktioniert" },
  { id: "die-daten", label: "Die Daten" },
  { id: "was-reimwelt-kann", label: "Was Reimwelt kann" },
  { id: "grenzen", label: "Grenzen & Schwächen" },
];

export default function WissensweltPage() {
  return (
    <div className="wissen-layout">
      <WissenToc sections={SECTIONS} />
      <div className="wissen-page">
        <header className="wissen-hero">
          <h1>Wissenswelt</h1>
          <p className="wissen-lead">
            Wie Reimwelt unter der Haube tickt, und alles, was du über Reime,
            Rhythmus und Lautschrift wissen wolltest, ohne je ein
            Phonetikseminar besucht zu haben.
          </p>
        </header>

        {/* ── Wie es funktioniert ── */}
        <h2 id="wie-es-funktioniert">Wie es funktioniert</h2>
        <p>
          Reimwelt vergleicht Wörter nach ihrem <strong>Klang</strong>. Zu jedem
          Wort in der Datenbank gehört eine IPA-Transkription. Daraus nimmt die
          App den <strong>Reimteil</strong>, also alles ab dem letzten betonten
          Vokal bis zum Wortende.
        </p>
        <p>
          Dann misst sie, wie weit die Laute zweier Reimteile auseinanderliegen.
          Das Ergebnis ist ein <strong>Reimreinheitsgrad</strong> zwischen 0 und
          1. Bei 1,0 klingen die Reimteile gleich, bei niedrigeren Werten nur
          ähnlich. Für Reime zwischen zwei Sprachen sind gerade die ähnlichen
          wichtig.
        </p>
        <p>
          Du kannst die Ergebnisse alphabetisch, nach Reimreinheit oder nach
          Häufigkeit sortieren. „Ausgewogen“ verrechnet Reinheit und Häufigkeit
          miteinander.
        </p>

        {/* ── Die Daten ── */}
        <h2 id="die-daten">Die Daten</h2>
        <p>
          Die Datenbank enthält mehrere hunderttausend Wörter aus Deutsch und
          Englisch. Weitere Sprachen sind geplant. Wörter, Wortarten und
          Flexionsformen stammen aus <strong>Wiktionary</strong>, dem freien
          Wörterbuch. Die Angaben zur Häufigkeit kommen aus Textsammlungen wie
          Untertiteln und Webseiten.
        </p>
        <p>
          Viele deutsche Synonyme kommen von{" "}
          <a
            href="https://www.openthesaurus.de"
            target="_blank"
            rel="noopener noreferrer"
          >
            OpenThesaurus
          </a>
          , einem freien Wörterbuch, an dem jeder mitschreiben kann.
        </p>
        <p>
          Steht in Wiktionary eine Aussprache, übernimmt Reimwelt sie. Fehlt
          sie, erzeugt das Open-Source-Programm <strong>espeak-ng</strong> eine
          IPA-Schreibung. Das klappt meistens gut, bei seltenen, fremdsprachigen
          oder unregelmäßigen Wörtern aber nicht immer.
        </p>

        {/* ── Was Reimwelt kann ── */}
        <h2 id="was-reimwelt-kann">Was Reimwelt kann</h2>
        <ul>
          <li>
            Reime über Sprachgrenzen hinweg finden, zum Beispiel englische
            Wörter, die auf ein deutsches reimen
          </li>
          <li>
            Nach Silbenzahl, Wortart (Nomen, Verb, Adjektiv …) und Metrum
            (Jambus, Trochäus …) filtern
          </li>

          <li>
            Zu jedem Wort IPA, Betonungsmuster, Flexionsformen und Synonyme
            anzeigen
          </li>
          <li>
            Alle Wörter mit einer bestimmten Endung auflisten, etwa{" "}
            <em>-heit</em> oder <em>-ung</em>
          </li>
          <li>
            Dir beim <Link to="/dichten">Dichten</Link> Silben und Betonung
            zeigen und das fehlende Reimwort suchen
          </li>
        </ul>

        {/* ── Grenzen & Schwächen ── */}
        <h2 id="grenzen">Grenzen &amp; Schwächen</h2>
        <p>
          Manche Treffer werden dich wundern. Meistens steckt eine dieser vier
          Ursachen dahinter.
        </p>

        <h3>Homographe</h3>
        <p>
          Manche deutschen Wörter werden je nach Bedeutung unterschiedlich
          betont und ausgesprochen: <em>„modern“</em> ist als Adjektiv
          [moˈdɛʁn], als Verb (verrotten) aber [ˈmoːdɐn]. Die Datenbank kann nur{" "}
          <em>eine</em> Aussprache pro Wort speichern; die andere geht verloren.
        </p>

        <h3>IPA-Ungenauigkeiten</h3>
        <p>
          Bei Fremdwörtern, Eigennamen und seltenen Wörtern liegt die
          automatische Transkription manchmal daneben. Dann tauchen falsche
          Treffer auf, oder passende Reime fehlen.
        </p>

        <h3>Fehlende Frequenzdaten</h3>
        <p>
          Für sehr seltene, veraltete oder fachsprachliche Wörter gibt es keine
          verlässlichen Häufigkeitswerte. Sie bekommen einen Standardwert und
          rutschen bei der Sortierung nach Häufigkeit oft nach unten.
        </p>

        <h3>Reimwelt kennt keine Bedeutungen</h3>
        <p>
          Reimwelt weiß, wie Wörter klingen, aber nicht, was sie bedeuten.{" "}
          <em>„schön“</em> und <em>„Gestöhn“</em> reimen sich einwandfrei. Ob
          das inhaltlich eine gute Idee ist, liegt ganz allein bei dir.
        </p>

        <div className="wissen-callout">
          <p>
            Dir fehlt ein Reim, der eigentlich da sein müsste? Oft ist das Wort
            ein Homograph. Was du dann tun kannst, steht auf der{" "}
            <Link to="/wissenswelt/homographe">Homographe-Seite</Link>.
          </p>
        </div>

        {/* ── Karten ── */}
        <div className="wissen-section-divider">
          <span className="wissen-section-divider-label">Weiterlesen</span>
        </div>

        <div className="wissen-cards-grid">
          <Link to="/wissenswelt/reimen" className="wissen-card">
            <span className="wissen-card-title">Was ist ein Reim?</span>
            <span className="wissen-card-desc">
              Reine, unreine und rührende Reime, dazu Paarreim, Kreuzreim und
              umarmender Reim.
            </span>
          </Link>

          <Link to="/wissenswelt/homographe" className="wissen-card">
            <span className="wissen-card-title">Homographe</span>
            <span className="wissen-card-desc">
              Gleich geschrieben, verschieden ausgesprochen, und was das mit
              deinen Suchergebnissen macht.
            </span>
          </Link>

          <Link to="/wissenswelt/metrum" className="wissen-card">
            <span className="wissen-card-title">Metrum &amp; Rhythmus</span>
            <span className="wissen-card-desc">
              Jambus, Trochäus, Daktylus und Anapäst, Silbe für Silbe an echten
              Versen gezeigt.
            </span>
          </Link>

          <Link to="/wissenswelt/gedichtformen" className="wissen-card">
            <span className="wissen-card-title">Gedichtformen</span>
            <span className="wissen-card-desc">
              Haiku, Elfchen, Limerick, Sonett und drei weitere Formen, mit
              Beispielen und Vorlagen zum Losschreiben.
            </span>
          </Link>

          <Link to="/wissenswelt/ipa" className="wissen-card">
            <span className="wissen-card-title">IPA-Lautschrift</span>
            <span className="wissen-card-desc">
              Was ʃ, ŋ und ə bedeuten und wie du die Lautschrift in Reimwelt
              liest.
            </span>
          </Link>
        </div>
      </div>
    </div>
  );
}
