"use client";

import React from "react";
import { Link } from "../../router.jsx";
import { POEM_FORMS } from "../../poemForms.js";
import { MeterDots, WissenToc } from "./_widgets.jsx";

// Table-of-contents entries: `id` matches the <h2 id> below and the form ids in
// poemForms.js, which the editor links to.
const SECTIONS = [
  { id: "ueberblick", label: "Überblick" },
  ...POEM_FORMS.map((f) => ({ id: f.id, label: f.name })),
  { id: "vorlagen", label: "Vorlagen benutzen" },
];

// Each line is [tag, text]. A letter marks the rhyme, a number the syllables
// (or words). `null` is a stanza break.
const VERSES = {
  haiku: [
    ["5", "Ein alter Weiher."],
    ["7", "Ein Frosch springt vom Rand hinein."],
    ["5", "Da, das Wasser klingt."],
  ],
  tanka: [
    ["5", "Regen seit Stunden."],
    ["7", "Auf dem Balkon die Stühle"],
    ["5", "stehn wie bestellt da."],
    ["7", "Ich koche Tee für zwei und"],
    ["7", "trinke die zweite Tasse."],
  ],
  elfchen: [
    ["1", "Montag"],
    ["2", "Kaffee kalt"],
    ["3", "Der Bus fährt"],
    ["4", "Ich winke ihm hinterher"],
    ["1", "Regenwetter"],
  ],
  limerick: [
    ["a", "Es suchte ein Dichter aus Plauen"],
    ["a", "drei Nächte ein Reimwort auf „Frauen“."],
    ["b", "Er fand es um vier,"],
    ["b", "verschüttete Bier"],
    ["a", "und konnte der Schrift nicht mehr trauen."],
  ],
  volkslied: [
    ["a", "Es war, als hätt’ der Himmel"],
    ["b", "Die Erde still geküßt,"],
    ["a", "Daß sie im Blütenschimmer"],
    ["b", "Von ihm nun träumen müßt’."],
  ],
  stanze: [
    ["a", "Ihr naht euch wieder, schwankende Gestalten,"],
    ["b", "Die früh sich einst dem trüben Blick gezeigt."],
    ["a", "Versuch’ ich wohl, euch diesmal festzuhalten?"],
    ["b", "Fühl’ ich mein Herz noch jenem Wahn geneigt?"],
    ["a", "Ihr drängt euch zu! nun gut, so mögt ihr walten,"],
    ["b", "Wie ihr aus Dunst und Nebel um mich steigt;"],
    ["c", "Mein Busen fühlt sich jugendlich erschüttert"],
    ["c", "Vom Zauberhauch, der euren Zug umwittert."],
  ],
  sonett: [
    ["a", "Wir kannten nicht sein unerhörtes Haupt,"],
    ["b", "darin die Augenäpfel reiften. Aber"],
    ["b", "sein Torso glüht noch wie ein Kandelaber,"],
    ["a", "in dem sein Schauen, nur zurückgeschraubt,"],
  ],
};

function Verse({ form, children }) {
  return (
    <figure className="wissen-verse">
      {VERSES[form].map(([tag, text]) => (
        <div key={text} className="wissen-verse-line">
          <span
            className={`wissen-rhyme-tag ${/\d/.test(tag) ? "is-count" : `is-${tag}`}`}
          >
            {tag}
          </span>
          <span>{text}</span>
        </div>
      ))}
      {children && (
        <figcaption className="wissen-verse-cite">{children}</figcaption>
      )}
    </figure>
  );
}

function WriteLink({ form, children }) {
  return (
    <p>
      <Link to={`/dichten?form=${form}`}>{children}</Link>
    </p>
  );
}

export default function GedichtformenPage() {
  return (
    <div className="wissen-layout">
      <WissenToc sections={SECTIONS} />
      <div className="wissen-page">
        <header className="wissen-hero">
          <Link to="/wissenswelt" className="wissen-breadcrumb">
            ← Wissenswelt
          </Link>
          <h1>Gedichtformen</h1>
          <p className="wissen-lead">
            Sieben Formen mit festem Bauplan, vom Haiku mit 17 Silben bis zum
            Sonett mit 14 Versen. Zu jeder gibt es ein Beispiel und eine Vorlage
            zum Losschreiben.
          </p>
        </header>

        {/* ── Überblick ── */}
        <h2 id="ueberblick">Überblick</h2>
        <p>
          Manche Formen zählen Silben, eine zählt Wörter, und die gereimten
          geben zusätzlich ein Versmaß vor. Was Jambus und Hebung bedeuten,
          steht unter{" "}
          <Link to="/wissenswelt/metrum">Metrum &amp; Rhythmus</Link>.
        </p>
        <div
          className="meter-condensed-table meter-condensed-table--two"
          role="table"
          aria-label="Gedichtformen im Überblick"
        >
          {POEM_FORMS.map((f) => (
            <div key={f.id} className="meter-condensed-row" role="row">
              <span className="meter-condensed-name" role="cell">
                {f.name}
              </span>
              <span className="meter-condensed-note" role="cell">
                {f.short}
              </span>
            </div>
          ))}
        </div>

        {/* ── Haiku ── */}
        <h2 id="haiku">Haiku</h2>
        <p>
          Ein Haiku kommt aus Japan, hat 5, 7 und 5 Silben und hält einen
          einzigen Moment fest. Traditionell verrät ein Wort darin die
          Jahreszeit. Beim berühmtesten Haiku überhaupt ist das der Frosch, er
          steht für den Frühling.
        </p>
        <Verse form="haiku">
          Matsuo Bashō, 1686, frei übertragen von Reimwelt
        </Verse>
        <p>
          Im Japanischen werden Moren gezählt, und die sind oft kürzer als eine
          deutsche Silbe. In 17 deutsche Silben passt deshalb mehr hinein als in
          das Original. Wenn deins mit 14 fertig ist, lass es so.
        </p>
        <WriteLink form="haiku">Ein Haiku schreiben</WriteLink>

        {/* ── Tanka ── */}
        <h2 id="tanka">Tanka</h2>
        <p>
          Das Tanka ist älter als das Haiku und hat zwei Verse mehr: 5, 7, 5, 7
          und 7 Silben. Die ersten drei Verse zeigen ein Bild, die letzten
          beiden antworten darauf, oft mit einem Gefühl.
        </p>
        <Verse form="tanka">Beispiel von Reimwelt</Verse>
        <p>
          Beide Formen sind verwandt. In Japan dichteten mehrere Leute
          gemeinsam lange Ketten aus solchen Strophen, und deren Eröffnung mit 5,
          7 und 5 Silben wurde später als Haiku selbstständig.
        </p>
        <WriteLink form="tanka">Ein Tanka schreiben</WriteLink>

        {/* ── Elfchen ── */}
        <h2 id="elfchen">Elfchen</h2>
        <p>
          Elf Wörter auf fünf Verse: eins, zwei, drei, vier und wieder eins. Die
          Silben sind egal, „Donaudampfschifffahrt“ zählt genauso viel wie „Ei“.
          Die Form stammt aus den Niederlanden, dort heißt sie <em>elfje</em>.
        </p>
        <Verse form="elfchen">Beispiel von Reimwelt</Verse>
        <p>
          In der Schule bekommt oft jeder Vers eine Aufgabe. Der erste nennt ein
          Ding oder eine Farbe, der zweite und dritte beschreiben es, der vierte
          erzählt etwas über dich und das letzte Wort schließt ab.
        </p>
        <WriteLink form="elfchen">Ein Elfchen schreiben</WriteLink>

        {/* ── Limerick ── */}
        <h2 id="limerick">Limerick</h2>
        <p>
          Fünf Verse, Reimschema aabba, und am Ende geht es für jemanden schlecht
          aus. Der erste Vers stellt meistens eine Person und ihren Wohnort vor,
          am besten einen, auf den sich etwas reimt.
        </p>
        <Verse form="limerick">Beispiel von Reimwelt</Verse>
        <p>
          Die Verse 1, 2 und 5 haben drei Hebungen{" "}
          <MeterDots pattern="010010010" label="Lange Verse" />, die beiden
          mittleren nur zwei <MeterDots pattern="01001" label="Kurze Verse" />.
          Dadurch zieht das Tempo kurz vor der Pointe an. Bekannt gemacht hat
          diese Art Gedicht der Engländer Edward Lear mit seinem{" "}
          <em>Book of Nonsense</em> von 1846. Der Name erinnert an die irische
          Stadt Limerick, aber wie sie zu der Ehre kam, ist nicht geklärt.
        </p>
        <WriteLink form="limerick">Einen Limerick schreiben</WriteLink>

        {/* ── Volksliedstrophe ── */}
        <h2 id="volkslied">Volksliedstrophe</h2>
        <p>
          Vier kurze Verse im Kreuzreim, jeder mit drei Hebungen. Die Verse 1 und
          3 enden unbetont <MeterDots pattern="0101010" label="Verse 1 und 3" />
          , die Verse 2 und 4 betont{" "}
          <MeterDots pattern="010101" label="Verse 2 und 4" />. Das lässt sich
          leicht singen, und Dichter wie Eichendorff und Heine haben die Strophe
          ständig benutzt.
        </p>
        <Verse form="volkslied">
          Joseph von Eichendorff, <cite>Mondnacht</cite>
        </Verse>
        <p>
          „Himmel“ und „Schimmer“ reimen sich nur ungefähr. Eichendorff hat das
          nicht gestört. Mehr zu solchen Fällen steht unter{" "}
          <Link to="/wissenswelt/reimen">Was ist ein Reim?</Link>
        </p>
        <WriteLink form="volkslied">Eine Volksliedstrophe schreiben</WriteLink>

        {/* ── Stanze ── */}
        <h2 id="stanze">Stanze</h2>
        <p>
          Acht Verse im fünfhebigen Jambus. Sechs davon wechseln sich im
          Kreuzreim ab, dann folgt ein Paarreim, der die Strophe abschließt oder
          ihr widerspricht. In Italien heißt sie <em>ottava rima</em>, und Ariost
          hat ein ganzes Epos darin geschrieben, den <em>Rasenden Roland</em>.
          Goethe eröffnet damit den <em>Faust</em>.
        </p>
        <Verse form="stanze">
          Johann Wolfgang von Goethe, <cite>Faust I, Zueignung</cite>
        </Verse>
        <WriteLink form="stanze">Eine Stanze schreiben</WriteLink>

        {/* ── Sonett ── */}
        <h2 id="sonett">Sonett</h2>
        <p>
          Vierzehn Verse, aufgeteilt in zwei Quartette mit je vier und zwei
          Terzette mit je drei Versen. Die Form entstand im 13. Jahrhundert in
          Italien. Die Quartette reimen sich dort abba abba, bei den Terzetten
          gibt es mehrere Möglichkeiten, die Vorlage in Reimwelt benutzt cdc dcd.
          Oft kippt zwischen den beiden Hälften der Gedanke.
        </p>
        <Verse form="sonett">
          Rainer Maria Rilke, <cite>Archaïscher Torso Apollos</cite>, erstes
          Quartett
        </Verse>
        <p>
          Rilke wechselt zwischen zehn und elf Silben, je nachdem, ob ein Vers
          betont oder unbetont endet. Die Vorlage zeigt überall elf. Eine Silbe
          weniger am Schluss ist also kein Fehler.
        </p>
        <p>
          Shakespeare baute seine Sonette anders, mit drei Vierzeilern und einem
          Paarreim am Ende: abab cdcd efef gg.
        </p>
        <WriteLink form="sonett">Ein Sonett schreiben</WriteLink>

        {/* ── Vorlagen ── */}
        <h2 id="vorlagen">Vorlagen benutzen</h2>
        <p>
          Unter <Link to="/dichten">Dichten</Link> kannst du jede dieser Formen
          auswählen. Reimwelt zeichnet dann blass vor, wie viele Silben oder
          Wörter noch kommen: ein Akzent für betont, ein Punkt für unbetont. Du
          kannst jederzeit davon abweichen, der Text wird nie abgeschnitten.
        </p>
        <p>
          Fehlt am Versende ein Reimwort, klick auf die Lupe neben dem Vers. Die
          Suche kennt schon das Wort, auf das es sich reimen soll, und zeigt
          zuerst Treffer mit der passenden Silbenzahl und Betonung.
        </p>

        <div className="wissen-cta-row">
          <Link to="/dichten" className="wissen-cta-btn">
            Gedicht schreiben →
          </Link>
        </div>

        <div className="wissen-also">
          <p className="wissen-also-title">Siehe auch</p>
          <div className="wissen-also-links">
            <Link to="/wissenswelt/metrum" className="wissen-also-link">
              <img src="/icons/Metrum.svg" alt="" /> Metrum &amp; Rhythmus
            </Link>
            <Link to="/wissenswelt/reimen" className="wissen-also-link">
              <img src="/icons/Reim.svg" alt="" /> Was ist ein Reim?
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
