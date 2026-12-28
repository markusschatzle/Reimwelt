"use client";

import React, { useEffect, useRef } from "react";

// Asks before something is lost. Escape and a click next to it count as "no",
// and the "no" button comes first so it has the focus.
export default function ConfirmDialog({ title, children, confirmLabel, cancelLabel, onConfirm, onCancel }) {
  const ref = useRef(null);

  useEffect(() => {
    if (!ref.current.open) ref.current.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      className="confirm"
      aria-labelledby="confirm-title"
      aria-describedby="confirm-text"
      onClick={(e) => e.target === ref.current && ref.current.close()}
      onClose={() => (ref.current.returnValue === "yes" ? onConfirm() : onCancel())}
    >
      <form method="dialog" className="confirm-body">
        <h2 id="confirm-title">{title}</h2>
        <p id="confirm-text">{children}</p>
        <div className="confirm-actions">
          <button value="no">{cancelLabel}</button>
          <button value="yes" className="is-primary">
            {confirmLabel}
          </button>
        </div>
      </form>
    </dialog>
  );
}
