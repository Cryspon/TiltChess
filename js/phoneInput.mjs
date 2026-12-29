import { TiltFilter } from './sensors.mjs';

const sensorTimeoutMs = 4000;

/**
 * Manage orientation permissions and listener lifetime. Only calibrated
 * readings reach the caller; confirming a turn remains the game's responsibility.
 */
export class PhoneInput {
  /**
   * @param {(text: string) => void} onStatus Report permission, calibration and sensor errors.
   * @param {(reading: import('./sensors.mjs').TiltReading) => void} onSample Receive calibrated readings only.
   */
  constructor(onStatus, onSample) {
    this.ready = false;
    /** @type {number|undefined} */
    this.timeout = undefined;
    this.onStatus = onStatus;
    this.onSample = onSample;
    this.filter = new TiltFilter();
    this.active = false;
    this.pending = false;
    this.session = 0;
    this.onRotate = () => this.calibrate();
    this.onVisibility = () => {
      if (document.hidden) {
        clearTimeout(this.timeout);
        this.filter.reset();
      } else {
        this.calibrate();
      }
    };
    /** @type {(event:DeviceOrientationEvent)=>void} */
    this.onEvent = (event) => {
      if (!this.active || document.hidden) return;
      if (event.beta === null || event.gamma === null) return;
      const angle = screenAngle();
      const value = this.filter.sample(event.beta, event.gamma, angle, performance.now(), event.alpha);
      if (!value) return;
      this.watch();
      if (this.ready !== value.ready) {
        this.ready = value.ready;
        this.onStatus(this.ready ? 'Neigung aktiv' : 'Handy kurz ruhig halten');
      }
      if (value.ready) this.onSample(value);
    };
  }

  /**
   * Restart the timeout for missing readings.
   * @returns {void}
   */
  watch() {
    clearTimeout(this.timeout);
    this.timeout = setTimeout(
      () => this.stop('Der Sensor liefert keine Messwerte. Im Spiel kannst du die Pfeile nutzen.'),
      sensorTimeoutMs
    );
  }

  /**
   * Use the next stable orientation as the reference.
   * @returns {void}
   */
  calibrate() {
    if (!this.active) return;
    this.filter.reset();
    this.ready = false;
    this.onStatus('Handy kurz ruhig halten');
    this.watch();
  }

  /**
   * Call from a user gesture so iOS can show the permission prompt.
   * @returns {Promise<void>} The status callback reports the outcome.
   */
  async start() {
    if (this.pending || this.active) return;
    // Safari requires a permission request triggered by a user gesture.
    const api = /** @type {typeof DeviceOrientationEvent & {requestPermission?:()=>Promise<string>}} */ (
      window.DeviceOrientationEvent
    );
    if (!window.isSecureContext || !api) {
      this.stop(
        'Die Neigungssteuerung ist hier nicht verfügbar. Öffne die HTTPS-Adresse auf deinem Handy oder nutze die Pfeile.'
      );
      return;
    }
    const session = ++this.session;
    this.pending = true;
    this.onStatus('Sensorzugriff erlauben');
    try {
      const allowed = !api.requestPermission || (await api.requestPermission()) === 'granted';
      if (session !== this.session) return;
      if (!allowed) {
        this.stop('Zugriff abgelehnt. Die Pfeile funktionieren weiterhin.');
        return;
      }
      this.#listen();
    } catch {
      if (session === this.session)
        this.stop('Der Browser konnte den Sensor nicht einschalten. Im Spiel kannst du die Pfeile nutzen.');
    }
  }
  #listen() {
    this.active = true;
    this.pending = false;
    window.addEventListener('deviceorientation', this.onEvent);
    window.screen.orientation?.addEventListener?.('change', this.onRotate);
    window.addEventListener('orientationchange', this.onRotate);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.calibrate();
  }
  /**
   * @param {string} [reason] Status message, or an empty string after a normal stop.
   * @returns {void}
   */
  stop(reason = '') {
    this.session++;
    this.pending = this.active = this.ready = false;
    clearTimeout(this.timeout);
    this.filter.reset();
    window.removeEventListener('deviceorientation', this.onEvent);
    window.removeEventListener('orientationchange', this.onRotate);
    window.screen.orientation?.removeEventListener?.('change', this.onRotate);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.onStatus(reason);
  }

  /** @returns {void} Suppress the held direction until a change or return to neutral. */
  disarm() {
    this.filter.disarm();
  }
  /** @returns {number} Current threshold in degrees. */
  get threshold() {
    return this.filter.threshold;
  }
  /** @param {number} degrees Trigger threshold in degrees.
   * @returns {void}
   */
  setThreshold(degrees) {
    if (this.threshold === degrees) return;
    this.filter.threshold = degrees;
    this.disarm();
  }
}

function screenAngle() {
  return window.screen.orientation?.angle ?? window.orientation ?? 0;
}
