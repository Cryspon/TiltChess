import { Phase, Tilt, Goal } from './constants.mjs';
import { coord } from './rules.mjs';

/**
 * Lessons use the same rules as puzzles.
 * Each lesson restricts the allowed player actions. The mate lesson has
 * a forced black reply and uses no tilt.
 */
export const lessons = [
  {
    goal: Goal.MOVE,
    title: 'Figur ziehen',
    position: '.k............nB..R..K...',
    task: 'Zieh den Turm von d2 nach d3. Du kannst auch erst d2 und dann d3 antippen.',
    from: 18,
    to: 13,
    success: 'Punkte zeigen dir freie Zielfelder, Ringe markieren Figuren, die du schlagen kannst.',
  },
  {
    goal: Goal.TILT,
    title: 'Kippen üben',
    position: '.k...........RnB.....K...',
    task: 'Neige dein Handy nach rechts oder tippe auf den rechten Pfeil. Wähle dann Rechts kippen.',
    success:
      'Der Springer ist vom Brett gefallen. Der Turm steht jetzt auf e3. Auch die beiden Könige sind ein Feld nach rechts gerutscht.',
  },
  {
    goal: Goal.MATE,
    title: 'Matt setzen',
    position: 'k..KQ....................',
    task: 'Zieh deinen König von d5 nach c4 und wähle Ohne Kippen.',
    from: 3,
    to: 7,
    replyTask: 'Der schwarze König steht jetzt auf a4. Zieh die Dame von e5 nach a1 und wähle Ohne Kippen.',
    finish: { from: 4, to: 20 },
    success: 'Die Dame gibt auf der a-Linie Schach. Dein König deckt b3, b4 und b5. Schachmatt!',
  },
  {
    goal: Goal.PROMOTION,
    title: 'Bauern umwandeln',
    position: '......P.......k..K.......',
    task: 'Kippe nach oben, um den Bauern auf b5 zu bringen. Bestätige die Richtung und wähle eine Figur.',
    success: 'Auch beim Ziehen auf die letzte Reihe kannst du den Bauern umwandeln.',
  },
];

/** Lesson order controls navigation. Each lesson defines its own goal. */
export class Tutorial {
  /**
   * @param {number} [index] Zero-based lesson index.
   */
  constructor(index = 0) {
    this.index = index;
    this.lesson = lessons[index];
    this.done = false;
  }

  /**
   * @returns {boolean} Whether Back opens the rules.
   */
  get first() {
    return this.index === 0;
  }
  /**
   * @returns {boolean} Whether the puzzle list follows this lesson.
   */
  get last() {
    return this.index === lessons.length - 1;
  }
  /**
   * @returns {boolean} Whether the lesson starts directly at the tilt decision.
   */
  get startsWithTilt() {
    return this.lesson.goal === Goal.TILT || this.lesson.goal === Goal.PROMOTION;
  }
  /**
   * @returns {boolean} Whether the lesson includes a tilt decision.
   */
  get allowsTilt() {
    return this.lesson.goal !== Goal.MOVE;
  }
  /**
   * @returns {boolean} Whether the lesson requires checkmate.
   */
  get requiresMate() {
    return this.lesson.goal === Goal.MATE;
  }
  /**
   * @returns {string} Current step and total lesson count.
   */
  get stepLabel() {
    return 'Schritt ' + (this.index + 1) + ' von ' + lessons.length;
  }

  /**
   * Supply the same required move to both the board highlight and validation.
   * @param {number} turn Number of completed white turns.
   * @returns {{from:number,to:number}|undefined} Next required piece move, if any.
   */
  target(turn) {
    if (this.startsWithTilt) return undefined;
    if (turn) return this.lesson.finish;
    if (this.lesson.from !== undefined && this.lesson.to !== undefined)
      return { from: this.lesson.from, to: this.lesson.to };
    return undefined;
  }

  /**
   * @param {number} turn Number of completed white turns.
   * @param {number} from Source square.
   * @param {number} to Destination square.
   * @returns {string|null} Guidance for an unexpected move.
   */
  moveError(turn, from, to) {
    const target = this.target(turn);
    if (!target) return this.lesson.task;
    if (from === target.from && to === target.to) return null;
    return 'Zieh für diese Übung von ' + coord(target.from) + ' nach ' + coord(target.to) + '.';
  }

  /**
   * @param {import('./rules.mjs').Direction|null} direction Selected tilt direction.
   * @returns {string|null} Lesson-specific guidance, or null for the normal preview message.
   */
  tiltHint(direction) {
    if (this.requiresMate) {
      return direction ? 'Wähle für diese Übung Ohne Kippen.' : 'Wähle diesmal Ohne Kippen.';
    }
    if (!direction) return this.lesson.task;
    if (this.lesson.goal === Goal.PROMOTION)
      return direction === Tilt.UP
        ? 'Bestätige die Richtung und wähle deine neue Figur.'
        : 'Kippe für diese Übung nach oben.';
    return direction === Tilt.RIGHT ? null : 'Kippe für diese Übung nach rechts.';
  }

  /**
   * @param {import('./rules.mjs').Direction|null} direction Selected tilt direction.
   * @param {boolean} skip Whether the player skipped the tilt.
   * @returns {string|null} Guidance for an incorrect tilt decision.
   */
  tiltError(direction, skip) {
    if (this.lesson.goal === Goal.PROMOTION)
      return skip || direction !== Tilt.UP ? 'Kippe nach oben und bestätige die Richtung.' : null;
    if (this.startsWithTilt && (skip || direction !== Tilt.RIGHT)) {
      return 'Kippe nach rechts und bestätige die Vorschau.';
    }
    return this.requiresMate && !skip ? 'Tippe für diese Übung auf Ohne Kippen.' : null;
  }

  /**
   * Tilt and promotion lessons require confirmation; the piece-move lesson does not.
   * @param {import('./constants.mjs').GamePhase} phase Turn phase after the input.
   * @returns {void}
   */
  advance(phase) {
    if (!this.allowsTilt) this.done = phase === Phase.TILT;
    else if (this.requiresMate) this.done = phase === Phase.WIN;
    else this.done = phase === Phase.PRACTICED;
  }
}
