// After an action whose button disappears, a keyboard user goes on from the search
// field. Not on touch screens: that would open the on-screen keyboard.
export function focusUnlessTouch(selector) {
  if (window.matchMedia("(pointer: coarse)").matches) return;
  document.querySelector(selector)?.focus({ preventScroll: true });
}
