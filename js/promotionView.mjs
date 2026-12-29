import { pieceImage } from './board.mjs';
import { el } from './dom.mjs';
import { coord, promotionRoles, pieceName, side } from './rules.mjs';
import { Color } from './constants.mjs';

const dialog = /** @type {HTMLDialogElement} */ (el('promotion-dialog'));
const choices = el('promotion-choices');
const panel = el('tilt-promotions');
el('promotion-cancel').onclick = closePromotion;

/** @param {string} role Promotion piece.
 * @param {()=>void} select Handler for choosing the piece.
 * @param {boolean} [selected] Whether this option is currently selected.
 * @returns {HTMLButtonElement}
 */
function choice(role, select, selected) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.role = role;
  button.className = 'promotion-choice';
  button.append(pieceImage(role), pieceName(role));
  if (selected !== undefined) button.setAttribute('aria-pressed', String(selected));
  button.onclick = select;
  return button;
}

/** Ask before committing a pawn move.
 * @param {(role:string)=>void} select Callback for the selected role.
 * @returns {void}
 */
export function askPromotion(select) {
  choices.replaceChildren(
    ...promotionRoles.map((role) =>
      choice(role, () => {
        closePromotion();
        select(role);
      })
    )
  );
  dialog.showModal();
}

/** @returns {void} Close without changing the board. */
export function closePromotion() {
  if (dialog.open) dialog.close();
}

/** Draw choices for each white pawn promoted by the pending tilt.
 * @param {import('./rules.mjs').TiltPlan|null} plan Current preview.
 * @param {(square:number,role:string)=>void} select Callback for a changed promotion.
 * @returns {void}
 */
export function drawPromotions(plan, select) {
  const active = document.activeElement;
  const focused = active instanceof HTMLElement && panel.contains(active) ? active.dataset : null;
  const white = Object.entries(plan?.promotions ?? {}).filter(([, role]) => side(role) === Color.WHITE);
  panel.hidden = !white.length;
  panel.replaceChildren();
  for (const [square, selected] of white) {
    const group = document.createElement('div');
    group.className = 'promotion-group';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Umwandlung auf ' + coord(Number(square)));
    const title = document.createElement('h4');
    title.textContent = 'Umwandlung auf ' + coord(Number(square));
    const row = document.createElement('div');
    row.className = 'promotion-choices';
    for (const role of promotionRoles) {
      const button = choice(role, () => select(Number(square), role), role === selected);
      button.dataset.destination = square;
      row.append(button);
    }
    group.append(title, row);
    panel.append(group);
  }
  restoreFocus(focused);
}

/** @param {DOMStringMap|null} focused Previously focused choice. */
function restoreFocus(focused) {
  if (focused?.destination && focused.role) {
    const button = /** @type {HTMLElement|null} */ (
      panel.querySelector(
        '[data-destination="' + focused.destination + '"][data-role="' + focused.role + '"]'
      )
    );
    button?.focus({ preventScroll: true });
  }
}
