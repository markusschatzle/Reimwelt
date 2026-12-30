"use client";

import React from "react";
import { SORT_MODES } from "../constants.js";
import SortMenu from "./SortMenu.jsx";

export default function ResultsMeta({ queryMeta, meta, shownCount, sortMode, onSortMode }) {
  if (!queryMeta || !meta) return null;

  return (
    <div className="results-meta-bar">
      <div className="results-meta-text">
        <span>
          <strong>{shownCount || "Keine"}</strong>{" "}
          {shownCount === 1 ? "reiner Reim" : shownCount ? "reine Reime" : "reinen Reime"} auf „{queryMeta.word}“
        </span>
        {queryMeta.rhyme_part && (
          <span className="rhyme-part-badge">
            <span className="sr-only">Lautschrift des Reims: </span>
            {queryMeta.rhyme_part}
          </span>
        )}
      </div>
      <SortMenu modes={SORT_MODES} value={sortMode} onChange={onSortMode} />
    </div>
  );
}
