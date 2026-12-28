"use client";

import React from "react";

export default function SearchBar({
  query,
  onChange,
  onKeyDown,
  onSearch,
  currentIpa,
  placeholder = "Wort eingeben …",
  buttonLabel = "Reime finden",
  autoFocus = false,
}) {
  return (
    <form
      className="search-bar-row"
      onSubmit={(e) => {
        e.preventDefault();
        // Dismiss mobile keyboard after submit
        e.currentTarget.querySelector("input")?.blur();
        onSearch();
      }}
    >
      <div className="search-bar-wrap">
        <input
          className="search-input"
          type="text"
          enterKeyHint="search"
          aria-label={placeholder}
          placeholder={placeholder}
          value={query}
          onChange={onChange}
          onKeyDown={onKeyDown}
          autoComplete="off"
          spellCheck="false"
          autoFocus={autoFocus}
        />
        {currentIpa && (
          <span className="search-ipa-display">[{currentIpa}]</span>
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
