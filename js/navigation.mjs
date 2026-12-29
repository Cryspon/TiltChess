import { Phase, Screen, Panel } from './constants.mjs';
import { el, show, number, button as getButton } from './dom.mjs';
import { session, saved, solvedCount } from './session.mjs';
import { puzzles } from './puzzles.mjs';
import { icon, miniature } from './board.mjs';
import { showRecord } from './historyView.mjs';
import { refreshSensorControls } from './sensorView.mjs';

/** @typedef {(typeof Screen)[keyof typeof Screen]} ScreenName */
/** @typedef {(typeof Panel)[keyof typeof Panel]} PanelName */
let listOffset = 0;
export const sheet = /** @type {HTMLDialogElement} */ (el('sheet'));

/** @param {(index:number)=>void} start Open the selected puzzle.
 * @returns {void}
 */
export function drawCollection(start) {
  const solved = solvedCount();
  el('score').textContent = solved + ' von ' + puzzles.length + ' gelöst';
  el('choices').replaceChildren();
  el('progress').replaceChildren();
  puzzles.forEach(({ name, position }, index) => {
    const done = saved.has(position);
    const segment = document.createElement('span');
    if (done) segment.className = 'done';
    el('progress').append(segment);
    const button = document.createElement('button');
    button.className = 'choice';
    button.setAttribute('aria-label', name + (done ? ', gelöst' : ', offen'));
    const title = document.createElement('span');
    title.className = 'number';
    title.textContent = number(index);
    if (done) title.append(icon('check'));
    button.append(title, miniature(position));
    button.addEventListener('click', () => start(index));
    el('choices').append(button);
  });
}

/** Cancel delayed replies before leaving a puzzle.
 * @param {ScreenName} name
 * @param {NavigationActions} actions
 * @param {()=>void} closeSheet
 */
function switchScreen(name, { phone, start, cancelPending }, closeSheet) {
  if (sheet.open) closeSheet();
  cancelPending();
  const backToList = name === Screen.LIST && session.screenName === Screen.PLAY && session.practice === null;
  if (session.screenName === Screen.LIST) listOffset = window.scrollY;
  session.navigate(name);
  for (const id of [Screen.HOME, Screen.LIST, Screen.PLAY]) show(id, name === id);
  if (name !== Screen.PLAY) {
    phone.stop();
  }
  if (name === Screen.LIST) drawCollection(start);
  document.title = name === Screen.LIST ? 'TiltChess – Rätsel' : 'TiltChess';
  focusView(name, backToList);
}
/** @param {ScreenName} name
 * @param {boolean} backToList Restore focus to the selected card on return. */
function focusView(name, backToList) {
  const view = el(name);
  view.tabIndex = -1;
  view.focus({ preventScroll: true });
  window.scrollTo(0, backToList ? listOffset : 0);
  // Advancing to the next puzzle can move the selected card below the viewport.
  if (backToList) {
    const card = el('choices').children[session.puzzleIndex];
    if (card instanceof HTMLElement) card.focus({ preventScroll: true });
    card.scrollIntoView({ block: 'nearest' });
  }
}

/**
 * @param {PanelName} type
 * @param {NavigationActions} actions
 */
function showPanel(type, { board, phone, controls }) {
  board.cancel();
  phone.disarm();
  const titles = {
    [Panel.RULES]: 'Spielanleitung',
    [Panel.SETTINGS]: 'Einstellungen',
    [Panel.OPTIONS]: 'Optionen',
    [Panel.HISTORY]: 'Zugverlauf',
  };
  el('sheet-title').textContent = titles[type];
  for (const id of Object.keys(titles)) show(id, id === type);
  if (type === Panel.SETTINGS) controls.open();
  if (type === Panel.HISTORY) showRecord(session.game.history);
  updateMenu(phone);
  refreshSensorControls(phone);
  if (!sheet.open) sheet.showModal();
  else el('close').focus({ preventScroll: true });
  sheet.scrollTop = 0;
}
/** @param {import('./phoneInput.mjs').PhoneInput} phone */
function updateMenu(phone) {
  show('game-record', session.practice === null && Boolean(session.current?.history.length));
  getButton('game-record').disabled = session.current?.phase === Phase.REPLY;
  show('toggle-sensor', session.practice?.allowsTilt !== false || phone.active);
  show('tutorial', session.screenName === Screen.HOME);
  show('rules-list', session.screenName === Screen.HOME);
  el('reset-label').textContent = session.practice === null ? 'Rätsel neu starten' : 'Übung neu starten';
}

/**
 * @param {()=>void} closeSheet
 */
function bindDismiss(closeSheet) {
  sheet.onclick = (event) => {
    if (event.target !== sheet) return;
    const rect = sheet.getBoundingClientRect();
    if (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    )
      closeSheet();
  };
  sheet.oncancel = (event) => {
    event.preventDefault();
    closeSheet();
  };
}
/**
 * @param {NavigationActions} actions Connect the views to the active game.
 * @returns {{navigate:(name:ScreenName)=>void,openSheet:(type:PanelName)=>void,closeSheet:()=>void}}
 */
export function navigation(actions) {
  const { controls, phone } = actions;
  // Stop the separate settings sensor test before closing the dialog.
  // Waiting for the native close event could leave a listener active on reopening.
  function closeSheet() {
    controls.close();
    phone.disarm();
    sheet.close();
  }
  bindDismiss(closeSheet);
  return {
    navigate: (name) => switchScreen(name, actions, closeSheet),
    openSheet: (type) => showPanel(type, actions),
    closeSheet,
  };
}
/**
 * @typedef {object} NavigationActions
 * @property {import('./board.mjs').BoardView} board
 * @property {import('./phoneInput.mjs').PhoneInput} phone
 * @property {ReturnType<typeof import('./settings.mjs').settings>} controls
 * @property {(index:number)=>void} start
 * @property {()=>void} cancelPending
 */
