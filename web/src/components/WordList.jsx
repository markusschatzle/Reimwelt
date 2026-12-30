"use client";

import React, { useEffect, useRef } from "react";

// Grid of <WordChip>s. Hundreds of words are one stop for the Tab key; inside, the
// arrow keys go from word to word. Set on the DOM, because re-rendering
// every chip per key press would be slow; React never sets tabindex on them.
export default function WordList({ className = "results-grid", label, labelledBy, children }) {
  const ref = useRef(null);

  const words = () => [...ref.current.querySelectorAll("[data-word]")];

  function setCurrent(word) {
    for (const button of ref.current.querySelectorAll("button")) {
      button.tabIndex = button.closest(".word-chip") === word.closest(".word-chip") ? 0 : -1;
    }
  }

  useEffect(() => {
    const all = words();
    if (all.length === 0) return;
    setCurrent(all.find((w) => w === document.activeElement) || all.find((w) => w.getAttribute("tabindex") === "0") || all[0]);
  });

  function handleKeyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || !e.target.hasAttribute("data-word")) return;
    const all = words();
    const at = all.indexOf(e.target);
    let next;
    if (e.key === "ArrowRight") next = all[at + 1];
    else if (e.key === "ArrowLeft") next = all[at - 1];
    else if (e.key === "Home") next = all[0];
    else if (e.key === "End") next = all[all.length - 1];
    else if (e.key === "ArrowDown") next = nearestInRow(all, at, 1);
    else if (e.key === "ArrowUp") next = nearestInRow(all, at, -1);
    else return;
    e.preventDefault();
    next?.focus();
  }

  return (
    <div
      ref={ref}
      className={className}
      role="list"
      aria-label={label}
      aria-labelledby={labelledBy}
      onKeyDown={handleKeyDown}
      onFocus={(e) => e.target.hasAttribute("data-word") && setCurrent(e.target)}
    >
      {children}
    </div>
  );
}

// The word above or below: the closest one in the next row.
function nearestInRow(all, at, step) {
  const box = (el) => el.closest(".word-chip").getBoundingClientRect();
  const from = box(all[at]);
  let row = null;
  let best = null;
  let bestGap = Infinity;
  for (let i = at + step; all[i]; i += step) {
    const b = box(all[i]);
    const mid = (b.top + b.bottom) / 2;
    if (row === null && mid > from.top && mid < from.bottom) continue; // still the same row
    if (row !== null && (mid < row.top || mid > row.bottom)) break;
    row = row || b;
    const gap = Math.abs(b.left - from.left);
    if (gap < bestGap) {
      best = all[i];
      bestGap = gap;
    }
  }
  return best;
}
