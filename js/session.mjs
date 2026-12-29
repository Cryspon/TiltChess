import { Screen, StorageKey } from './constants.mjs';
import { replyKey } from './record.mjs';
import { progress } from './storage.mjs';
import { puzzles } from './puzzles.mjs';

import { Match } from './match.mjs';
/** @typedef {import('./tutorial.mjs').Tutorial} Tutorial */
/** @typedef {(typeof Screen)[keyof typeof Screen]} ScreenName */
/** @typedef {{text:string,from?:number,to?:number,done?:boolean,unavailable?:boolean}} Advice */

function emptyFeedback() {
  return {
    message: '',
    marks: /** @type {number[]} */ ([]),
    danger: /** @type {number|null} */ (null),
    feedbackError: false,
    hintComplete: false,
    hintUnavailable: false,
  };
}

/** Holds the active game, lesson, selection and temporary feedback for one session. */
export class Session {
  /** @type {Match|null} */
  #current = null;
  /** @type {Tutorial|null} */
  #lesson = null;
  /** @type {ScreenName} */
  #screen = Screen.HOME;
  #index = 0;
  #persisted = true;
  #sensor = '';
  /** @type {number|null} */
  #selection = null;
  #level = 0;
  #feedback = emptyFeedback();
  /** @returns {Match} Active game. Access outside a game is a programming error. */
  get game() {
    if (!this.#current) throw new Error('Keine Partie geöffnet.');
    return this.#current;
  }
  /** @returns {Match|null} Current game if a puzzle is open. */
  get current() {
    return this.#current;
  }
  /** @returns {Tutorial|null} Current lesson. */
  get practice() {
    return this.#lesson;
  }
  /** @returns {ScreenName} Visible screen. */
  get screenName() {
    return this.#screen;
  }
  /** @returns {number} List index to restore on return. */
  get puzzleIndex() {
    return this.#index;
  }
  /** @returns {number|null} Selected square. */
  get selected() {
    return this.#selection;
  }
  /** @returns {boolean} Whether progress was saved. */
  get savedLocally() {
    return this.#persisted;
  }
  /** @returns {string} Latest sensor message. */
  get sensorStatus() {
    return this.#sensor;
  }
  /** @returns {number} Current hint level. */
  get tipLevel() {
    return this.#level;
  }
  /** @returns {boolean} Whether the next press closes the hint. */
  get hintComplete() {
    return this.#feedback.hintComplete;
  }
  /** @returns {boolean} Whether the current position has no matching hint. */
  get hintUnavailable() {
    return this.#feedback.hintUnavailable;
  }
  /** @returns {string} Hint or error message. */
  get message() {
    return this.#feedback.message;
  }
  /** @returns {readonly number[]} Highlighted squares. */
  get marks() {
    return Object.freeze(this.#feedback.marks);
  }
  /** @returns {number|null} Square of the threatened king. */
  get danger() {
    return this.#feedback.danger;
  }
  /** @returns {boolean} Whether to display an error. */
  get feedbackError() {
    return this.#feedback.feedbackError;
  }

  /** Clear feedback; restart the hint sequence if the last hint was reached.
   * @returns {void} */
  clearFeedback() {
    if (this.#feedback.hintComplete) this.#level = 0;
    this.#feedback = emptyFeedback();
  }
  /** @param {number} [nextLevel] Preserve the hint level when entering the tilt preview.
   * @returns {void} */
  resetSelection(nextLevel = 0) {
    this.clearFeedback();
    this.#selection = null;
    this.#level = nextLevel;
  }
  /** @param {ScreenName} name Destination screen.
   * @returns {void}
   */
  navigate(name) {
    this.#screen = name;
    if (name === Screen.PLAY) return;
    this.#current = null;
    this.#lesson = null;
    this.resetSelection();
  }
  /** @param {number} puzzle Zero-based puzzle index.
   * @param {Tutorial|null} [practice] Optional tutorial step.
   * @returns {void}
   */
  start(puzzle, practice = null) {
    this.#index = puzzle;
    this.#lesson = practice;
    this.#persisted = true;
    this.#current = new Match(this.#lesson?.lesson.position ?? puzzles[this.#index].position, {
      startWithTilt: this.#lesson?.startsWithTilt,
    });
    this.resetSelection();
  }
  /** @param {number|null} square Square to select or null to deselect.
   * @returns {void}
   */
  select(square) {
    this.clearFeedback();
    this.#selection = square;
  }
  /** @param {string} text Error message.
   * @param {number|null} [square] Affected king's square.
   * @returns {void}
   */
  warn(text, square = null) {
    this.clearFeedback();
    this.#feedback.message = text;
    this.#feedback.feedbackError = true;
    this.#feedback.danger = square;
  }
  /** @param {Advice} advice Requested hint and optional highlights.
   * @param {number} [step] Hint level.
   * @returns {void}
   */
  advise(advice, step = 0) {
    this.clearFeedback();
    this.#feedback.hintUnavailable = Boolean(advice.unavailable);
    this.#level = this.#feedback.hintUnavailable ? 0 : step;
    this.#feedback.message = advice.text;
    this.#feedback.hintComplete = Boolean(advice.done);
    for (const field of [advice.from, advice.to])
      if (typeof field === 'number') this.#feedback.marks.push(field);
  }
  /** @param {string} status Current sensor status.
   * @returns {void}
   */
  reportSensor(status) {
    this.#sensor = status;
  }
  /** @param {boolean} success Whether the results were saved.
   * @returns {void}
   */
  reportSave(success) {
    this.#persisted = success;
  }
}
export const session = Object.freeze(new Session());
export const saved = progress();
export const branches = progress(undefined, StorageKey.DEFENSES);

/** @returns {number} Count only puzzles in the current collection. */
export function solvedCount() {
  return puzzles.filter((p) => saved.has(p.position)).length;
}

/** @param {import('./rules.mjs').Move} reply Black's reply.
 * @returns {boolean} Whether this variation of the current puzzle has been solved.
 */
export function mastered(reply) {
  return branches.has(replyKey(puzzles[session.puzzleIndex].position, reply));
}
