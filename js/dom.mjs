/**
 * @param {string} id ID of a permanent element in index.html.
 * @returns {HTMLElement} The element; throws if the ID is missing.
 */
export function el(id) {
  const node = document.getElementById(id);
  if (!node) throw new Error('Element fehlt: ' + id);
  return node;
}
/** @param {string} id Button ID.
 * @returns {HTMLButtonElement} The button; throws if the element is not a button.
 */
export function button(id) {
  const node = el(id);
  if (!(node instanceof HTMLButtonElement)) throw new Error('Kein Button: ' + id);
  return node;
}
/** @param {string} id Interface region.
 * @param {boolean} visible Whether to show the region.
 * @returns {void}
 */
export function show(id, visible) {
  el(id).hidden = !visible;
}
/** @param {number} index Zero-based list index.
 * @returns {string} Two-digit puzzle number.
 */
export function number(index) {
  return String(index + 1).padStart(2, '0');
}
