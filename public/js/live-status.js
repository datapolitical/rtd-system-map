// Keep the words in a status bubble until its opacity transition finishes.
// `changed` lets the map's corner key follow the bubble's actual occupied space.
export const STATUS_FADE_MS = 220;

export function statusLine(element, { changed = () => {}, reduced = () => false, later = setTimeout, cancel = clearTimeout } = {}) {
  let fade = null;
  const clear = () => {
    fade = null;
    element.textContent = '';
    element.classList.remove('shown', 'fading');
    changed();
  };
  return {
    set(text, { immediate = false } = {}) {
      if (text) {
        const moved = element.textContent !== text || !element.classList.contains('shown');
        cancel(fade);
        fade = null;
        element.textContent = text;
        element.classList.remove('fading');
        element.classList.add('shown');
        if (moved) changed();
      } else if (immediate || reduced()) {
        cancel(fade);
        if (element.textContent) clear();
      } else if (element.textContent && fade == null) {
        element.classList.add('fading');
        element.classList.remove('shown');
        fade = later(clear, STATUS_FADE_MS);
        changed();
      }
    },
    dispose() { cancel(fade); },
  };
}
