import { BOARD_SIZE } from './constants.mjs';
import { directions } from './rules.mjs';

const moveMs = 205;
const glideMs = 305;
const fallMs = 285;
/**
 * @returns {boolean} Whether the player or system requests reduced motion.
 */
export const reducedMotion = () =>
  document.documentElement.dataset.motion === 'reduced' ||
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The board is already updated. Animate the piece from its previous square
 * so cancelling the animation cannot leave it in the wrong position.
 * @param {HTMLElement} board Game board.
 * @param {number} from Source square.
 * @param {number} to Destination square.
 * @param {number} [milliseconds] Animation duration in milliseconds.
 * @returns {void}
 */
export function slide(board, from, to, milliseconds = moveMs) {
  if (reducedMotion()) return;
  const piece = board.children[to].querySelector('img:not(.leaving)');
  if (!piece?.animate) return;
  const step = board.getBoundingClientRect().width / BOARD_SIZE;
  const x = ((from % BOARD_SIZE) - (to % BOARD_SIZE)) * step;
  const y = (Math.floor(from / BOARD_SIZE) - Math.floor(to / BOARD_SIZE)) * step;
  piece.animate([{ transform: 'translate(' + x + 'px, ' + y + 'px)' }, { transform: 'translate(0, 0)' }], {
    duration: milliseconds,
    easing: 'cubic-bezier(.22,.6,.32,1)',
  });
}

/**
 * All pieces slide together. A piece leaving the board needs a temporary
 * copy that disappears once the animation ends.
 * @param {HTMLElement} board Grid of 25 persistent squares.
 * @param {import('./rules.mjs').TiltPlan} plan Legal shift.
 * @param {import('./rules.mjs').Direction} direction Selected direction.
 * @param {(piece:string)=>HTMLImageElement} imageFor Image factory for falling pieces.
 * @returns {void}
 */
export function glide(board, plan, direction, imageFor) {
  if (reducedMotion() || !board.animate) return;
  const [dx, dy] = directions[direction];
  const distance = board.getBoundingClientRect().width / BOARD_SIZE;
  for (const { from, to, piece } of plan.motions) {
    if (to !== null) {
      slide(board, from, to, glideMs);
      continue;
    }
    const copy = imageFor(piece);
    copy.className = 'piece leaving';
    board.children[from].append(copy);
    const animation = copy.animate(
      [
        { opacity: 1, transform: 'translate(0,0)' },
        { opacity: 0, transform: 'translate(' + dx * distance + 'px,' + dy * distance + 'px) scale(.66)' },
      ],
      { duration: fallMs, easing: 'ease-out', fill: 'forwards' }
    );
    animation.finished.then(
      () => copy.remove(),
      () => copy.remove()
    );
  }
}
