import { Phase, Tilt, Screen, Panel } from './constants.mjs';
import { session } from './session.mjs';
import { el } from './dom.mjs';
import { sheet } from './navigation.mjs';
import { Tutorial } from './tutorial.mjs';
import { puzzles } from './puzzles.mjs';
import { icon } from './board.mjs';
import { toggleHint } from './hints.mjs';
/**
 * @typedef {object} Actions
 * @property {ReturnType<typeof import('./navigation.mjs').navigation>} navigation
 * @property {import('./phoneInput.mjs').PhoneInput} phone
 * @property {(index:number,lesson?:Tutorial)=>void} start
 * @property {()=>void} restart
 * @property {()=>void} nextLesson
 * @property {()=>void} nextDefense
 * @property {(direction:import('./rules.mjs').Direction)=>void} choose
 * @property {(skip:boolean)=>void} finish
 * @property {()=>void} undo
 * @property {()=>void} render
 * @property {(index:number|null)=>void} pick
 */
/** Bind the controls once at startup.
 * @param {Actions} actions Actions for the current session.
 * @returns {void}
 */
export function bindInput(actions) {
  bindNavigation(actions);
  bindPlay(actions);
  bindSensor(actions);
  bindKeys(actions);
}
/** @param {Actions} actions */
function bindNavigation({ navigation: { openSheet, navigate, closeSheet }, start, nextLesson, nextDefense }) {
  el('gear').onclick =
    el('game-settings').onclick =
    el('list-settings').onclick =
      () => openSheet(Panel.SETTINGS);
  el('variation').onclick = nextDefense;
  el('view-record').onclick = el('game-record').onclick = () => openSheet(Panel.HISTORY);
  el('open-list').onclick = () => navigate(Screen.LIST);
  el('list-back').onclick = el('game-home').onclick = () => navigate(Screen.HOME);
  el('open-rules').onclick = el('reference').onclick = () => openSheet(Panel.RULES);
  el('more').onclick = () => openSheet(Panel.OPTIONS);
  el('back').onclick = () => navigate(session.practice === null ? Screen.LIST : Screen.HOME);
  el('previous').onclick = () =>
    !session.practice || session.practice.first
      ? openSheet(Panel.RULES)
      : start(session.puzzleIndex, new Tutorial(session.practice.index - 1));
  el('practice-next').onclick = nextLesson;
  el('tutorial').onclick = () => start(0, new Tutorial());
  el('rules-list').onclick = () => navigate(Screen.LIST);
  el('to-home').onclick = () => navigate(Screen.HOME);
  el('close').onclick = closeSheet;
}
/** @param {Actions} actions */
function bindPlay({ choose, finish, undo, restart, nextLesson, start, navigation: { navigate }, render }) {
  const arrows = /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll('.pad [data-dir]'));
  for (const button of arrows) {
    const direction = Object.values(Tilt).find((d) => d === button.dataset.dir);
    if (!direction) throw new Error('Unbekannte Kipprichtung');
    button.append(icon('arrow', direction), icon('lock', 'lock'));
    button.addEventListener('click', () => choose(direction));
  }
  el('confirm').onclick = () => finish(false);
  el('skip').onclick = () => finish(true);
  el('undo').onclick = undo;
  el('restart').onclick = el('reset').onclick = el('again').onclick = restart;
  el('proceed').onclick = () => {
    if (session.practice?.done) return nextLesson();
    if (session.game.phase !== Phase.WIN) return restart();
    if (session.puzzleIndex + 1 < puzzles.length) start(session.puzzleIndex + 1);
    else navigate(Screen.LIST);
  };

  el('hint').onclick = () => {
    toggleHint(session);
    render();
  };
}
/** @param {Actions} actions */
function bindSensor({ phone, navigation: { openSheet, closeSheet } }) {
  el('enable').onclick = () => phone.start();
  el('sensor').onclick = () => (phone.active ? openSheet(Panel.OPTIONS) : phone.start());
  el('toggle-sensor').onclick = () => {
    closeSheet();
    if (phone.active) phone.stop();
    else phone.start();
  };
  el('recalibrate').onclick = () => {
    closeSheet();
    phone.calibrate();
  };
}
/** @param {Actions} actions */
function bindKeys({ choose, pick, navigation: { openSheet } }) {
  document.addEventListener('keydown', (event) => {
    if (!isGameKey(event)) return;
    /** @type {Record<string,import('./rules.mjs').Direction|undefined>} */
    const keys = { ArrowUp: Tilt.UP, ArrowDown: Tilt.DOWN, ArrowRight: Tilt.RIGHT, ArrowLeft: Tilt.LEFT };
    const direction = keys[event.key];
    if (direction && session.game.phase === Phase.TILT && !session.practice?.done) {
      event.preventDefault();
      if (!event.repeat) choose(direction);
    }
    if (event.key === 'Escape') {
      if (session.game.direction) choose(session.game.direction);
      else if (session.selected !== null) pick(null);
      else openSheet(Panel.OPTIONS);
    }
  });
}

/**
 * Tap and drag share the same legal moves.
 * @param {(from:number,to:number,dragged:boolean)=>void} playMove Play the selected move.
 * @param {(message:string)=>void} warn Explain why the target is invalid.
 * @param {()=>void} render Render the current selection.
 * @returns {{pick:(index:number|null)=>void,tap:(index:number)=>void,drop:(from:number,to:number|null)=>void}}
 */
export function boardInput(playMove, warn, render) {
  /**
   * @param {number|null} index Piece square or null to clear the selection.
   */
  function pick(index) {
    if (session.current?.phase !== Phase.MOVE || session.practice?.done) return;
    session.select(index);
    render();
  }

  /**
   * @param {number} index Square activated by touch or keyboard.
   */
  function tap(index) {
    if (session.current?.phase !== Phase.MOVE || session.practice?.done) return;
    if (
      session.selected !== null &&
      session.game.legal.some((move) => move.from === session.selected && move.to === index)
    ) {
      playMove(session.selected, index, false);
    } else {
      const movable = session.game.legal.some((move) => move.from === index);
      pick(movable && session.selected !== index ? index : null);
    }
  }

  /**
   * @param {number} from Square where the drag began.
   * @param {number|null} to Target square or null if released off the board.
   */
  function drop(from, to) {
    if (session.current?.phase !== Phase.MOVE || session.practice?.done) return;
    if (to === null || !session.game.legal.some((move) => move.from === from && move.to === to)) {
      return warn('Dorthin kannst du nicht ziehen. Wähle ein markiertes Feld.');
    }
    playMove(from, to, true);
  }

  return { pick, tap, drop };
}

/** @param {KeyboardEvent} event Leave browser shortcuts alone. */
function isGameKey(event) {
  return (
    !sheet.open &&
    !document.querySelector('#promotion-dialog[open]') &&
    session.screenName === Screen.PLAY &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey
  );
}
