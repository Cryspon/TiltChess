import { MAX_WHITE_TURNS, Phase, Color } from './constants.mjs';
import { parse, moves, mate, preview, check } from './rules.mjs';
import { defense } from './solver.mjs';

/**
 * Each entry starts with the state before White moved, allowing undo.
 * Confirmation and Black's reply add the fields needed for replay.
 * @typedef {import('./rules.mjs').Board} Board
 * @typedef {import('./rules.mjs').Move} Move
 * @typedef {import('./rules.mjs').Motion} Motion
 * @typedef {import('./rules.mjs').Direction} Direction
 * @typedef {object} HistoryEntry
 * @property {Board} board Position before the white move.
 * @property {Move|null} last Previously displayed move.
 * @property {number} turn White turns completed before this entry.
 * @property {Motion[]} fallen Pieces lost in the preceding tilt.
 * @property {Move} move White piece move.
 * @property {Direction|null} [direction] Confirmed direction, or null if skipped.
 * @property {Board} [after] Position after the completed white turn.
 * @property {Motion[]} [removed] Pieces lost during this turn.
 * @property {Record<number,string>} [tiltPromotions] Promotions keyed by destination square.
 * @property {Move} [reply] Black reply, when played.
 */

// Positions and moves form small, acyclic trees. Freezing them lets the game,
// preview and history share the same data safely.
/** @template T
 * @param {T} value
 * @returns {T}
 */
function freezeTree(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeTree(child);
    Object.freeze(value);
  }
  return value;
}

/**
 * The game runs independently of browser events and timers. Only finish()
 * commits a preview, so a sensor event cannot complete a turn.
 */
export class Match {
  /** @type {Board} */
  #board;
  /** @returns {Board} Current position before any pending tilt. */
  get board() {
    return this.#board;
  }
  /** @type {number} */
  #turn;
  /** @returns {number} Completed white turns. */
  get turn() {
    return this.#turn;
  }
  /** @type {import('./constants.mjs').GamePhase} */
  #phase;
  /** @returns {import('./constants.mjs').GamePhase} Current turn phase. */
  get phase() {
    return this.#phase;
  }
  /** @type {Direction|null} */
  #direction;
  /** @returns {Direction|null} Direction of the pending preview. */
  get direction() {
    return this.#direction;
  }
  /** @type {import('./rules.mjs').TiltPlan|null} */
  #plan;
  /** @returns {import('./rules.mjs').TiltPlan|null} Planned shift, including pieces that fall off. */
  get plan() {
    return this.#plan;
  }
  /** @type {Move|null} */
  #last;
  /** @returns {Move|null} Last visible piece move. */
  get last() {
    return this.#last;
  }
  /** @type {HistoryEntry[]} */
  #history;
  /** @returns {HistoryEntry[]} Snapshot of the move history. */
  get history() {
    return freezeTree(this.#history.map((entry) => ({ ...entry })));
  }
  /** @type {Move[]} */
  #legal;
  /** @returns {Move[]} Legal piece moves before the tilt. */
  get legal() {
    return freezeTree(this.#legal);
  }
  /** @type {Motion[]} */
  #fallen;
  /** @returns {Motion[]} Pieces lost in the last tilt. */
  get fallen() {
    return freezeTree(this.#fallen);
  }

  /**
   * @param {string} position Squares from a5 to e1, with dots for empty squares.
   * @param {{startWithTilt?: boolean}} [options] Start the tilt lesson after the piece move.
   */
  constructor(position, { startWithTilt = false } = {}) {
    this.#board = freezeTree(parse(position));
    this.#history = [];
    this.#turn = 0;
    this.#last = null;
    this.#fallen = [];
    this.#legal = [];
    this.#phase = Phase.MOVE;
    this.#direction = null;
    this.#plan = null;
    this.#startTurn();
    if (startWithTilt) this.#phase = Phase.TILT;
  }

  /**
   * Begin a white turn with fresh legal moves and no pending preview.
   * @returns {void}
   */
  #startTurn() {
    this.#legal = freezeTree(moves(this.#board, Color.WHITE));
    this.#phase = this.#legal.length ? Phase.MOVE : Phase.TRAPPED;
    this.#direction = null;
    this.#plan = null;
  }

  /**
   * @param {number} from Source square.
   * @param {number} to Destination square.
   * @param {string} [promotion] Selected promotion role.
   * @returns {boolean} Whether the piece moved successfully.
   */
  play(from, to, promotion) {
    if (this.#phase !== Phase.MOVE) return false;
    const move = this.#legal.find((m) => m.from === from && m.to === to && m.promotion === promotion);
    if (!move) return false;
    const { board, last, turn, fallen } = this;
    this.#history.push({ board, last, turn, fallen, move });
    this.#board = move.board;
    this.#last = move;
    this.#fallen = [];
    this.#phase = Phase.TILT;
    return true;
  }

  /**
   * @param {Direction|null} direction Pass null to cancel the preview.
   * @param {Record<number,string>} [choices] Promotion choices for this preview.
   * @returns {import('./rules.mjs').Preview|undefined} Preview or error; undefined outside the tilt phase.
   */
  choose(direction, choices = {}) {
    if (this.#phase !== Phase.TILT) return;
    const plan = preview(this.#board, direction, choices);
    if ('error' in plan) {
      this.#direction = null;
      this.#plan = null;
      return plan;
    }
    this.#direction = direction;
    this.#plan = this.#direction ? freezeTree(plan) : null;
    return plan;
  }

  /**
   * Without a direction, the player must explicitly skip the tilt.
   * @param {{skipTilt?:boolean}} [options] Set skipTilt to discard any pending preview.
   * @returns {boolean} Whether White completed the turn.
   */
  finish({ skipTilt: skip = false } = {}) {
    if (this.#phase !== Phase.TILT || (!this.#plan && !skip)) return false;
    if (!skip && this.#plan) {
      this.#board = this.#plan.board;
      this.#fallen = this.#plan.fallen;
      this.#last = null;
    }
    // Tilt and promotion lessons can start without a preceding piece move.
    const entry = this.#history.at(-1);
    if (entry) {
      entry.direction = skip ? null : this.#direction;
      entry.after = this.#board;
      entry.removed = this.#fallen;
      entry.tiltPromotions = this.#confirmedPromotions(skip);
    }
    this.#direction = this.#plan = null;
    this.#turn++;
    this.#resolveTurn();
    return true;
  }
  /** @param {boolean} skip Whether the tilt was skipped. */
  #confirmedPromotions(skip) {
    return skip ? undefined : this.#plan?.promotions;
  }
  #resolveTurn() {
    if (!this.#history.length) this.#phase = Phase.PRACTICED;
    else if (mate(this.#board, Color.BLACK)) this.#phase = Phase.WIN;
    else if (this.#turn >= MAX_WHITE_TURNS || !moves(this.#board, Color.BLACK).length)
      this.#phase = Phase.LOSE;
    else this.#phase = Phase.REPLY;
  }

  /**
   * Black moves one piece and never tilts.
   * @returns {Move|undefined} The reply if it was Black's turn.
   */
  reply() {
    if (this.#phase !== Phase.REPLY) return;
    const reply = defense(this.#board);
    if (!reply || !this.#history.length) throw new Error('Schwarze Antwort ohne gültigen ersten Zug.');
    this.#last = freezeTree(reply);
    this.#history[0].reply = this.#last;
    this.#board = this.#last.board;
    this.#startTurn();
    return this.#last;
  }

  /**
   * @returns {Move[]} All legal replies to White's first turn.
   */
  get defenses() {
    const first = this.#history[0];
    return first?.reply && first.after ? moves(first.after, Color.BLACK) : [];
  }

  /**
   * After mate, replay a different defense from the original position
   * after White's first turn. This preserves the key move across variations.
   * @param {number} from Source square.
   * @param {number} to Destination square.
   * @param {string} [promotion] Black promotion choice.
   * @returns {boolean} Whether play resumed at White's second move.
   */
  changeDefense(from, to, promotion) {
    if (this.#phase !== Phase.WIN) return false;
    const first = this.#history[0];
    const next = this.defenses.find((m) => m.from === from && m.to === to && m.promotion === promotion);
    if (
      !first.reply ||
      !next ||
      (first.reply.from === from && first.reply.to === to && first.reply.promotion === promotion)
    )
      return false;
    this.#history.length = 1;
    this.#turn = 1;
    first.reply = this.#last = freezeTree(next);
    this.#board = next.board;
    this.#fallen = first.removed ?? [];
    this.#startTurn();
    return true;
  }

  /**
   * One entry covers a white turn and Black's reply.
   * @returns {boolean} Whether the last white turn was undone.
   */
  undo() {
    const previous = this.#history.pop();
    if (!previous) return false;
    const { board, last, turn, fallen } = previous;
    this.#board = board;
    this.#last = last;
    this.#turn = turn;
    this.#fallen = fallen;
    this.#startTurn();
    return true;
  }

  /**
   * @returns {boolean} Whether White is in check.
   */
  get inCheck() {
    return check(this.#board, Color.WHITE);
  }

  /** @returns {Move|undefined} Black's actual reply. */
  get firstReply() {
    return this.#history[0]?.reply;
  }

  /** @returns {boolean} Whether Black captured a piece. */
  get replyCaptured() {
    const reply = this.firstReply;
    return Boolean(reply && this.#history[0].after?.[reply.to]);
  }

  /** @returns {Board} While a tilt is pending, hints refer to the position before the piece moved. */
  get hintBoard() {
    return this.#phase === Phase.TILT ? (this.#history.at(-1)?.board ?? this.#board) : this.#board;
  }
}
