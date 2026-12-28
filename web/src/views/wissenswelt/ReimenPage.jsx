"use client";

import React from "react";
import { Link } from "../../router.jsx";
import { WissenToc } from "./_widgets.jsx";
const metrumIcon = "/icons/Metrum.svg";
const ipaIcon = "/icons/IPA.svg";

// Table-of-contents entries — `id` matches the matching <h2 id> below.
const SECTIONS = [
  { id: "definition", label: "Definition" },
  { id: "reimarten", label: "Reimarten" },
  { id: "reimschemata", label: "Reimschemata" },
  { id: "fazit", label: "Weitere Spielarten" },
];

// Marks the rhyming part of a word in the colour of its scheme letter.
function Reim({ letter = "A", children }) {
  return (
    <span className={`reim-mark is-${letter.toLowerCase()}`}>{children}</span>
  );
}

// A real, attributed verse with per-line rhyme-scheme tags. `lines` is an array
// of [textBeforeRhyme, rhymingPart, textAfterRhyme, schemeLetter].
function VerseCard({ lines, author, work }) {
  return (
    <figure className="wissen-verse">
      {lines.map(([before, rhyme, after, letter], i) => (
        <div className="wissen-verse-line" key={i}>
          <span className={`wissen-rhyme-tag is-${letter.toLowerCase()}`}>
            {letter}
          </span>
          <span>
            {before}
            <Reim letter={letter}>{rhyme}</Reim>
            {after}
          </span>
        </div>
      ))}
      <figcaption className="wissen-verse-cite">
        {author}, <cite>{work}</cite>
      </figcaption>
    </figure>
  );
}

export default function ReimenPage() {
  return (
    <div className="wissen-layout">
      <WissenToc sections={SECTIONS} />
      <div className="wissen-page">
        <header className="wissen-hero">
          <Link to="/wissenswelt" className="wissen-breadcrumb">
            ← Wissenswelt
          </Link>
          <h1>Was ist ein Reim?</h1>
          <p className="wissen-lead">
            Erst die nüchterne Definition, dann die Reimarten und zum Schluss
            die Schemata, nach denen Dichter seit Jahrhunderten ihre Zeilen
            sortieren.
          </p>
        </header>

        {/* ── Definition ── */}
        <h2 id="definition">Definition</h2>
        <p>
          Ein Reim entsteht, wenn zwei Wörter oder Versenden ab dem letzten{" "}
          <strong>betonten Vokal</strong> gleich oder sehr ähnlich klingen.
          Alles davor, der sogenannte <em>Anlaut</em>, darf verschieden sein.
        </p>
        <p>
          Die Wörter <em>„Stein“</em> [ʃtaɪ̯n] und <em>„Wein“</em> [vaɪ̯n] reimen
          sich, weil beide ab dem Vokal <em>aɪ̯</em> identisch klingen. Der
          Anlaut (<em>ʃt-</em> und <em>v-</em>) ist verschieden, sonst wäre es
          bloß eine Wiederholung.
        </p>
        <p>
          Reimwelt prüft das anhand der IPA-Zeichen. Wie ein Wort geschrieben
          wird, spielt keine Rolle.
        </p>

        {/* ── Reimarten ── */}
        <h2 id="reimarten">Reimarten</h2>

        <h3>Reiner Reim</h3>
        <p>Die Laute ab dem betonten Vokal sind identisch.</p>
        <div className="wissen-examples">
          <div className="wissen-example-row">
            <span className="wissen-example-word">
              St<Reim>ein</Reim> / W<Reim>ein</Reim>
            </span>
            <span className="wissen-example-ipa">[aɪ̯n] / [aɪ̯n]</span>
            <span className="wissen-example-gloss">identischer Reimteil</span>
          </div>
          <div className="wissen-example-row">
            <span className="wissen-example-word">
              L<Reim>icht</Reim> / Ged<Reim>icht</Reim>
            </span>
            <span className="wissen-example-ipa">[lɪçt] / [ɡədɪçt]</span>
            <span className="wissen-example-gloss">-ɪçt stimmt überein</span>
          </div>
          <div className="wissen-example-row">
            <span className="wissen-example-word">
              Tr<Reim>aum</Reim> / R<Reim>aum</Reim>
            </span>
            <span className="wissen-example-ipa">[tʁaʊ̯m] / [ʁaʊ̯m]</span>
            <span className="wissen-example-gloss">-aʊ̯m stimmt überein</span>
          </div>
        </div>

        <h3>Unreiner Reim</h3>
        <p>
          Die Laute sind ähnlich, aber nicht identisch. In der Lyrik kommt das
          oft vor, und meistens klingt es natürlicher als ein erzwungener reiner
          Reim.
        </p>
        <div className="wissen-examples">
          <div className="wissen-example-row">
            <span className="wissen-example-word">Gott / Not</span>
            <span className="wissen-example-ipa">[ɡɔt] / [noːt]</span>
            <span className="wissen-example-gloss">
              ɔ ≈ oː (ähnlich, nicht gleich)
            </span>
          </div>
          <div className="wissen-example-row">
            <span className="wissen-example-word">Zeiten / bedeuten</span>
            <span className="wissen-example-ipa">[ˈtsaɪ̯tən] / [bəˈdɔʏ̯tən]</span>
            <span className="wissen-example-gloss">
              aɪ̯ ≈ ɔʏ̯ (ähnliche Diphthonge)
            </span>
          </div>
          <div className="wissen-example-row">
            <span className="wissen-example-word">Seele / Höhle</span>
            <span className="wissen-example-ipa">[ˈzeːlə] / [ˈhøːlə]</span>
            <span className="wissen-example-gloss">
              eː ≈ øː (ähnliche Zungenstellung)
            </span>
          </div>
        </div>

        <h3>Reicher Reim</h3>
        <p>
          Der Gleichklang beginnt schon bei der <em>vorletzten</em> betonten
          Silbe, der Reim umfasst also mindestens zwei betonte Silben. Das
          klingt eindringlich, wirkt aber leicht gekünstelt.
        </p>
        <div className="wissen-examples">
          <div className="wissen-example-row">
            <span className="wissen-example-word">
              Tugendreiche / Jugendstreiche
            </span>
            <span className="wissen-example-ipa">
              [ˈtuːɡəntˌʁaɪ̯çə] / [ˈjuːɡəntˌʃtʁaɪ̯çə]
            </span>
            <span className="wissen-example-gloss">ab „-gend-“ gleich</span>
          </div>
          <div className="wissen-example-row">
            <span className="wissen-example-word">
              drüber heben / drüber leben
            </span>
            <span className="wissen-example-ipa">
              [ˈdʁyːbɐ ˈheːbən] / [ˈdʁyːbɐ ˈleːbən]
            </span>
            <span className="wissen-example-gloss">
              „drüber“ komplett gleich + -eːbən
            </span>
          </div>
          <div className="wissen-example-row">
            <span className="wissen-example-word">
              abgeschrieben / angetrieben
            </span>
            <span className="wissen-example-ipa">
              [ˌapɡəˈʃʁiːbən] / [ˌanɡəˈtʁiːbən]
            </span>
            <span className="wissen-example-gloss">ab „-ge-“ gleich</span>
          </div>
        </div>

        <h3>Rührender Reim</h3>
        <p>
          Der Gleichklang beginnt <em>vor</em> dem letzten betonten Vokal, der
          Anlaut der Reimsilbe ist also in beiden Wörtern gleich. Das klingt oft
          wie ein Echo.
        </p>
        <p>
          Vom reichen Reim wird er nicht überall gleich abgegrenzt; manchmal
          werden beide Begriffe auch gleichgesetzt.
        </p>
        <div className="wissen-examples">
          <div className="wissen-example-row">
            <span className="wissen-example-word">traben / Graben</span>
            <span className="wissen-example-ipa">[ˈtʁaːbən] / [ˈɡʁaːbən]</span>
            <span className="wissen-example-gloss">-ʁaːbən gemeinsam</span>
          </div>
          <div className="wissen-example-row">
            <span className="wissen-example-word">blieben / lieben</span>
            <span className="wissen-example-ipa">[ˈbliːbən] / [ˈliːbən]</span>
            <span className="wissen-example-gloss">
              „lieben“ komplett in „blieben“ enthalten
            </span>
          </div>
        </div>

        <h3>Augenreim</h3>
        <p>
          Wörter, die sich im Schriftbild reimen, aber phonetisch nicht
          übereinstimmen. Im Deutschen relativ selten; im Englischen häufiger (
          <em>„love / move“</em>, [lʌv] / [muːv]).
        </p>
        <p>
          Reimwelt wertet Augenreime <strong>nicht als Reime</strong>, weil man
          sie nur sieht und nicht hört.
        </p>

        {/* ── Reimschemata ── */}
        <h2 id="reimschemata">Reimschemata</h2>
        <p>
          Reimschemata beschreiben, wie die Reime in einer Strophe angeordnet
          sind. Jeder Buchstabe steht für einen eigenen Klang. Die Beispiele
          kommen von Leuten, die das Reimen erwiesenermaßen beherrschten.
        </p>

        <h3>Paarreim (AABB)</h3>
        <p>Je zwei aufeinanderfolgende Zeilen reimen sich.</p>
        <VerseCard
          lines={[
            ["Mancher gibt sich viele M", "üh", ",", "A"],
            ["mit dem lieben Federv", "ieh", ";", "A"],
            ["einesteils der Eier w", "egen", ",", "B"],
            ["welche diese Vögel l", "egen", ".", "B"],
          ]}
          author="Wilhelm Busch"
          work="Max und Moritz"
        />

        <h3>Kreuzreim (ABAB)</h3>
        <p>Die erste Zeile reimt auf die dritte, die zweite auf die vierte.</p>
        <VerseCard
          lines={[
            ["Es war, als hätt der H", "immel", "", "A"],
            ["die Erde still gek", "üsst", ",", "B"],
            ["dass sie im Blütensch", "immer", "", "A"],
            ["von ihm nur träumen m", "üsst", ".", "B"],
          ]}
          author="Joseph von Eichendorff"
          work="Mondnacht"
        />

        <h3>Umarmender Reim (ABBA)</h3>
        <p>
          Die erste Zeile reimt auf die vierte, die zweite auf die dritte. Die
          A-Zeilen umarmen also die B-Zeilen.
        </p>
        <VerseCard
          lines={[
            [
              "Du siehst, wohin du siehst, nur Eitelkeit auf ",
              "Erden",
              ".",
              "A",
            ],
            ["Was dieser heute baut, reißt jener morgen ", "ein", ";", "B"],
            ["wo itzund Städte stehn, wird eine Wiese s", "ein", ",", "B"],
            [
              "auf der ein Schäferskind wird spielen mit den H",
              "erden",
              ".",
              "A",
            ],
          ]}
          author="Andreas Gryphius"
          work="Es ist alles eitel"
        />

        {/* ── Fazit ── */}
        <h2 id="fazit">Weitere Spielarten</h2>
        <p>
          Die Reimlehre kennt noch Dutzende weitere: den Schlagreim, den Inreim,
          den Kehrreim, den leoninischen Reim, Reime über Strophengrenzen
          hinweg. Und das ist nur das Deutsche. Wer tiefer graben will, findet
          in der Metrik und Stilistik ein Loch, das sehr lange nach unten führt.
        </p>
        <p>Um Reimpartner zu finden, reicht das hier aber vollkommen aus.</p>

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
            <Link to="/wissenswelt/metrum" className="wissen-also-link">
              <img src={metrumIcon} alt="" style={{ height: "0.65rem" }} />{" "}
              Metrum &amp; Rhythmus
            </Link>
            <Link to="/wissenswelt/ipa" className="wissen-also-link">
              <img src={ipaIcon} alt="" /> IPA-Lautschrift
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
