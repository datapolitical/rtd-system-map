// Keep the words in a status bubble until its opacity transition finishes.
// Clearing on a timer set for the CSS duration loses the last frame or two:
// the transition starts a frame after the class change, so the timer fires
// while a barely-visible fade is still running and the wording vanishes
// early. Clear on `transitionend` instead, with a timeout only as a fallback
// for when no transition runs (hidden element, interrupted rendering).
// `changed` lets the map's corner key follow the bubble's actual occupied space.
export const STATUS_FADE_MS = 220;
// Fallback only: comfortably past the transition above, so it never wins
// against a real transitionend, but still clears words that would strand.
export const STATUS_FADE_FALLBACK_MS = STATUS_FADE_MS + 100;

export function statusLine(element, { changed = () => {}, reduced = () => false, later = setTimeout, cancel = clearTimeout } = {}) {
  let fade = null;
  let onEnd = null;
  const stopWaiting = () => {
    cancel(fade);
    fade = null;
    if (onEnd && element.removeEventListener) element.removeEventListener('transitionend', onEnd);
    onEnd = null;
  };
  const clear = () => {
    stopWaiting();
    element.textContent = '';
    element.classList.remove('shown', 'fading');
    changed();
  };
  return {
    set(text, { immediate = false } = {}) {
      if (text) {
        const moved = element.textContent !== text || !element.classList.contains('shown');
        stopWaiting();
        element.textContent = text;
        element.classList.remove('fading');
        element.classList.add('shown');
        if (moved) changed();
      } else if (immediate || reduced()) {
        stopWaiting();
        if (element.textContent) clear();
      } else if (element.textContent && fade == null) {
        element.classList.add('fading');
        element.classList.remove('shown');
        if (element.addEventListener) {
          onEnd = (event) => {
            // The bubble transitions only opacity; ignore any other property.
            if (!event || event.propertyName === 'opacity') clear();
          };
          element.addEventListener('transitionend', onEnd);
        }
        fade = later(clear, STATUS_FADE_FALLBACK_MS);
        changed();
      }
    },
    dispose() { stopWaiting(); },
  };
}
