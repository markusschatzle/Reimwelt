"use client";

import React from "react";

export default function SearchBar({
  query,
  onChange,
  onSearch,
  currentIpa,
  label = "Wort, zu dem du Reime suchst",
  placeholder = "Wort eingeben …",
  buttonLabel = "Reime finden",
  autoFocus = false,
}) {
  return (
    <form
      className="search-bar-row"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        // Hides the on-screen keyboard. With a real one the focus stays.
        if (window.matchMedia("(pointer: coarse)").matches) e.currentTarget.querySelector("input")?.blur();
        onSearch();
      }}
    >
      <div className="search-bar-wrap">
        <input
          className="search-input"
          type="text"
          enterKeyHint="search"
          aria-label={label}
          placeholder={placeholder}
          value={query}
          onChange={onChange}
          autoComplete="off"
          spellCheck="false"
          autoFocus={autoFocus}
        />
        {currentIpa && (
          <span className="search-ipa-display"><span className="sr-only">Lautschrift: </span>[{currentIpa}]</span>
        )}
      </div>
      <button className="search-btn" type="submit">
        <svg
          className="search-btn-icon"
          width="20"
          height="20"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle cx="9" cy="9" r="5.5" />
          <path d="M13.2 13.2 17 17" />
        </svg>
        <span className="search-btn-label">{buttonLabel}</span>
      </button>
    </form>
  );
}
