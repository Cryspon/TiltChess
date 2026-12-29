import { Tilt, Goal, StorageKey, Role, Phase, Color, Screen } from './constants.mjs';
import { session, saved, branches, solvedCount, mastered } from './session.mjs';
import { el, button as getButton } from './dom.mjs';
import { preferences } from './storage.mjs';
import { puzzles } from './puzzles.mjs';
import { replyKey } from './record.mjs';
import { check, parse, preview, side } from './rules.mjs';
import { hintCount } from './solver.mjs';
import { icon, miniature, pieceImage, BoardView } from './board.mjs';
import { navigation, sheet, drawCollection } from './navigation.mjs';
import { bindInput, boardInput } from './input.mjs';

import { refreshSensorControls, showLevel } from './sensorView.mjs';
import { defaultMessage } from './messages.mjs';
import { renderGame, writeInstruction } from './gameView.mjs';
import { Tutorial, lessons } from './tutorial.mjs';
import { feedback } from './feedback.mjs';
import { settings } from './settings.mjs';

import { glide, slide, reducedMotion } from './animations.mjs';
import { askPromotions, closePromotion, promotionOpen } from './promotionView.mjs';
import { PhoneInput } from './phoneInput.mjs';
const replyDelayMs = 510;
const replySlideMs = 300;
const actions = boardInput(playMove, warn, render);
const board = new BoardView(el('board'), actions);
const phone = new PhoneInput(updateSensor, onTilt);
const prefs = preferences();
const effects = feedback(prefs.values);
const controls = settings(prefs, phone, effects, solvedCount, resetProgress);
document.addEventListener('click', effects.unlock, true);
document.addEventListener('pointerdown', effects.unlock, true);
document.addEventListener('keydown', effects.unlock, true);

for (const term of document.querySelectorAll('#rules dt[data-role]')) {
  const role = Object.values(Role).find((value) => value === term.getAttribute('data-role'));
  if (!role) throw new Error('Unbekannte Figur im Regeltext');
  term.prepend(pieceImage(role));
}
// The diagrams follow the same tilt rules and piece selection as the lesson.
const example = lessons.find((lesson) => lesson.goal === Goal.TILT);
if (example) {
  const plan = preview(parse(example.position), Tilt.RIGHT);
  if (!('error' in plan)) {
    const after = plan.board.map((piece) => piece ?? '.').join('');
    el('example-boards').append(miniature(example.position), icon('arrow'), miniature(after));
  }
}
window.addEventListener('storage', ({ key }) => {
  if (
    key !== null &&
    ![StorageKey.COMPLETED, StorageKey.DEFENSES].some(
      (prefix) => key === prefix || key.startsWith(prefix + '.item.')
    )
  )
    return;
  if (sheet.open && !el('settings').hidden) controls.refreshProgress();
  if (session.screenName === Screen.LIST) refreshList();
  if (session.current?.phase === Phase.WIN && !session.practice) {
    if (saved.has(puzzles[session.puzzleIndex].position)) render();
    else showUnsavedWin();
  }
});

// Restore the focused card after another tab updates progress.
function refreshList() {
  const focused = Array.from(el('choices').children).indexOf(document.activeElement ?? document.body);
  drawCollection(start);
  const card = el('choices').children[focused];
  if (card instanceof HTMLElement) card.focus({ preventScroll: true });
}

/** @type {number|undefined} */
let timer;
const routes = navigation({ board, phone, controls, start, cancelPending });
const { navigate } = routes;
bindInput({
  navigation: routes,
  phone,
  start,
  restart,
  nextLesson,
  nextDefense,
  choose,
  finish,
  undo,
  render,
  pick: actions.pick,
});

function render() {
  renderGame(board, phone.active);
  refreshSensorControls(phone);
}

function resetProgress() {
  const cleared = saved.reset();
  const variantsCleared = branches.reset();
  if (session.screenName === Screen.LIST) drawCollection(start);
  if (session.practice === null && session.current?.phase === Phase.WIN) {
    showUnsavedWin();
  }
  return cleared && variantsCleared;
}

// Resetting progress leaves the current checkmate on screen.
function showUnsavedWin() {
  el('milestone').hidden = true;
  el('status').textContent = 'Du hast Schwarz in zwei Zügen mattgesetzt.';
}

function cancelPending() {
  closePromotion();
  clearTimeout(timer);
  board.cancel();
  el('board')
    .getAnimations?.({ subtree: true })
    .forEach((animation) => animation.cancel());
}

function resetSelection(level = 0) {
  session.resetSelection(level);
  phone.disarm();
}

/**
 * @param {number} index Zero-based puzzle index.
 * @param {Tutorial|null} lesson Optional lesson with its own starting position.
 */
function start(index, lesson = null) {
  navigate(Screen.PLAY);
  session.start(index, lesson);
  phone.disarm();
  render();
  document.title = 'TiltChess – ' + el('title').textContent;
}

function restart() {
  start(session.puzzleIndex, session.practice && new Tutorial(session.practice.index));
}

function nextLesson() {
  if (!session.practice) return;
  if (!session.practice.last) start(session.puzzleIndex, new Tutorial(session.practice.index + 1));
  else navigate(Screen.LIST);
}

/**
 * Refresh sensor controls without replacing a hint or an open tilt preview.
 * @param {string} status Sensor status message.
 */
function updateSensor(status) {
  session.reportSensor(status);
  if (session.current?.phase === Phase.TILT && !session.message && !session.game.direction) {
    writeInstruction(defaultMessage(session, phone.active, mastered));
  }
  refreshSensorControls(phone);
}

/** @param {import('./sensors.mjs').TiltReading} reading Calibrated tilt reading. */
function onTilt({ x, y, direction }) {
  if (sheet.open || promotionOpen() || session.current?.phase !== Phase.TILT || session.practice?.done)
    return;
  showLevel(x, y);
  if (direction && direction !== session.game.direction) choose(direction, { viaSensor: true });
}

/**
 * @param {string} text Instruction or error shown to the player.
 * @param {number|null} [square] Square to highlight if the king is threatened.
 */
function warn(text, square = null) {
  session.warn(text, square);
  render();
}

/**
 * @param {number} from White piece's starting square.
 * @param {number} to Chosen destination.
 * @param {boolean} dragged Skip the slide animation after a drag.
 */
function playMove(from, to, dragged) {
  const error = session.practice?.moveError(session.game.turn, from, to);
  if (error) return warn(error);
  const alternatives = session.game.legal.filter(
    (move) => move.from === from && move.to === to && move.promotion
  );
  if (alternatives.length) {
    askPromotions([to], (roles) => commitMove(from, to, dragged, roles[to]));
    return;
  }
  commitMove(from, to, dragged);
}

/** @param {number} from Starting square.
 * @param {number} to Destination square.
 * @param {boolean} dragged Whether the piece was dragged to its destination.
 * @param {string} [promotion] Selected promotion piece.
 */
function commitMove(from, to, dragged, promotion) {
  const capture = Boolean(session.game.board[to]);
  if (!session.game.play(from, to, promotion)) return;
  effects.play(capture ? 'capture' : 'move');
  // Carry the hint level into the tilt phase, but leave the last hint available.
  const oldLevel = Math.min(session.tipLevel, hintCount - 1);
  resetSelection(oldLevel);
  session.practice?.advance(session.game.phase);
  render();
  if (!dragged) slide(el('board'), from, to);
}

/** Selecting the same arrow again cancels the preview without undoing the piece move.
 * @param {import('./rules.mjs').Direction} direction
 * @param {{viaSensor?:boolean}} [options] Sensor gestures already disarm the filter.
 */
function choose(direction, { viaSensor = false } = {}) {
  if (!canTilt()) return;
  if (!viaSensor) phone.disarm();
  session.clearFeedback();
  const plan = session.game.choose(session.game.direction === direction ? null : direction);
  if (!plan) return;
  if ('error' in plan) {
    effects.play('blocked');
    return warn(plan.error, plan.index);
  }
  render();
  if (session.game.plan) animateTilt(plan, direction);
}
/** @param {import('./rules.mjs').TiltPlan} plan Preview ready for confirmation.
 * @param {import('./rules.mjs').Direction} direction Tilt direction. */
function animateTilt(plan, direction) {
  effects.play(plan.fallen.length ? 'fall' : 'slide');
  glide(el('board'), plan, direction, pieceImage);
}

/**
 * @param {boolean} skip Discard the preview and complete the turn without tilting.
 */
function finish(skip) {
  if (session.current?.phase !== Phase.TILT || session.practice?.done) return;
  const error = session.practice?.tiltError(session.game.direction, skip);
  if (error) {
    if (session.practice?.requiresMate) session.game.choose(null);
    return warn(error);
  }
  if (skip) return completeTurn(true);
  confirmTilt();
}

/** Request promotions only after the player has settled on a direction. */
function confirmTilt() {
  const { direction, plan } = session.game;
  const squares = Object.entries(plan?.promotions ?? {})
    .filter(([, role]) => side(role) === Color.WHITE)
    .map(([square]) => Number(square));
  if (direction && squares.length) {
    phone.disarm();
    askPromotions(squares, (roles) => {
      const updated = session.game.choose(direction, roles);
      if (!updated) return;
      if ('error' in updated) return warn(updated.error, updated.index);
      completeTurn(false);
    });
    return;
  }
  completeTurn(false);
}

/** @param {boolean} skip Whether the player declined the tilt. */
function completeTurn(skip) {
  if (!session.game.finish({ skipTilt: skip })) return;
  resetSelection();
  afterTurn();
}

function afterTurn() {
  session.practice?.advance(session.game.phase);
  if (session.game.phase === Phase.WIN) {
    effects.play('win');
    if (session.practice === null) {
      const position = puzzles[session.puzzleIndex].position;
      // Tutorial checkmates do not count toward puzzle progress.
      const result = saved.mark(position);
      const reply = session.game.firstReply;
      session.reportSave(reply ? branches.mark(replyKey(position, reply)) && result : result);
    }
  } else if (check(session.game.board, Color.BLACK)) effects.play('check');
  render();
  if (session.practice?.done || session.game.phase !== Phase.REPLY) return;
  scheduleReply();
}

function scheduleReply() {
  const keyboard = document.activeElement?.matches('#confirm:focus-visible,#skip:focus-visible');

  // Pause briefly to distinguish the tilt from Black's reply.
  timer = setTimeout(
    () => {
      const reply = session.game.reply();
      if (!reply) return;
      getButton('game-record').disabled = false;
      replySound();
      render();
      // Restore keyboard focus only if the player has not focused another control.
      if (keyboard && !sheet.open && document.activeElement === document.body) {
        const target = el('board').querySelector('.movable');
        if (target instanceof HTMLElement) target.focus();
      }
      slide(el('board'), reply.from, reply.to, replySlideMs);
    },
    reducedMotion() ? 0 : replyDelayMs
  );
}

function replySound() {
  effects.play(session.game.replyCaptured ? 'capture' : 'move');
  if (session.game.inCheck) effects.play('check');
}

/** Prefer unsolved replies before repeating variations. */
function nextDefense() {
  if (session.current?.phase !== Phase.WIN) return;
  const current = session.game.firstReply;
  if (!current) return;
  const choices = session.game.defenses;
  const index = choices.findIndex(
    (m) => m.from === current.from && m.to === current.to && m.promotion === current.promotion
  );
  const order = choices.slice(index + 1).concat(choices.slice(0, index));
  const next = order.find((m) => !mastered(m)) || order[0];
  if (!next || !session.game.changeDefense(next.from, next.to, next.promotion)) return;
  resetSelection();
  replySound();
  render();
  slide(el('board'), next.from, next.to, replySlideMs);
}

function undo() {
  cancelPending();
  if (!session.game.undo()) return;
  resetSelection();
  render();
}

function canTilt() {
  return session.current?.phase === Phase.TILT && !session.practice?.done && !sheet.open;
}
