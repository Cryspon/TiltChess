import { Phase, Screen } from './constants.mjs';
import { session } from './session.mjs';
import { el, show, button as getButton } from './dom.mjs';
const levelRadiusPx = 6;
const degreesPerPixel = 4;

/** @param {import('./phoneInput.mjs').PhoneInput} phone Sensor state, including pending permission.
 * @returns {void}
 */
export function refreshSensorControls(phone) {
  const { practice, sensorStatus } = session;
  const active = phone.active || phone.pending;
  const phase = activePhase();
  const moving = phase === Phase.MOVE;
  const tilting = phase === Phase.TILT;
  const available = practice?.allowsTilt !== false;
  show('move-area', moving && !active && practice === null);
  show('sensor-line', canShowNote(phase, active));
  show('sensor', (active || tilting) && !practice?.done && available);
  setSensorStatus(phone, active, sensorStatus);
}
/** @param {import('./phoneInput.mjs').PhoneInput} phone Sensor connection.
 * @param {boolean} active Active or awaiting permission.
 * @param {string} sensorStatus Device status message. */
function setSensorStatus(phone, active, sensorStatus) {
  const caption = el('sensor').querySelector('span');
  if (caption) caption.textContent = active ? sensorStatus : 'Neigung';
  el('sensor').title = active ? 'Neigung einstellen' : 'Handy-Neigung aktivieren';
  el('sensor').setAttribute(
    'aria-label',
    active ? sensorStatus + '. Neigung einstellen' : 'Handy-Neigung aktivieren'
  );
  getButton('sensor').disabled = phone.pending;
  el('sensor-note').textContent = active ? '' : sensorStatus;
  el('toggle-sensor-label').textContent = active ? 'Neigung ausschalten' : 'Handy-Neigung aktivieren';
  getButton('toggle-sensor').disabled = phone.pending;
  getButton('enable').disabled = phone.pending;
  show('recalibrate', phone.active);
  const level = document.querySelector('.level');
  if (!level) return;
  level.classList.toggle('live', phone.active && phone.ready);
  if (!phone.ready) showLevel(0, 0);
}

/** @param {number} x Horizontal screen-relative tilt in degrees.
 * @param {number} y Vertical screen-relative tilt in degrees.
 * @returns {void}
 */
export function showLevel(x, y) {
  /**
   * @param {number} value
   */
  const limit = (value) => Math.max(-levelRadiusPx, Math.min(levelRadiusPx, value / degreesPerPixel));
  /** @type {HTMLElement} */ (document.querySelector('.level i')).style.transform =
    'translate(' + limit(x) + 'px,' + limit(y) + 'px)';
}

function activePhase() {
  if (session.screenName !== Screen.PLAY || session.practice?.done) return null;
  return session.current?.phase ?? null;
}
/** @param {ReturnType<typeof activePhase>} phase
 * @param {boolean} active */
function canShowNote(phase, active) {
  return (
    (phase === Phase.MOVE || phase === Phase.TILT) &&
    session.practice?.allowsTilt !== false &&
    !active &&
    Boolean(session.sensorStatus)
  );
}
