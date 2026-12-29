import { Tilt, Color, Role } from './constants.mjs';
import { check, coord, directionNames, mate, moves, side } from './rules.mjs';

/** @type {Record<string,string>} */
const initials = { K: Role.KING, Q: 'D', B: 'L', R: 'T', N: 'S', P: '' };
const arrows = { [Tilt.LEFT]: '←', [Tilt.RIGHT]: '→', [Tilt.UP]: '↑', [Tilt.DOWN]: '↓' };

/**
 * @param {string} position Starting position.
 * @param {import('./rules.mjs').Move} reply Black's reply.
 * @returns {string} Storage key for a solved variation.
 */
export const replyKey = (position, reply) =>
  position + '/' + reply.from + '-' + reply.to + (reply.promotion ?? '');

/** Include only enough of the origin to distinguish identical pieces.
 * @param {import('./rules.mjs').Board} board
 * @param {import('./rules.mjs').Move} move
 */
function origin(board, move) {
  const piece = board[move.from];
  if (!piece) return '';
  const others = moves(board, side(piece)).filter(
    (m) => m.to === move.to && m.from !== move.from && board[m.from] === piece
  );
  if (!others.length) return '';
  const [file, rank] = coord(move.from);
  if (others.every((m) => coord(m.from)[0] !== file)) return file;
  if (others.every((m) => coord(m.from)[1] !== rank)) return rank;
  return file + rank;
}

/**
 * The destination describes the piece move. Check and mate
 * depend on the final position after the tilt decision.
 * @param {import('./rules.mjs').Board} before Position before the move.
 * @param {import('./rules.mjs').Move} move Piece move played.
 * @param {import('./rules.mjs').Board} [after] Position after confirmation.
 * @param {import('./rules.mjs').Direction|null} [direction] White's tilt direction.
 * @param {Record<number,string>} [tiltPromotions] Promotions after shifting the board.
 * @returns {string} Short notation with a check or mate suffix when applicable.
 */
export function notation(before, move, after, direction, tiltPromotions = {}) {
  const piece = before[move.from];
  if (!piece) throw new Error('Zug ohne Ausgangsfigur');
  const suffix = checkSuffix(piece, after);
  const tilt = direction ? ' ' + arrows[direction] : '';
  return (
    initials[piece.toUpperCase()] +
    (piece.toUpperCase() === Role.PAWN
      ? before[move.to]
        ? coord(move.from)[0]
        : ''
      : origin(before, move)) +
    (before[move.to] ? 'x' : '') +
    coord(move.to) +
    (move.promotion ? '=' + initials[move.promotion.toUpperCase()] : '') +
    tilt +
    promotionNotation(tiltPromotions) +
    suffix
  );
}

/**
 * Include a pending piece move, but omit its unconfirmed tilt preview.
 * @param {import('./match.mjs').HistoryEntry[]} history White turns and any black replies.
 * @returns {{board:import('./rules.mjs').Board,text:string,detail:string,tilt?:string}[]} Positions for the replay.
 */
export function record(history) {
  if (!history.length) return [];
  /** @type {ReturnType<typeof record>} */
  const steps = [{ board: history[0].board, text: 'Start', detail: 'Ausgangsstellung' }];
  for (const { board, turn, move, direction, after, reply, tiltPromotions } of history) {
    const text =
      turn + 1 + '. ' + notation(board, move, after, direction, tiltPromotions) + (after ? '' : ' …');
    const detail = 'Weiß zieht von ' + coord(move.from) + ' nach ' + coord(move.to);
    const tilt = !after
      ? 'Kippen noch offen'
      : direction
        ? 'Nach ' + directionNames[direction] + ' gekippt'
        : 'Ohne Kippen';
    steps.push({ board: after || move.board, text, detail, tilt });
    if (reply && after) {
      steps.push({
        board: reply.board,
        text: turn + 1 + '… ' + notation(after, reply, reply.board),
        detail: 'Schwarz zieht von ' + coord(reply.from) + ' nach ' + coord(reply.to),
      });
    }
  }
  return steps;
}

/** @param {Record<number,string>} promotions
 * @returns {string} Promotion annotations after a tilt.
 */
function promotionNotation(promotions) {
  const entries = Object.entries(promotions).map(
    ([square, role]) => coord(Number(square)) + '=' + initials[role.toUpperCase()]
  );
  return entries.length ? ' ' + entries.join(', ') : '';
}

/** @param {string} piece
 * @param {import('./rules.mjs').Board} [after]
 * @returns {string} Check or mate symbol after a completed turn.
 */
function checkSuffix(piece, after) {
  const opponent = side(piece) === Color.WHITE ? Color.BLACK : Color.WHITE;
  if (!after || !check(after, opponent)) return '';
  return mate(after, opponent) ? '#' : '+';
}
