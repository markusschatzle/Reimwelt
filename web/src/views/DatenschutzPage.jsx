"use client";

import React from "react";

export default function DatenschutzPage() {
  return (
    <div className="static-page">
      <h1>Datenschutzerklärung</h1>
      <p className="static-subtitle">
        Informationen zum Umgang mit Ihren personenbezogenen Daten gemäß Art. 13
        DSGVO
      </p>

      <h2>Verantwortlicher</h2>
      <p>
        Markus Schätzle
        <br />
        Im Gässle 2<br />
        77948 Friesenheim
        <br />
        E-Mail: <a href="mailto:kontakt@reimwelt.de">kontakt@reimwelt.de</a>
      </p>

      <h2>Datenerfassung auf dieser Website</h2>
      <p>
        Beim Aufruf unserer Website werden durch den Webserver automatisch
        sogenannte Server-Log-Dateien erfasst. Dazu gehören unter anderem
        Browsertyp, Betriebssystem, Referrer-URL, IP-Adresse und Uhrzeit des
        Abrufs. Diese Daten werden ausschließlich zur technischen Bereitstellung
        des Dienstes genutzt und nicht mit anderen Datenquellen zusammengeführt.
      </p>

      <h2>Cookies & Einwilligung</h2>
      <p>
        Diese Website verwendet Cookies. Technisch notwendige Cookies (z. B. zur
        Speicherung Ihrer Cookie-Auswahl und der Designeinstellung) werden auf
        Grundlage unseres berechtigten Interesses gesetzt (Art. 6 Abs. 1 lit. f
        DSGVO). Alle anderen Cookies – insbesondere für Statistik und Marketing
        – werden ausschließlich mit Ihrer ausdrücklichen Einwilligung gesetzt
        (Art. 6 Abs. 1 lit. a DSGVO).
      </p>
      <p>
        Vor Erteilung Ihrer Einwilligung werden über{" "}
        <em>Google Consent Mode v2</em> keine Analyse- oder Werbe-Cookies
        gesetzt und keine personenbezogenen Daten zu diesem Zweck verarbeitet.
        Sie können Ihre Einwilligung jederzeit mit Wirkung für die Zukunft über
        den Link <em>„Cookie-Einstellungen“</em> im Seitenfuß widerrufen oder
        anpassen.
      </p>

      <h2>Google Analytics</h2>
      <p>
        Nach Ihrer Einwilligung nutzen wir Google Analytics 4, einen
        Webanalysedienst der Google Ireland Limited, Gordon House, Barrow
        Street, Dublin 4, Irland. Google Analytics verwendet Cookies, die eine
        Analyse der Benutzung der Website ermöglichen. Die erfassten
        Informationen werden in der Regel an Server von Google übertragen und
        dort gespeichert; dabei kann auch eine Übermittlung in die USA erfolgen.
        Rechtsgrundlage ist Ihre Einwilligung (Art. 6 Abs. 1 lit. a DSGVO). Die
        IP-Adresse wird von Google Analytics gekürzt verarbeitet.
      </p>

      <h2>Google Ads</h2>
      <p>
        Nach Ihrer Einwilligung verwenden wir Google Ads (Google Ireland
        Limited) zur Bewerbung unseres Angebots sowie zur Messung des
        Werbeerfolgs (Conversion-Tracking) und für Remarketing. Hierbei werden
        Cookies gesetzt, die eine Wiedererkennung Ihres Browsers ermöglichen.
        Dabei können Daten – auch an Google in den USA – übertragen werden.
        Rechtsgrundlage ist Ihre Einwilligung (Art. 6 Abs. 1 lit. a DSGVO).
      </p>
      <p>
        Soweit Daten in die USA übertragen werden, stützt sich Google u. a. auf
        das EU-US Data Privacy Framework sowie auf Standardvertragsklauseln.
        Weitere Informationen zum Datenschutz bei Google finden Sie unter{" "}
        <a
          href="https://policies.google.com/privacy"
          target="_blank"
          rel="noopener noreferrer"
        >
          policies.google.com/privacy
        </a>
        .
      </p>

      <h2>Suchanfragen</h2>
      <p>
        Eingaben in das Suchfeld (z. B. Wörter, die Sie reimen möchten) werden
        ausschließlich zur Bearbeitung Ihrer Anfrage an unseren Server
        übertragen und nicht dauerhaft gespeichert.
      </p>
      <p>
        Texte, die Sie auf der Seite „Dichten“ schreiben, werden nur im lokalen
        Speicher Ihres Browsers (localStorage) abgelegt. Um Silben und Betonung
        zu bestimmen, werden die darin vorkommenden Wörter einzeln an unseren
        Server übertragen und dort nicht dauerhaft gespeichert.
      </p>

      <h2>Schriftarten</h2>
      <p>
        Diese Website verwendet Web­schriftarten (Familjen Grotesk, DM Sans, Lora,
        JetBrains Mono), die auf unserem eigenen Server bereitgestellt werden.
        Es findet keine Verbindung zu Servern von Google oder anderen Dritten
        statt; Ihre IP-Adresse wird zu diesem Zweck nicht übertragen.
      </p>

      <h2>Ihre Rechte</h2>
      <p>Sie haben jederzeit das Recht auf:</p>
      <ul>
        <li>
          Auskunft über die zu Ihrer Person gespeicherten Daten (Art. 15 DSGVO)
        </li>
        <li>Berichtigung unrichtiger Daten (Art. 16 DSGVO)</li>
        <li>Löschung Ihrer Daten (Art. 17 DSGVO)</li>
        <li>Einschränkung der Verarbeitung (Art. 18 DSGVO)</li>
        <li>Datenübertragbarkeit (Art. 20 DSGVO)</li>
        <li>Widerspruch gegen die Verarbeitung (Art. 21 DSGVO)</li>
      </ul>
      <p>
        Zur Ausübung Ihrer Rechte wenden Sie sich bitte an:{" "}
        <a href="mailto:kontakt@reimwelt.de">kontakt@reimwelt.de</a>
      </p>

      <h2>Beschwerderecht</h2>
      <p>
        Sie haben das Recht, sich bei einer Aufsichtsbehörde für Datenschutz zu
        beschweren. Die für Sie zuständige Aufsichtsbehörde richtet sich nach
        Ihrem Wohnort bzw. Bundesland.
      </p>

      <h2>Änderungen dieser Erklärung</h2>
      <p>
        Wir behalten uns vor, diese Datenschutzerklärung bei Bedarf zu
        aktualisieren. Die jeweils aktuelle Version ist stets auf dieser Seite
        abrufbar.
      </p>

      <p>Stand: Juni 2026</p>
    </div>
  );
}
