"use client";

import React, { useEffect, useId, useRef, useState } from "react";

// A button that opens a list to choose one value from. Shared by the language,
// filter and sort menus. Keys: arrows, Home/End, letters, Enter; Escape and Tab
// close it. `options` are { value, text, node }: `text` is read out and matched
// when typing, `node` is what you see (defaults to `text`).
export default function Listbox({
  label,
  value,
  valueText,
  options,
  onChange,
  onOpen,
  lockScroll = false,
  triggerClass,
  triggerTitle,
  panelClass,
  optionClass,
  children, // content of the button
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const wrapRef = useRef(null);
  const triggerRef = useRef(null);
  const panelRef = useRef(null);
  const typed = useRef({ text: "", at: 0 });

  const items = () => [...(panelRef.current?.querySelectorAll('[role="option"]') || [])];

  function close() {
    triggerRef.current?.focus({ preventScroll: true });
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return undefined;
    const all = items();
    (all.find((el) => el.getAttribute("aria-selected") === "true") || all[0])?.focus();
    function handleOutside(e) {
      if (!wrapRef.current?.contains(e.target)) setOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  useEffect(() => {
    if (!open || !lockScroll || !window.matchMedia("(max-width: 640px)").matches) return undefined;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open, lockScroll]);

  function toggle() {
    if (!open) onOpen?.(triggerRef.current);
    setOpen(!open);
  }

  function handleTriggerKey(e) {
    if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      toggle();
    }
  }

  function handlePanelKey(e) {
    const all = items();
    const at = all.indexOf(document.activeElement);
    let next = null;
    if (e.key === "ArrowDown") next = Math.min(at + 1, all.length - 1);
    else if (e.key === "ArrowUp") next = Math.max(at - 1, 0);
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = all.length - 1;
    else if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "Tab") {
      close(); // the browser goes on from the button
    } else if (e.key.length === 1 && e.key !== " " && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const now = Date.now();
      typed.current = { text: (now - typed.current.at < 600 ? typed.current.text : "") + e.key.toLowerCase(), at: now };
      const found = options.findIndex((o) => o.text.toLowerCase().startsWith(typed.current.text));
      if (found >= 0) next = found;
    }
    if (next === null) return;
    e.preventDefault();
    all[next]?.focus();
  }

  return (
    <div className="listbox-wrap" ref={wrapRef}>
      <button
        ref={triggerRef}
        type="button"
        className={`${triggerClass}${open ? " open" : ""}`}
        title={triggerTitle}
        aria-label={`${label}: ${valueText}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={toggle}
        onKeyDown={handleTriggerKey}
      >
        {typeof children === "function" ? children(open) : children}
      </button>
      {open && (
        <div id={id} ref={panelRef} className={panelClass} role="listbox" aria-label={label} onKeyDown={handlePanelKey}>
          {options.map((o) => (
            <button
              key={String(o.value)}
              type="button"
              role="option"
              tabIndex={-1}
              aria-selected={o.value === value}
              className={`${optionClass}${o.className ? ` ${o.className}` : ""}${o.value === value ? " active" : ""}`}
              onClick={() => {
                onChange(o.value);
                close();
              }}
            >
              {o.node || o.text}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Chevron({ open }) {
  return (
    <svg className={`lang-chevron${open ? " open" : ""}`} width="10" height="6" viewBox="0 0 10 6" fill="none" aria-hidden="true">
      <path d="M1 1l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
