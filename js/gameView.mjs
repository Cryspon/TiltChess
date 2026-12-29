import { MAX_WHITE_TURNS, Phase } from './constants.mjs';
import { el, show, number, button as getButton } from './dom.mjs';
import { session, mastered, solvedCount } from './session.mjs';
import { icon, pieceImage } from './board.mjs';
import { directionNames, preview, label } from './rules.mjs';
import { lessons } from './tutorial.mjs';
import { puzzles } from './puzzles.mjs';
import { hintCount } from './solver.mjs';
import { defaultMessage, stageTitle } from './messages.mjs';
const arrows = /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll('.pad [data-dir]'));
/**
 * @param {import('./match.mjs').Match} game
 */
function renderPad(game) {
  for (const button of arrows) {
    const dir = /** @type {import('./rules.mjs').Direction} */ (button.dataset.dir);
    const locked = 'error' in preview(game.board, dir);
    const name = 'Nach ' + directionNames[dir] + ' kippen';
    // Keep blocked arrows interactive so players can learn why a tilt is illegal.
    button.classList.toggle('locked', locked);
    /** @type {SVGElement} */ (button.querySelector('.lock')).style.display = locked ? '' : 'none';
    button.setAttribute('aria-label', name + (locked ? ' gesperrt. Grund anzeigen' : ''));
    button.setAttribute('aria-pressed', String(game.direction === dir));
  }
  const action = game.direction ? directionNames[game.direction] : '';
  getButton('confirm').disabled = !action;
  el('confirm').textContent = action ? action[0].toUpperCase() + action.slice(1) + ' kippen' : 'Bestätigen';
}

/** All input methods share one position and one set of legal actions.
 * @param {import('./board.mjs').BoardView} board Current game board.
 * @param {boolean} active Whether gestures are calibrated.
 * @returns {void}
 */
export function renderGame(board, active) {
  const state = viewState();
  drawPosition(board, state);
  drawTitle(state);
  drawStatus(state.moving, active);
  show('tilt-area', state.tilting);
  if (state.tilting) renderPad(session.game);
  drawActions(state);
  drawResult(state);
  drawMilestone(state.won && !state.inTutorial);
}

function viewState() {
  const { practice, game } = session;
  const inTutorial = practice !== null;
  const lessonDone = practice?.done ?? false;
  const phase = game.phase;
  const moving = phase === Phase.MOVE && !lessonDone;
  const tilting = phase === Phase.TILT && !lessonDone;
  const won = phase === Phase.WIN;
  const failed = phase === Phase.LOSE || phase === Phase.TRAPPED;
  const finished = won || failed || lessonDone;

  return { inTutorial, lessonDone, moving, tilting, won, failed, finished };
}
/** @typedef {ReturnType<typeof viewState>} ViewState */
/** @param {import('./board.mjs').BoardView} board Displayed board.
 * @param {ViewState} state Derived flags for the current phase and lesson. */
function drawPosition(board, { moving, won }) {
  const { game, practice, marks, feedbackError, selected, danger } = session;
  const displayed = game.plan?.board ?? game.board;
  const targets = [...marks];
  if (practice && moving && !feedbackError) {
    const task = practice.target(game.turn);
    if (task) targets.push(selected === task.from ? task.to : task.from);
  }
  board.draw(displayed, {
    legal: moving ? game.legal : [],
    selected,
    last: game.plan ? null : game.last,
    marks: targets,
    danger,
  });
  el('frame').classList.toggle('won', won);
  drawEdge(game);
}
/** @param {import('./match.mjs').Match} game */
function drawEdge(game) {
  show('edge', Boolean(game.direction));
  delete el('edge').dataset.dir;
  if (game.direction) {
    el('edge').dataset.dir = game.direction;
    el('edge').replaceChildren(icon('arrow', game.direction));
  }
}
/** @param {ViewState} state Turn phase. */
function drawTitle({ inTutorial, finished, won, lessonDone }) {
  const { practice, puzzleIndex } = session;
  const back = el('back').querySelector('span');
  if (back) back.textContent = inTutorial ? 'Menü' : 'Rätsel';
  show('step', inTutorial);
  el('step').textContent = practice?.stepLabel ?? '';
  if (practice)
    el('step').style.setProperty('--completion', ((practice.index + 1) / lessons.length) * 100 + '%');
  el('title').textContent = practice ? practice.lesson.title : 'Rätsel ' + number(puzzleIndex);
  drawTurn(finished);
  drawStage(won || lessonDone);
}
/** @param {boolean} finished Whether the puzzle or lesson has ended. */
function drawTurn(finished) {
  const { practice, game } = session;
  const shownTurn = game.phase === Phase.REPLY || finished ? game.turn : game.turn + 1;
  el('counter').textContent =
    practice && !practice.requiresMate
      ? ''
      : 'Zug ' + Math.min(MAX_WHITE_TURNS, shownTurn) + ' von ' + MAX_WHITE_TURNS;
}
/** @param {boolean} success Whether to show confirmation. */
function drawStage(success) {
  el('stage').textContent = stageTitle(session);
  el('stage').classList.toggle('accent', Boolean(session.game.direction || success));
  if (success) el('stage').prepend(icon('check', 'success-icon'));
}
/** @param {boolean} moving Whether White can move a piece.
 * @param {boolean} active Whether gestures are calibrated. */
function drawStatus(moving, active) {
  const { game, message, feedbackError, practice } = session;
  const status = el('status');
  writeInstruction(message || defaultMessage(session, active, mastered));
  if (session.tipLevel === hintCount) {
    const heading = document.createElement('strong');
    heading.textContent = 'Tipp ' + hintCount + ' von ' + hintCount;
    status.prepend(heading, document.createElement('br'));
  }
  status.classList.toggle('error', feedbackError);
  if (message) return;
  if (game.plan?.fallen.length && !practice?.requiresMate) {
    status.prepend(...game.plan.fallen.map((m) => pieceImage(m.piece)));
  }
  if (moving && game.fallen.length) {
    const note = document.createElement('span');
    note.className = 'visually-hidden';
    note.textContent = ' Vom Brett gefallen: ' + game.fallen.map((m) => label(m.piece)).join(', ') + '.';
    status.append(note);
  }
}
/** @param {ViewState} state Turn phase. */
function drawActions({ inTutorial, won, lessonDone, moving, tilting }) {
  const { practice, game } = session;
  show('actions', !inTutorial && !won);
  show('lesson-nav', inTutorial && !lessonDone);
  el('previous').textContent = practice?.first ? 'Spielanleitung' : 'Zurück';
  el('practice-next').textContent = practice?.last ? 'Zu den Rätseln' : 'Überspringen';
  getButton('undo').disabled = game.history.length === 0;
  show('hint', moving || tilting);
  drawHintButton();
}

function drawHintButton() {
  const { tipLevel, hintComplete } = session;
  el('hint').classList.toggle('active', tipLevel > 0 || session.hintUnavailable);
  let hintText = tipLevel ? 'Nächster Tipp (' + (tipLevel + 1) + '/' + hintCount + ')' : 'Hinweis';
  if (hintComplete) hintText = 'Hinweis schließen';
  el('hint').replaceChildren(icon('hint'), hintText);
}
/** @param {ViewState} state Turn phase. */
function drawResult({ finished, inTutorial, won, lessonDone, failed }) {
  const { game, practice, puzzleIndex } = session;

  show('result', finished);
  show('again', lessonDone || won);
  show('view-record', !inTutorial && finished);
  show('variation', !inTutorial && won && game.defenses.length > 1);
  if (lessonDone) el('proceed').textContent = practice?.last ? 'Zu den Rätseln' : 'Weiter';
  else if (failed) el('proceed').textContent = 'Erneut versuchen';
  else el('proceed').textContent = puzzleIndex === puzzles.length - 1 ? 'Zur Rätselliste' : 'Nächstes Rätsel';
}

/** @param {boolean} visible Tutorial wins do not count towards the collection. */
function drawMilestone(visible) {
  show('milestone', visible);
  if (!visible) return;
  const count = solvedCount();
  const complete = count === puzzles.length;
  const progress = el('milestone');
  progress.classList.toggle('complete', complete);
  progress.textContent = complete
    ? 'Alle ' + count + ' Rätsel gelöst!'
    : count + ' von ' + puzzles.length + ' Rätseln gelöst';
  if (complete) progress.prepend(icon('crown'));
}

/** Highlight control labels while keeping all other message content as plain text.
 * @param {string} text Instruction shown below the board.
 * @returns {void}
 */
export function writeInstruction(text) {
  const status = el('status');
  status.replaceChildren();
  // The capturing group preserves the control labels at odd indices.
  for (const [index, part] of text.split(/(Ohne Kippen|Rechts kippen|Neigung)/).entries()) {
    if (!part) continue;
    if (index % 2 === 1) {
      const label = document.createElement('strong');
      label.textContent = part;
      status.append(label);
    } else status.append(part);
  }
}
