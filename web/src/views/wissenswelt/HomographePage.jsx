"use client";

import React from "react";
import { Link } from "../../router.jsx";
import { MeterDots, InfoIcon, WissenToc } from "./_widgets.jsx";
const reimIcon = "/icons/Reim.svg";
const ipaIcon = "/icons/IPA.svg";

// Table-of-contents entries — `id` matches the matching <h2 id> below.
const SECTIONS = [
  { id: "was-sind-homographe", label: "Was sind Homographe?" },
  { id: "beispiele", label: "Beispiele aus dem Deutschen" },
  { id: "auswirkung", label: "Auswirkung auf die Reimsuche" },
  { id: "erkennen", label: "Woran erkennst du eins?" },
  { id: "ipa-fehler", label: "Zusammenhang mit IPA-Fehlern" },
];

// One reading of a homograph: word + reading label, IPA, meter dots, gloss.
function Reading({ word, tag, ipa, pattern, gloss }) {
  return (
    <div className="wissen-example-row">
      <span className="wissen-example-word">
        {word}
        <span className="wissen-example-tag">{tag}</span>
      </span>
      <span className="wissen-example-ipa">{ipa}</span>
      <span className="wissen-example-meter">
        <MeterDots pattern={pattern} label={`${word} (${tag})`} />
      </span>
      <span className="wissen-example-gloss">{gloss}</span>
    </div>
  );
}

export default function HomographePage() {
  return (
    <div className="wissen-layout">
      <WissenToc sections={SECTIONS} />
      <div className="wissen-page">
        <header className="wissen-hero">
          <Link to="/wissenswelt" className="wissen-breadcrumb">
            ← Wissenswelt
          </Link>
          <h1>Homographe</h1>
          <p className="wissen-lead">
            Homographe sehen gleich aus und klingen verschieden. Der Reimsuche
            tanzen sie damit gehörig auf der Nase herum.
          </p>
        </header>

        {/* ── Definition ── */}
        <h2 id="was-sind-homographe">Was sind Homographe?</h2>
        <p>
          Homographe sind Wörter, die gleich geschrieben, aber je nach Bedeutung
          verschieden ausgesprochen werden.
        </p>
        <p>
          Der Unterschied liegt oft in der <strong>Betonung</strong>: Wandert
          sie auf eine andere Silbe, verschiebt sich auch der Reimteil, und es
          kommen ganz andere Reimwörter infrage. Im Schriftbild ist davon nichts
          zu sehen.
        </p>

        {/* ── Beispiele ── */}
        <h2 id="beispiele">Beispiele aus dem Deutschen</h2>
        <p>
          Ein gefüllter Kreis steht für eine betonte Silbe, ein leerer für eine
          unbetonte.
        </p>

        <h3>modern</h3>
        <div className="wissen-examples">
          <Reading
            word="modérn"
            tag="Adjektiv"
            ipa="[moˈdɛʁn]"
            pattern="01"
            gloss="zeitgemäß, aktuell"
          />
          <Reading
            word="módern"
            tag="Verb"
            ipa="[ˈmoːdɐn]"
            pattern="10"
            gloss="verwesen, verrotten"
          />
        </div>
        <p>
          Das Adjektiv ist auf der zweiten Silbe betont und reimt auf{" "}
          <em>intern, extern, Kern</em>. Das Verb ist auf der ersten betont und
          reimt auf <em>lodern</em>. Etwas kann also durchaus modern{" "}
          <em>und</em> am Modern sein.
        </p>

        <h3>Tenor</h3>
        <div className="wissen-examples">
          <Reading
            word="Ténor"
            tag="Inhalt"
            ipa="[ˈteːnoʁ]"
            pattern="10"
            gloss="Grundaussage, Sinngehalt eines Textes"
          />
          <Reading
            word="Tenór"
            tag="Sänger"
            ipa="[teˈnoːɐ̯]"
            pattern="01"
            gloss="hohe Männerstimme"
          />
        </div>
        <p>
          Der Inhalt-„Tenor“ reimt auf <em>Mentor, Viktor, Sponsor</em>{" "}
          (Betonung vorne). Der Sänger-„Tenor“ reimt auf{" "}
          <em>Komfort, Tresor, hervor</em> (Betonung hinten). Die beiden reimen
          nicht einmal aufeinander.
        </p>

        <h3>umfahren</h3>
        <div className="wissen-examples">
          <Reading
            word="úmfahren"
            tag="trennbar"
            ipa="[ˈʊmfaːʁən]"
            pattern="100"
            gloss="jemanden über den Haufen fahren"
          />
          <Reading
            word="umfáhren"
            tag="untrennbar"
            ipa="[ʊmˈfaːʁən]"
            pattern="010"
            gloss="um ein Hindernis herumfahren"
          />
        </div>
        <p>
          Betont man die erste Silbe (<em>úmfahren</em>), fährt man jemanden um.
          Betont man die zweite (<em>umfáhren</em>), fährt man höflich
          drumherum, ein für den Fußgänger durchaus relevanter Unterschied. Auch
          die Reime ändern sich: <em>umfáhren</em> reimt auf{" "}
          <em>fahren, Scharen, sparen</em>; bei <em>úmfahren</em> bleibt kaum
          ein Reimpartner übrig.
        </p>

        {/* ── Auswirkung ── */}
        <h2 id="auswirkung">Auswirkung auf die Reimsuche</h2>
        <p>
          {" "}
          Reimwelt kann pro Wort nur eine IPA-Transkription speichern. Bei
          Homographen ist das in der Regel die häufigere oder die in Wiktionary
          zuerst eingetragene Aussprache. Die andere fehlt. Suchst du also Reime
          auf <em>„modern“</em> im Sinne von verrotten, bekommst du
          möglicherweise trotzdem die Reime des Adjektivs serviert. Oder
          umgekehrt.
        </p>

        <div className="wissen-callout">
          <p>
            So kommst du trotzdem ans Ziel: Suche nach einem eindeutigen Wort,
            das so klingt wie das gemeinte. Mit <em>„intern“</em> statt{" "}
            <em>„modern“</em> bekommst du die Reime auf <em>-ɛʁn</em>.
          </p>
        </div>

        {/* ── Erkennungsmerkmale ── */}
        <h2 id="erkennen">Woran erkennst du ein Homograph?</h2>
        <ul>
          <li>
            Das Wort hat zwei klar verschiedene Bedeutungen oder Wortarten, etwa
            Verb und Adjektiv.
          </li>
          <li>
            Die Reime passen nicht zu der Aussprache, die du im Kopf hast.
          </li>
          <li>
            Die gespeicherte IPA ist eine andere als deine. Du findest sie im
            Detailpanel, wenn du bei einem Treffer auf das <InfoIcon />
            -Symbol klickst.
          </li>
        </ul>

        {/* ── IPA-Verbindung ── */}
        <h2 id="ipa-fehler">Zusammenhang mit IPA-Fehlern</h2>
        <p>
          Nicht jeder seltsame Treffer liegt an einem Homographen. Automatisch
          erzeugte IPA-Transkriptionen können auch bei eindeutigen Wörtern
          danebenliegen, besonders bei Fremdwörtern und Komposita. Dann gibt es
          nur <em>eine</em> korrekte Aussprache, und sie ist falsch gespeichert.
          Beim Homographen gibt es <em>zwei</em> korrekte, und die Datenbank
          muss sich für eine entscheiden.
        </p>

        {/* ── Siehe auch ── */}
        <div className="wissen-also">
          <p className="wissen-also-title">Siehe auch</p>
          <div className="wissen-also-links">
            <Link to="/wissenswelt/reimen" className="wissen-also-link">
              <img src={reimIcon} alt="" /> Was ist ein Reim?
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
