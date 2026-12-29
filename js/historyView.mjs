import { record } from './record.mjs';
import { miniature } from './board.mjs';
import { el, button as getButton } from './dom.mjs';
/** Use a separate history board to preserve the live preview.
 * @param {import('./match.mjs').HistoryEntry[]} history Turns played so far.
 * @returns {void}
 */
export function showRecord(history) {
  const steps = record(history);
  const row = el('steps');
  row.replaceChildren();
  /**
   * @param {number} index
   */
  function select(index) {
    const step = steps[index];
    const position = step.board.map((piece) => piece || '.').join('');
    el('snapshot').replaceChildren(miniature(position));
    // Announce the selected move without repeating the notation below the board.
    el('step-name').textContent = [step.detail, step.tilt].filter(Boolean).join('. ');
    for (const [i, button] of [...row.children].entries())
      button.setAttribute('aria-pressed', String(i === index));
    getButton('prev-step').disabled = index === 0;
    getButton('next-step').disabled = index === steps.length - 1;
    el('prev-step').onclick = () => select(index - 1);
    el('next-step').onclick = () => select(index + 1);
  }
  steps.forEach((step, index) => {
    const button = document.createElement('button');
    button.textContent = step.text;
    button.onclick = () => select(index);
    row.append(button);
  });
  select(steps.length - 1);
}
