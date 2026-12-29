import { Tilt, Color, Role } from './constants.mjs';
import { moves, mate, tiltOptions, coord, pieceName, directionNames } from './rules.mjs';

/** @typedef {import('./rules.mjs').Board} Board */
export const hintCount = 4;

/** For a complete turn, board holds the position after the tilt decision.
 * @typedef {import('./rules.mjs').Move & {direction: import('./rules.mjs').Direction|null, tiltPromotions?:Record<number,string>}} Turn */

/**
 * A white turn combines a piece move with a tilt decision. Disabling tilt
 * lets the tests check whether the puzzle can be solved without this mechanic.
 * @param {Board} board Current position.
 * @param {boolean} [withTilt] Disable tilting for the conventional chess comparison.
 * @returns {Turn[]} All legal white turns.
 */
export function turns(board, withTilt = true) {
  const options = withTilt ? [null, ...Object.values(Tilt)] : [null];
  const result = [];
  for (const move of moves(board, Color.WHITE)) {
    for (const direction of options) {
      for (const plan of tiltOptions(move.board, direction))
        result.push({ ...move, direction, board: plan.board, tiltPromotions: plan.promotions });
    }
  }
  return result;
}

/**
 * @param {Board} board Current position.
 * @param {boolean} [withTilt] Disable tilting for the conventional chess comparison.
 * @returns {Turn[]} White turns that deliver immediate mate.
 */
export function finishers(board, withTilt = true) {
  return turns(board, withTilt).filter((turn) => mate(turn.board, Color.BLACK));
}

/**
 * A key move must work against every defense.
 * Require at least one black reply: neither first-turn mate nor stalemate counts.
 * @param {Board} board Starting position for mate in two.
 * @param {boolean} [withTilt] Disable tilting for the conventional chess comparison.
 * @returns {Turn[]} All key moves that force mate.
 */
export function solutions(board, withTilt = true) {
  return turns(board, withTilt).filter((turn) => {
    const replies = moves(turn.board, Color.BLACK);
    return replies.length > 0 && replies.every((reply) => finishers(reply.board, withTilt).length > 0);
  });
}

/**
 * Choose the reply that leaves White the fewest immediate mating turns.
 * A reply with none refutes the attempted solution; ties keep move order.
 * @param {Board} board Current position.
 * @returns {import('./rules.mjs').Move|null} Best reply or null if Black cannot move.
 */
export function defense(board) {
  let best = null;
  let min = Infinity;
  for (const move of moves(board, Color.BLACK)) {
    const count = finishers(move.board).length;
    if (count < min) {
      best = move;
      min = count;
    }
    if (min === 0) break;
  }
  return best;
}

/**
 * @param {Turn} answer
 * @param {number} level
 */
function tiltHint({ from, to, direction, tiltPromotions }, level) {
  const horizontal = direction === Tilt.LEFT || direction === Tilt.RIGHT;
  const tips = [
    'Der Zug passt. Schau dir jetzt die Felder rund um den schwarzen König an.',
    direction
      ? 'Achte darauf, welche Figuren beim Kippen vom Brett fallen und wo der König landet.'
      : 'Welche Fluchtfelder deckst du schon jetzt ab?',
    direction
      ? horizontal
        ? 'Du musst nach links oder rechts kippen.'
        : 'Du musst nach oben oder unten kippen.'
      : 'Was passiert, wenn alle Figuren stehen bleiben?',
    direction ? 'Kippe jetzt nach ' + directionNames[direction] + '.' : 'Wähle jetzt Ohne Kippen.',
  ];
  return {
    text: tips[level - 1] + (level === hintCount ? promotionHint(tiltPromotions) : ''),
    from,
    to,
    done: level === hintCount,
  };
}

/**
 * @param {Board} board
 * @param {Turn} answer
 * @param {number} turnNumber
 * @param {string} firstClue
 * @param {number} level
 */
function moveHint(board, { from, to, direction, promotion, tiltPromotions }, turnNumber, firstClue, level) {
  const piece = board[from];
  if (!piece) throw new Error('Hinweis ohne Ausgangsfigur');
  const clue =
    turnNumber === 0
      ? firstClue
      : direction
        ? 'Welche Fluchtfelder bleiben dem König, wenn du das Brett kippst?'
        : 'Kannst du schon mit dem Figurenzug mattsetzen?';
  const destination =
    'Zieh von ' +
    coord(from) +
    ' nach ' +
    coord(to) +
    (promotion ? ' und wandle um in ' + pieceName(promotion) : '');
  const ending = direction ? 'Kippe dann nach ' + directionNames[direction] + '.' : 'Wähle dann Ohne Kippen.';
  const steps = [
    { text: clue },
    {
      text:
        'Was kann ' +
        (board[from] === Role.QUEEN ? 'die ' : 'der ') +
        pieceName(piece) +
        ' auf ' +
        coord(from) +
        ' erreichen?',
      from,
    },
    { text: destination + '.', from, to },
    { text: destination + '. ' + ending + promotionHint(tiltPromotions), from, to, done: true },
  ];
  return steps[level - 1];
}
// Only immutable positions are safe cache keys. A WeakMap lets the browser
// reclaim results once the game releases a position.
/** @type {WeakMap<Board, {turn:number, moves:Turn[]}>} */
const hintsByBoard = new WeakMap();
/** @param {Board} board Position before the piece move.
 * @param {number} turn Number of completed turns. */
function hintMoves(board, turn) {
  const cached = hintsByBoard.get(board);
  if (cached?.turn === turn) return cached.moves;
  const moves = turn === 0 ? solutions(board) : finishers(board);
  if (Object.isFrozen(board)) hintsByBoard.set(board, { turn, moves });
  return moves;
}

/**
 * During a preview, search from the position before the piece moved.
 * This tells us whether the chosen move can still lead to mate.
 * @param {Board} board Position before White moved.
 * @param {number} turnNumber Completed white turns so far.
 * @param {string} firstClue Opening clue for this puzzle.
 * @param {number} level Hint level starting at one.
 * @param {import('./rules.mjs').Move|null} [played] Piece move already played, including origin and destination.
 * @returns {{text: string, from?: number, to?: number, done?: boolean, unavailable?: boolean}} Hint and optional square highlights.
 */
export function hint(board, turnNumber, firstClue, level, played = null) {
  const candidates = hintMoves(board, turnNumber);
  const answer = candidates.find(
    (t) => !played || (t.from === played.from && t.to === played.to && t.promotion === played.promotion)
  );
  if (!answer) {
    return { text: 'Für diese Stellung ist kein Hinweis verfügbar.', done: true, unavailable: true };
  }
  // Once the piece has moved, only the tilt remains undecided.
  // Highlighting the original square would point to the wrong place.
  return played ? tiltHint(answer, level) : moveHint(board, answer, turnNumber, firstClue, level);
}

/** @param {Record<number,string>} [promotions] Promotions in a successful tilt.
 * @returns {string} The exact promotion choice for the final hint.
 */
function promotionHint(promotions) {
  return Object.entries(promotions ?? {})
    .filter(([, role]) => role === role.toUpperCase())
    .map(([square, role]) => ' Wähle auf ' + coord(Number(square)) + ' ' + pieceName(role) + '.')
    .join('');
}
