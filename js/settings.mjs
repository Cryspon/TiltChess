import { isPreference } from './storage.mjs';
import { tiltDirection, inTiltSector } from './sensors.mjs';
import { Preference, Role, Tilt } from './constants.mjs';
import { el, button as getButton } from './dom.mjs';
import { PhoneInput } from './phoneInput.mjs';
import { directionNames } from './rules.mjs';
import { pieceImage, usePieces, miniature, icon } from './board.mjs';

/** @typedef {import('./storage.mjs').Preferences} Preferences */
/** @typedef {ReturnType<typeof import('./feedback.mjs').feedback>} Effects */
/** @typedef {ReturnType<typeof import('./storage.mjs').preferences>} Store */
/** @typedef {(key:string,value:boolean|string|number)=>void} Save */
/** @typedef {HTMLButtonElement[]} Buttons */

const snapReleaseRatio = 0.85;
const testRadiusRatio = 0.38;
const root = document.documentElement;

/** @param {number} x
 * @param {number} y
 * @param {boolean} armed
 * @param {string|undefined} hit
 * @param {number} threshold
 */
function testPoint(x, y, armed, hit, threshold) {
  const current = tiltDirection(x, y);
  // Keep the ball on the target through small hand movements after recognition.
  if (!armed && hit === current && Math.hypot(x, y) >= threshold * snapReleaseRatio && inTiltSector(x, y)) {
    const horizontal = current === Tilt.RIGHT || current === Tilt.LEFT;
    x = horizontal ? Math.sign(x) * threshold : 0;
    y = horizontal ? 0 : Math.sign(y) * threshold;
  }
  return { x, y };
}

/**
 * Use a separate sensor connection so the test cannot change the game preview.
 * Stopping it also invalidates any pending permission request.
 * @param {Effects} effects
 */
function tiltTest(effects) {
  const ball = el('ball');
  const state = el('test-state');
  const button = getButton('test-start');
  const parent = ball.parentElement;
  if (!parent) throw new Error('Das Testfeld fehlt.');
  const dial = parent;
  const input = new PhoneInput(status, sample);
  const readyText = 'Neige das Handy in eine Richtung.';

  function status(text = '') {
    button.textContent = input.active ? 'Test beenden' : 'Neigung testen';
    button.disabled = input.pending;
    el('test-reset').hidden = !input.active;
    state.textContent = input.ready ? readyText : text || 'Halte dein Handy beim Start kurz ruhig.';
    delete dial.dataset.hit;
    ball.style.transform = '';
  }

  /** @param {import('./sensors.mjs').TiltReading} reading Orientation in the test area. */
  function sample({ x, y, direction, armed }) {
    const radius = dial.clientWidth * testRadiusRatio;
    const hit = direction ?? dial.dataset.hit;
    const point = testPoint(x, y, armed, hit, input.threshold);
    const scale = radius / Math.max(input.threshold, Math.hypot(point.x, point.y));
    ball.style.transform = `translate(${scale * point.x}px,${scale * point.y}px)`;
    if (direction) {
      dial.dataset.hit = direction;
      state.textContent = 'Neigung nach ' + directionNames[direction] + ' erkannt.';
      effects.play('slide');
    } else if (armed && dial.dataset.hit) {
      delete dial.dataset.hit;
      state.textContent = readyText;
    }
  }

  button.onclick = () => (input.active ? input.stop() : input.start());
  el('test-reset').onclick = () => input.calibrate();
  status();
  return input;
}

/**
 * @param {Store} store
 * @param {()=>number} solvedCount
 * @param {()=>boolean} resetProgress
 * @param {()=>void} display
 */
function bindReset(store, solvedCount, resetProgress, display) {
  // Discard pending confirmation when leaving the panel.
  function resetList(message = '') {
    el('reset-list').hidden = false;
    el('reset-question').hidden = true;
    el('apply-reset').onclick = null;
    el('reset-status').textContent = message;
    const count = solvedCount();
    getButton('forget').disabled = count === 0;
    el('completed-count').textContent =
      count === 0
        ? 'Noch keine Rätsel gelöst.'
        : count === 1
          ? 'Ein Rätsel gelöst.'
          : count + ' Rätsel gelöst.';
  }

  /**
   * @param {HTMLElement} button
   * @param {boolean} defaults
   */
  function askReset(button, defaults) {
    el('reset-status').textContent = '';
    el('default-values').hidden = !defaults;
    el('reset-title').textContent = button.textContent + '?';
    el('reset-detail').textContent = defaults
      ? 'Dein Rätselfortschritt bleibt erhalten.'
      : 'Alle Rätsel und Varianten gelten wieder als ungelöst. Deine Einstellungen bleiben erhalten.';
    el('reset-list').hidden = true;
    el('reset-question').hidden = false;
    // Start at the heading so short screens show the values before the actions.
    el('reset-title').focus({ preventScroll: true });
    el('sheet').scrollTop = 0;
    el('keep').onclick = () => {
      resetList();
      button.focus();
    };
    el('apply-reset').onclick = () => {
      const success = defaults ? store.reset() : resetProgress();
      if (defaults) {
        display();
        el('storage-note').hidden = true;
      }
      const result = defaults ? 'Einstellungen zurückgesetzt.' : 'Fortschritt zurückgesetzt.';
      resetList(
        success ? result : 'Dein Browser konnte die Änderung nicht speichern. Sie gilt nur für diese Sitzung.'
      );
      el('defaults').focus();
    };
  }
  el('defaults').onclick = () => askReset(el('defaults'), true);
  el('forget').onclick = () => askReset(el('forget'), false);

  return resetList;
}
/**
 * @param {Buttons} options
 * @param {Buttons} switches
 * @param {Preferences} prefs
 * @param {Save} save
 */
function bindOptions(options, switches, prefs, save) {
  for (const button of options) {
    const key = button.parentElement?.dataset.pref;
    const value = button.dataset.value;
    if (!key || value === undefined) continue;
    if (key === Preference.PIECES) {
      // Each option keeps its own preview regardless of the active design.
      button.prepend(pieceImage(Role.KNIGHT, value));
      button.append(icon('check'));
    }
    button.onclick = () => save(key, key === Preference.THRESHOLD ? Number(value) : value);
  }
  for (const button of switches) {
    const key = button.dataset.flag;
    if (!key || !isPreference(key)) continue;
    button.onclick = () => save(key, !prefs[key]);
  }
}
/**
 * @param {Buttons} panels
 * @param {PhoneInput} probe
 * @param {()=>void} resetList
 */
function bindPanels(panels, probe, resetList) {
  /**
   * @param {string} id
   */
  function selectPanel(id) {
    resetList();
    if (id !== 'motion') probe.stop();
    for (const button of panels) {
      const current = button.dataset.panel === id;
      button.setAttribute('aria-pressed', String(current));
      if (button.dataset.panel) el(button.dataset.panel).hidden = !current;
    }
    el('sheet').scrollTop = 0;
  }

  for (const button of panels) button.onclick = () => selectPanel(button.dataset.panel ?? 'appearance');
  return selectPanel;
}

/**
 * @param {Preferences} prefs
 * @param {MediaQueryList} system
 */
function applyTheme(prefs, system) {
  const light = prefs.mode === 'system' ? system.matches : prefs.mode === 'light';
  root.dataset.theme = light ? 'light' : 'dark';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', light ? '#f6f3eb' : '#102522');
}

/**
 * @param {{options:Buttons,switches:Buttons,prefs:Preferences,effects:Effects,motion:MediaQueryList}} panel
 */
function displayOptions({ options, switches, prefs, effects, motion }) {
  for (const option of options) {
    const key = option.parentElement?.dataset.pref;
    if (!key || !isPreference(key)) continue;
    const current = prefs[key];
    option.setAttribute('aria-pressed', String(String(current) === option.dataset.value));
  }
  for (const button of switches) {
    const flag = button.dataset.flag;
    if (!flag || !isPreference(flag)) continue;
    updateSwitch(button, flag, prefs, effects, motion);
  }
  el('system-motion').hidden = !motion.matches;
}

/**
 * @param {Preferences} prefs
 * @param {PhoneInput} phone
 * @param {PhoneInput} probe
 */
function applyBoard(prefs, phone, probe) {
  root.dataset.motion = prefs.reduce ? 'reduced' : 'full';
  root.dataset.board = prefs.board;
  if (root.dataset.pieces !== prefs.pieces) {
    root.dataset.pieces = prefs.pieces;
    usePieces(prefs.pieces);
    el('sample').replaceChildren(miniature('rkqbnpRKQBNP'));
  }
  for (const input of [phone, probe]) input.setThreshold(prefs.threshold);
}
/**
 * The game and sensor test share sensitivity changes immediately.
 * @param {ReturnType<typeof import('./storage.mjs').preferences>} store Session preferences.
 * @param {PhoneInput} phone In-game tilt controls.
 * @param {ReturnType<typeof import('./feedback.mjs').feedback>} effects Feedback to preview.
 * @param {()=>number} solvedCount Number of solved puzzles.
 * @param {()=>boolean} resetProgress Clear puzzle and variation progress.
 * @returns {{open:()=>void,close:()=>void,refreshProgress:()=>void}} Open the first tab and stop the sensor test on close.
 */
export function settings(store, phone, effects, solvedCount, resetProgress) {
  const prefs = store.values;
  const system = window.matchMedia('(prefers-color-scheme: light)');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const probe = tiltTest(effects);
  const panels = [
    .../** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll('[data-panel]')),
  ];
  const options = [
    .../** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll('[data-value]')),
  ];
  const switches = [
    .../** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll('[data-flag]')),
  ];

  const theme = () => applyTheme(prefs, system);
  function display() {
    theme();
    applyBoard(prefs, phone, probe);
    displayOptions({ options, switches, prefs, effects, motion });
  }
  /**
   * @param {string} key
   * @param {string|number|boolean} value
   */
  function save(key, value) {
    el('storage-note').hidden = store.set(key, value);
    display();
    if (key === Preference.SOUND && value) {
      effects.unlock();
      effects.play('move');
    }
  }

  const resetList = bindReset(store, solvedCount, resetProgress, display);
  const selectPanel = bindPanels(panels, probe, resetList);
  bindOptions(options, switches, prefs, save);
  system.addEventListener('change', theme);
  motion.addEventListener('change', display);
  display();
  return {
    open: () => selectPanel('appearance'),
    refreshProgress: () => resetList(),
    close: () => {
      probe.stop();
      resetList();
    },
  };
}

/** @param {HTMLButtonElement} button
 * @param {keyof Preferences} flag
 * @param {Preferences} prefs
 * @param {Effects} effects
 * @param {MediaQueryList} motion */
function updateSwitch(button, flag, prefs, effects, motion) {
  const forced = flag === Preference.REDUCE && motion.matches;
  const missing = flag === Preference.SOUND && !effects.hasAudio;
  button.disabled = forced || missing;
  button.setAttribute('aria-checked', String(forced || (!missing && prefs[flag])));
  const small = button.querySelector('small');
  if (missing && small) small.textContent = 'Auf diesem Gerät nicht verfügbar';
}
