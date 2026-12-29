import { pieceImage } from './board.mjs';
import { BOARD_SIZE } from './constants.mjs';
import { el } from './dom.mjs';
import { coord, promotionRoles, pieceName } from './rules.mjs';

const dialog = /** @type {HTMLDialogElement} */ (el('promotion-dialog'));
const choices = el('promotion-choices');
const board = el('board');
el('promotion-cancel').onclick = closePromotion;
dialog.addEventListener('click', (event) => {
  if (event.target === dialog) closePromotion();
});

/** Keep the menu on the pawn's file when the phone rotates. */
function alignMenu() {
  if (!dialog.open) return;
  const { top, left, width } = board.getBoundingClientRect();
  const cell = width / BOARD_SIZE;
  const file = Number(dialog.dataset.destination) % BOARD_SIZE;
  dialog.style.left = left + file * cell + 'px';
  dialog.style.top = Math.max(0, Math.min(top, window.innerHeight - width)) + 'px';
  dialog.style.width = cell + 'px';
}
new ResizeObserver(alignMenu).observe(board);
window.addEventListener('resize', alignMenu);

/** @returns {boolean} Whether the picker owns input. */
export function promotionOpen() {
  return dialog.open;
}

/** @returns {void} Discard any unconfirmed choices. */
export function closePromotion() {
  if (dialog.open) dialog.close();
}

/** Collect the whole set locally so cancellation never changes the preview.
 * @param {number[]} squares White promotion squares in file order.
 * @param {(roles:Record<number,string>)=>void} apply Called once after the last choice.
 * @returns {void}
 */
export function askPromotions(squares, apply) {
  /** @type {Record<number,string>} */
  const roles = {};
  /** @param {number} index Next pawn in the sequence. */
  function showPawn(index) {
    const square = squares[index];
    dialog.dataset.destination = String(square);
    dialog.setAttribute('aria-label', 'Bauer auf ' + coord(square) + ' umwandeln');
    choices.replaceChildren(
      ...promotionRoles.map((role) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.role = role;
        button.setAttribute('aria-label', pieceName(role));
        button.append(pieceImage(role));
        button.onclick = () => {
          roles[square] = role;
          if (index + 1 < squares.length) return showPawn(index + 1);
          closePromotion();
          apply(roles);
        };
        return button;
      })
    );
    if (!dialog.open) dialog.showModal();
    alignMenu();
    choices.querySelector('button')?.focus({ preventScroll: true });
  }
  showPawn(0);
}
