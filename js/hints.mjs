import { Phase } from './constants.mjs';

import { hint, hintCount } from './solver.mjs';
import { puzzles } from './puzzles.mjs';
/** Show the next hint or dismiss the last one.
 * @param {Readonly<import('./session.mjs').Session>} session Current game and hint level.
 * @returns {void}
 */
export function toggleHint(session) {
  if (session.hintComplete) {
    session.clearFeedback();
    return;
  }
  const played = session.game.phase === Phase.TILT ? session.game.last : null;
  const startBoard = session.game.hintBoard;
  const level = Math.min(session.tipLevel + 1, hintCount);
  const advice = hint(startBoard, session.game.turn, puzzles[session.puzzleIndex].clue, level, played);
  // Highlights refer to the position before the piece moved.
  const { text, done, unavailable } = advice;
  session.advise(played ? { text, done, unavailable } : advice, level);
}
