"use client";

import React from "react";
import Listbox, { Chevron } from "./Listbox.jsx";

export default function LangDropdown({ langs, value, onChange, label = "Sprache" }) {
  const current = langs.find((l) => l.code === value) || langs[0];

  // On phones the panel is fixed to the screen, below its button.
  function placePanel(button) {
    const rect = button.getBoundingClientRect();
    const root = document.documentElement.style;
    root.setProperty("--lang-panel-top", `${rect.bottom + 6}px`);
    root.setProperty("--lang-panel-left", `${rect.left + rect.width / 2}px`);
  }

  return (
    <div className="lang-dropdown-group">
      <span className="lang-label" aria-hidden="true">{label}</span>
      <Listbox
        label={label}
        value={current.code}
        valueText={current.label}
        onChange={onChange}
        onOpen={placePanel}
        lockScroll
        triggerClass="lang-trigger"
        panelClass="lang-dropdown-panel"
        optionClass="lang-option"
        options={langs.map((l) => ({
          value: l.code,
          text: l.label,
          node: (
            <>
              <span className="lang-option-code" aria-hidden="true">{l.code}</span>
              <span className="lang-option-label">{l.label}</span>
            </>
          ),
        }))}
      >
        {(open) => (
          <>
            <span className="lang-trigger-code">{current.code}</span>
            <span className="lang-trigger-label">{current.label}</span>
            <Chevron open={open} />
          </>
        )}
      </Listbox>
    </div>
  );
}
