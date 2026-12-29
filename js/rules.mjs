import { FILES, BOARD_SIZE, SQUARE_COUNT, LAST_ROW_START, Tilt, Color, Role } from './constants.mjs';
/**
 * A board has 25 squares in row order from a5 to e1. Uppercase denotes
 * White, lowercase denotes Black and null marks an empty square.
 * @typedef {Array<string|null>} Board
 * @typedef {(typeof Color)[keyof typeof Color]} ColorName
 * @typedef {(typeof Tilt)[keyof typeof Tilt]} Direction
 * @typedef {{from: number, to: number, board: Board, promotion?: string}} Move
 * @typedef {{from: number, to: number|null, piece: string}} Motion
 * @typedef {{board: Board, motions: Motion[], fallen: Motion[], promotions?: Record<number,string>}} TiltPlan
 * @typedef {TiltPlan | {index: number, error: string}} Preview
 */

export const directions = {
  [Tilt.LEFT]: [-1, 0],
  [Tilt.UP]: [0, -1],
  [Tilt.RIGHT]: [1, 0],
  [Tilt.DOWN]: [0, 1],
};

const straight = Object.values(directions);
const diagonals = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];
const adjacent = [...straight, ...diagonals];
const jumps = [
  [1, 2],
  [2, 1],
  [-1, 2],
  [-2, 1],
  [1, -2],
  [2, -1],
  [-1, -2],
  [-2, -1],
];
/** @type {Record<string,number[][]>} */
const offsets = { K: adjacent, Q: adjacent, R: straight, B: diagonals, N: jumps };

/** @type {Record<string,string>} */
const names = { K: 'König', Q: 'Dame', R: 'Turm', B: 'Läufer', N: 'Springer', P: 'Bauer' };
export const directionNames = {
  [Tilt.LEFT]: 'links',
  [Tilt.RIGHT]: 'rechts',
  [Tilt.UP]: 'oben',
  [Tilt.DOWN]: 'unten',
};
/**
 * @param {string} piece Piece code, such as K for the white king.
 * @returns {ColorName} Piece color.
 */
export const side = (piece) => (piece === piece.toUpperCase() ? Color.WHITE : Color.BLACK);
/**
 * @param {number} i Square index starting at a5.
 * @returns {string} Square in chess notation.
 */
export const coord = (i) => FILES[i % BOARD_SIZE] + (BOARD_SIZE - Math.floor(i / BOARD_SIZE));
/**
 * @param {string} position Starting position with dots for empty squares.
 * @returns {Board} New board in reading order.
 */
export const parse = (position) => [...position].map((piece) => (piece === '.' ? null : piece));
/**
 * @param {string} piece Piece code, such as K for the white king.
 * @returns {string} German piece name without a color.
 */
export const pieceName = (piece) => names[piece.toUpperCase()];

/**
 * @param {string} piece Piece code, such as K for the white king.
 * @returns {string} German piece name with its color, used in labels and status messages.
 */
export function label(piece) {
  const color = side(piece) === Color.WHITE ? 'Weiß' : 'Schwarz';
  return color + (piece.toUpperCase() === Role.QUEEN ? 'e ' : 'er ') + pieceName(piece);
}

/**
 * Apply an offset to a square. Check each axis separately to prevent
 * moves from wrapping around the board.
 * @param {number} index Starting square.
 * @param {number} dx Horizontal offset in squares.
 * @param {number} dy Vertical offset in squares.
 * @returns {number|null} Destination or null if off the board.
 */
function shift(index, dx, dy) {
  const x = (index % BOARD_SIZE) + dx;
  const y = Math.floor(index / BOARD_SIZE) + dy;
  return x < 0 || x >= BOARD_SIZE || y < 0 || y >= BOARD_SIZE ? null : y * BOARD_SIZE + x;
}

/**
 * A defended friendly piece still counts as an attacked square for king safety.
 * Move generation filters out friendly targets later.
 * @param {Board} board Position before the move.
 * @param {number} from Attacker's square.
 * @returns {number[]} Attacked squares, including occupied targets.
 */
export function attacks(board, from) {
  const type = board[from]?.toUpperCase();
  if (!type) return [];
  if (type === Role.PAWN) return pawnAttacks(board, from);
  const range = type === Role.KING || type === Role.KNIGHT ? 1 : BOARD_SIZE - 1;
  const result = [];
  for (const [dx, dy] of offsets[type]) {
    for (let distance = 1; distance <= range; distance++) {
      const to = shift(from, dx * distance, dy * distance);
      if (to === null) break;
      result.push(to);
      if (board[to]) break;
    }
  }
  return result;
}

/**
 * @param {Board} board Current position.
 * @param {ColorName} color Side whose king to check.
 * @returns {boolean} Whether that king is in check.
 */
export function check(board, color) {
  const king = board.indexOf(color === Color.WHITE ? Role.KING : Role.KING.toLowerCase());
  return board.some((piece, i) => piece && side(piece) !== color && attacks(board, i).includes(king));
}

/**
 * Try each move on a copy to account for pins and king separation
 * before the player chooses a tilt.
 * @param {Board} board Unmodified starting position.
 * @param {ColorName} color Side to move.
 * @returns {Move[]} All legal piece moves before tilting.
 */
export function moves(board, color) {
  /** @type {Move[]} */
  const result = [];
  board.forEach((piece, from) => {
    if (!piece || side(piece) !== color) return;
    for (const to of destinations(board, from, piece)) {
      const target = board[to];
      if (target && (side(target) === color || target.toUpperCase() === Role.KING)) continue;
      const next = board.slice();
      next[to] = piece;
      next[from] = null;
      if (!check(next, color)) result.push(...promotedMoves(next, from, to, piece));
    }
  });
  return result;
}

/**
 * A tilt shifts every piece by the same vector. Write to a fresh board
 * so a piece can enter its neighbor's square even when that neighbor
 * falls off the edge.
 * @param {Board} board Position after White's piece move.
 * @param {Direction|null} direction Pass null to skip the tilt.
 * @param {Record<number,string>} [choices] White promotions keyed by destination square. Black pawns promote to queens.
 * @returns {TiltPlan|null} Simultaneous movements or null if a king falls.
 */
export function tiltPlan(board, direction, choices = {}) {
  if (direction === null) return { board, motions: [], fallen: [] };
  const [dx, dy] = directions[direction];
  const next = Array(SQUARE_COUNT).fill(null);
  /** @type {Record<number,string>} */
  const promotions = {};
  const motions = [];
  const fallen = [];
  for (const [from, piece] of board.entries()) {
    if (!piece) continue;
    const to = shift(from, dx, dy);
    const motion = { from, to, piece };
    motions.push(motion);
    if (to === null) {
      if (piece.toUpperCase() === Role.KING) return null;
      fallen.push(motion);
    } else {
      const role = shiftedRole(piece, to, choices);
      next[to] = role;
      if (role !== piece) promotions[to] = role;
    }
  }
  return { board: next, motions, fallen, promotions };
}

/**
 * @param {Board} board Position after the piece move.
 * @param {Direction|null} direction Leave all pieces in place if no direction is selected.
 * @param {Record<number,string>} [choices] Selected white promotions.
 * @returns {Preview} Tilt preview or the reason the direction is blocked.
 */
export function preview(board, direction, choices = {}) {
  const plan = tiltPlan(board, direction, choices);
  if (!plan) {
    if (direction === null) throw new Error('Fehlende Stellung ohne Kippbewegung');
    const [dx, dy] = directions[direction];
    const index = board.findIndex((p, i) => p?.toUpperCase() === Role.KING && shift(i, dx, dy) === null);
    const color = board[index] === Role.KING ? 'weiße' : 'schwarze';
    return { index, error: 'Der ' + color + ' König auf ' + coord(index) + ' würde vom Brett fallen.' };
  }
  if (check(plan.board, Color.WHITE)) {
    return { index: board.indexOf(Role.KING), error: 'Dein König wäre danach im Schach.' };
  }
  return plan;
}

/**
 * @param {Board} board Current position.
 * @param {Direction|null} direction Chosen direction or null to skip.
 * @returns {Board|null} Shifted position, or null if a king falls. King safety is checked by preview().
 */
export const tilt = (board, direction) => tiltPlan(board, direction)?.board ?? null;
/**
 * @param {Board} board Current position.
 * @param {ColorName} color Side whose king to check.
 * @returns {boolean} Whether the king is in check with no legal escape.
 */
export const mate = (board, color) => check(board, color) && moves(board, color).length === 0;

/** Roles available when a pawn reaches its last rank. */
export const promotionRoles = Object.freeze([Role.QUEEN, Role.ROOK, Role.BISHOP, Role.KNIGHT]);

/** @param {string} piece
 * @param {number} to
 */
function promotionRank(piece, to) {
  return (
    (piece === Role.PAWN && to < BOARD_SIZE) || (piece === Role.PAWN.toLowerCase() && to >= LAST_ROW_START)
  );
}

/** Pawn attacks and legal destinations differ: forward moves cannot capture.
 * @param {Board} board
 * @param {number} from
 * @param {string} piece
 * @returns {number[]} Candidate destinations before checking king safety or friendly targets.
 */
function destinations(board, from, piece) {
  const targets = attacks(board, from);
  if (piece.toUpperCase() !== Role.PAWN) return targets;
  const captures = targets.filter((to) => board[to]);
  const forward = shift(from, 0, piece === Role.PAWN ? -1 : 1);
  if (forward !== null && !board[forward]) captures.push(forward);
  return captures;
}

/** @param {Board} board
 * @param {number} from
 * @param {number} to
 * @param {string} piece
 * @returns {Move[]} Move alternatives including all four promotions.
 */
function promotedMoves(board, from, to, piece) {
  if (!promotionRank(piece, to)) return [{ from, to, board }];
  return promotionRoles.map((role) => {
    const promotion = side(piece) === Color.WHITE ? role : role.toLowerCase();
    const next = board.slice();
    next[to] = promotion;
    return { from, to, board: next, promotion };
  });
}

/** Enumerate all white promotion combinations for this tilt.
 * @param {Board} board Position after the piece move.
 * @param {Direction|null} direction Chosen direction or null to skip.
 * @returns {TiltPlan[]} Legal resulting positions.
 */
export function tiltOptions(board, direction) {
  const plan = tiltPlan(board, direction);
  if (!plan) return [];
  let choices = [{}];
  for (const [square, role] of Object.entries(plan.promotions ?? {})) {
    if (side(role) === Color.WHITE)
      choices = choices.flatMap((choice) => promotionRoles.map((piece) => ({ ...choice, [square]: piece })));
  }
  return choices.flatMap((choice) => {
    const result = preview(board, direction, choice);
    return 'error' in result ? [] : [result];
  });
}

/** @param {Board} board
 * @param {number} from
 * @returns {number[]} Diagonal pawn attacks, including empty squares.
 */
function pawnAttacks(board, from) {
  const dy = board[from] === Role.PAWN ? -1 : 1;
  return [-1, 1].flatMap((dx) => {
    const to = shift(from, dx, dy);
    return to === null ? [] : [to];
  });
}

/** @param {string} piece
 * @param {number} destination
 * @param {Record<number,string>} choices
 * @returns {string} Role after shifting, with a queen as the default promotion.
 */
function shiftedRole(piece, destination, choices) {
  if (!promotionRank(piece, destination)) return piece;
  if (piece !== Role.PAWN) return Role.QUEEN.toLowerCase();
  return promotionRoles.some((role) => role === choices[destination]) ? choices[destination] : Role.QUEEN;
}
