import React from "react";

// The OpenThesaurus licence asks for its name and a link next to the data.
export default function ThesaurusCredit({ lang = "de" }) {
  return (
    <p className="thesaurus-credit">
      {lang === "en" ? "Synonyms from " : "Synonyme von "}
      <a href="https://www.openthesaurus.de" target="_blank" rel="noopener noreferrer">
        openthesaurus.de
      </a>
    </p>
  );
}
