"use client";

import React from "react";
import Listbox from "./Listbox.jsx";

function SortArrow({ dir }) {
  return (
    <svg className="sort-dir-arrow" width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
      <path
        d={dir === "asc" ? "M5 8.5V1.5M2 4l3-3 3 3" : "M5 1.5v7M2 6l3 3 3-3"}
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// `modes` are { value, label, phrase, dir }; `dir` shows an arrow.
export default function SortMenu({ modes, value, onChange }) {
  const current = modes.find((m) => m.value === value) || modes[0];
  const spoken = (m) => `${m.label}${m.dir ? (m.dir === "asc" ? ", aufsteigend" : ", absteigend") : ""}`;

  return (
    <div className="sort-dropdown">
      <Listbox
        label="Sortierung"
        value={current.value}
        valueText={spoken(current)}
        onChange={onChange}
        triggerClass="sort-trigger"
        panelClass="sort-dropdown-panel"
        optionClass="sort-option"
        options={modes.map((m) => ({
          value: m.value,
          text: spoken(m),
          node: (
            <>
              <span>{m.label}</span>
              {m.dir && (
                <>
                  <span className="sr-only">{m.dir === "asc" ? "aufsteigend" : "absteigend"}</span>
                  <SortArrow dir={m.dir} />
                </>
              )}
            </>
          ),
        }))}
      >
        <span className="sort-label">
          Sortiert {current.phrase}
          {current.dir && <SortArrow dir={current.dir} />}
        </span>
        <span className="sort-icon">
          <svg width="16" height="13" viewBox="0 0 16 13" fill="none" aria-hidden="true">
            <path d="M1 1.5h14M1 6.5h9M1 11.5h5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </span>
      </Listbox>
    </div>
  );
}
