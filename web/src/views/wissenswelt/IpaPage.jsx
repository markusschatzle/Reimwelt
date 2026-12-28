"use client";

import React from "react";
import { Link } from "../../router.jsx";
import { InfoIcon, WissenToc } from "./_widgets.jsx";
const homographIcon = "/icons/Homograph.svg";
const metrumIcon = "/icons/Metrum.svg";

// Table-of-contents entries — `id` matches the matching <h2 id> below.
const SECTIONS = [
  { id: "was-ist-ipa", label: "Was ist das IPA?" },
  { id: "warum-ipa", label: "Warum Reimwelt IPA nutzt" },
  { id: "wo-ipa", label: "Wo du IPA siehst" },
  { id: "kurzvokale", label: "Kurze Vokale" },
  { id: "langvokale", label: "Lange Vokale" },
  { id: "diphthonge", label: "Diphthonge" },
  { id: "konsonanten", label: "Wichtige Konsonanten" },
  { id: "variation", label: "Viele Aussprachen" },
];

// ---------------------------------------------------------------------------
// IPA symbol tables
// ---------------------------------------------------------------------------

const VOKALE_KURZ = [
  { symbol: "ɪ", example: "Stimme", ipa: "[ˈʃtɪmə]", note: "kurzes i" },
  { symbol: "ʊ", example: "Mutter", ipa: "[ˈmʊtɐ]", note: "kurzes u" },
  { symbol: "ɛ", example: "Bett", ipa: "[bɛt]", note: "kurzes e/ä" },
  { symbol: "ɔ", example: "Kopf", ipa: "[kɔpf]", note: "kurzes o" },
  { symbol: "a", example: "Bass", ipa: "[bas]", note: "kurzes a" },
  {
    symbol: "ə",
    example: "bitte",
    ipa: "[ˈbɪtə]",
    note: "Schwa (unbetontes e)",
  },
  {
    symbol: "ɐ",
    example: "Mutter",
    ipa: "[ˈmʊtɐ]",
    note: "R-Vokal (unbetontes er)",
  },
];

const VOKALE_LANG = [
  { symbol: "iː", example: "Miene", ipa: "[ˈmiːnə]", note: "langes i" },
  { symbol: "eː", example: "See", ipa: "[zeː]", note: "langes e" },
  { symbol: "aː", example: "Hase", ipa: "[ˈhaːzə]", note: "langes a" },
  { symbol: "oː", example: "Boot", ipa: "[boːt]", note: "langes o" },
  { symbol: "uː", example: "Schule", ipa: "[ˈʃuːlə]", note: "langes u" },
  { symbol: "øː", example: "Höhe", ipa: "[ˈhøːə]", note: "langes ö" },
  { symbol: "yː", example: "Hüte", ipa: "[ˈhyːtə]", note: "langes ü" },
];

const DIPHTHONGE = [
  { symbol: "aɪ̯", example: "Eis", ipa: "[aɪ̯s]", note: "ei / ai" },
  { symbol: "aʊ̯", example: "Haus", ipa: "[haʊ̯s]", note: "au" },
  { symbol: "ɔʏ̯", example: "Häuser", ipa: "[ˈhɔʏ̯zɐ]", note: "eu / äu" },
];

const KONSONANTEN = [
  {
    symbol: "ç",
    example: "ich",
    ipa: "[ɪç]",
    note: "ich-Laut (nach i, e, ä …)",
  },
  {
    symbol: "x",
    example: "Bach",
    ipa: "[bax]",
    note: "ach-Laut (nach a, o, u)",
  },
  { symbol: "ʃ", example: "Schule", ipa: "[ˈʃuːlə]", note: "sch" },
  {
    symbol: "ʒ",
    example: "Journalist",
    ipa: "[ʒʊʁnaˈlɪst]",
    note: "stimmhaftes sch (Fremdwörter)",
  },
  {
    symbol: "ŋ",
    example: "singen",
    ipa: "[ˈzɪŋən]",
    note: "ng (nie getrennt gesprochen)",
  },
  { symbol: "ʁ", example: "Regen", ipa: "[ˈʁeːɡən]", note: "Rachen-R" },
  { symbol: "pf", example: "Pferd", ipa: "[pfɛʁt]", note: "Affrikata pf" },
  { symbol: "ts", example: "Zeit", ipa: "[tsaɪ̯t]", note: "Affrikata z" },
];

function IpaTable({ rows }) {
  return (
    <div className="ipa-table-wrap">
      <table className="ipa-table">
        <thead>
          <tr>
            <th scope="col">Symbol</th>
            <th scope="col">Beispielwort</th>
            <th scope="col">IPA</th>
            <th scope="col">Hinweis</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.symbol + r.example}>
              <td>
                <span className="ipa-symbol">{r.symbol}</span>
              </td>
              <td>{r.example}</td>
              <td>
                <span className="ipa-symbol" style={{ fontSize: "0.88rem" }}>
                  {r.ipa}
                </span>
              </td>
              <td>{r.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export default function IpaPage() {
  return (
    <div className="wissen-layout">
      <WissenToc sections={SECTIONS} />
      <div className="wissen-page">
        <header className="wissen-hero">
          <Link to="/wissenswelt" className="wissen-breadcrumb">
            ← Wissenswelt
          </Link>
          <h1>IPA-Lautschrift</h1>
          <p className="wissen-lead">
            Das Internationale Phonetische Alphabet schreibt auf, was dein Mund
            tatsächlich tut, egal, was die Rechtschreibung gern hätte.
          </p>
        </header>

        {/* ── Was ist IPA? ── */}
        <h2 id="was-ist-ipa">Was ist das IPA?</h2>
        <p>
          Das <strong>Internationale Phonetische Alphabet</strong> (IPA) ist ein
          Zeichensystem, mit dem sich die Aussprache jeder Sprache der Welt
          aufschreiben lässt. In der normalen Rechtschreibung kann ein Buchstabe
          für mehrere Laute stehen. Im IPA hat jeder Laut sein eigenes Zeichen.
        </p>
        <p>
          IPA-Transkriptionen stehen üblicherweise in eckigen Klammern:{" "}
          <span
            style={{ fontFamily: "var(--font-mono)", color: "var(--accent)" }}
          >
            [ˈhaʊ̯s]
          </span>{" "}
          für <em>Haus</em>. Ein kleines Häkchen{" "}
          <span
            style={{ fontFamily: "var(--font-mono)", color: "var(--accent)" }}
          >
            ˈ
          </span>{" "}
          vor einer Silbe zeigt an, dass diese betont wird.
        </p>

        {/* ── Warum Reimwelt IPA nutzt ── */}
        <h2 id="warum-ipa">Warum Reimwelt IPA nutzt</h2>
        <p>
          Aus der Schreibung allein lässt sich oft nicht ablesen, ob zwei Wörter
          reimen. Drei Beispiele:
        </p>
        <ul>
          <li>
            <em>„viel“</em> und <em>„Stil“</em> reimen sich, obwohl sie
            unterschiedlich enden (<em>-iel</em> und <em>-il</em>).
          </li>
          <li>
            <em>„Humor“</em> reimt auf <em>„Labor“</em>, aber auch auf{" "}
            <em>„Komfort“</em>, denn alle drei enden auf{" "}
            <span
              style={{ fontFamily: "var(--font-mono)", color: "var(--accent)" }}
            >
              -oːɐ
            </span>
            .
          </li>
          <li>
            Das deutsche <em>„Eier“</em> reimt auf das englische <em>„fire“</em>
            . An den Buchstaben sieht man das nicht.
          </li>
        </ul>

        {/* ── Wo IPA erscheint ── */}
        <h2 id="wo-ipa">Wo du IPA in Reimwelt siehst</h2>
        <ul>
          <li>
            <strong>Suchleiste:</strong> Nach einer Suche steht rechts die
            IPA-Transkription deines Wortes.
          </li>
          <li>
            <strong>Detailpanel:</strong> Klickst du bei einem Treffer auf das{" "}
            <InfoIcon />
            -Symbol, siehst du die vollständige IPA-Schreibung mit Betonung.
          </li>
          <li>
            <strong>Reimteil:</strong> Über den Suchergebnissen steht gelb
            markiert der Lautabschnitt, auf den gereimt wird.
          </li>
        </ul>

        {/* ── Tabellen ── */}
        <h2 id="kurzvokale">Kurze Vokale</h2>
        <IpaTable rows={VOKALE_KURZ} />

        <h2 id="langvokale">Lange Vokale</h2>
        <IpaTable rows={VOKALE_LANG} />

        <h2 id="diphthonge">Diphthonge</h2>
        <p>
          Diphthonge sind Doppelvokale: zwei Vokale, die innerhalb einer Silbe
          ineinandergleiten.
        </p>
        <IpaTable rows={DIPHTHONGE} />

        <h2 id="konsonanten">Wichtige Konsonanten</h2>
        <p>
          Die meisten Konsonanten sehen im IPA aus wie gewohnt. Diese hier
          nicht:
        </p>
        <IpaTable rows={KONSONANTEN} />

        {/* ── Variation ── */}
        <h2 id="variation">Eine Schreibweise, viele Aussprachen</h2>
        <p>
          {" "}
          <em>Die eine</em> richtige Aussprache gibt es oft gar nicht. Wie ein
          Wort klingt, hängt von Dialekt, Region und sogar der Sprechsituation
          ab. Reimwelt kann pro Wort aber nur <strong>eine</strong>{" "}
          IPA-Transkription speichern, in der Regel die überregionale
          Standardlautung. Dein Sprachgefühl darf davon abweichen.
        </p>
        <p>
          Zum Beispiel bei der Endung <em>-ig</em>: In der Standardlautung wird
          sie als <span className="ipa-symbol">[ɪç]</span> gesprochen, dann
          reimt <em>lustig</em> sauber auf <em>möglich</em>:
        </p>
        <div className="wissen-examples">
          <div className="wissen-example-row">
            <span className="wissen-example-word">
              lustig
              <span className="wissen-example-tag">Standard</span>
            </span>
            <span className="wissen-example-ipa">[ˈlʊstɪç]</span>
            <span className="wissen-example-gloss">
              reimt auf möglich [ˈmøːklɪç]
            </span>
          </div>
          <div className="wissen-example-row">
            <span className="wissen-example-word">
              lustig
              <span className="wissen-example-tag">süddt. / öster.</span>
            </span>
            <span className="wissen-example-ipa">[ˈlʊstɪk]</span>
            <span className="wissen-example-gloss">
              mit hartem g; reimt <em>nicht</em> auf möglich
            </span>
          </div>
        </div>
        <p>
          Spricht jemand das <em>g</em> hingegen hart aus{" "}
          <span className="ipa-symbol">[ˈlʊstɪk]</span>, wie in weiten Teilen
          Süddeutschlands, Österreichs und der Schweiz, ist der Reim auf{" "}
          <em>möglich</em> dahin. Beide Aussprachen sind völlig korrekt.
          Reimwelt muss sich trotzdem für eine entscheiden und liegt damit für
          einen Teil der Sprecher zwangsläufig daneben.
        </p>

        {/* ── Tipp ── */}
        <div className="wissen-callout">
          <p>
            Ein Reimvorschlag klingt seltsam? Vergleiche die IPA im Detailpanel
            mit deiner Aussprache. Weicht sie ab, ist das Wort vielleicht ein{" "}
            <Link to="/wissenswelt/homographe">Homograph</Link>, oder die
            Transkription wurde automatisch erzeugt und ist falsch.
          </p>
        </div>

        {/* ── CTA ── */}
        <div className="wissen-cta-row">
          <Link to="/reime" className="wissen-cta-btn">
            Reime suchen →
          </Link>
        </div>

        {/* ── Siehe auch ── */}
        <div className="wissen-also">
          <p className="wissen-also-title">Siehe auch</p>
          <div className="wissen-also-links">
            <Link to="/wissenswelt/homographe" className="wissen-also-link">
              <img src={homographIcon} alt="" /> Homographe
            </Link>
            <Link to="/wissenswelt/metrum" className="wissen-also-link">
              <img src={metrumIcon} alt="" style={{ height: "0.65rem" }} />{" "}
              Metrum &amp; Rhythmus
            </Link>
            <Link to="/wissenswelt" className="wissen-also-link">
              ← Wissenswelt
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
