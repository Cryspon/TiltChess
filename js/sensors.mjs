import { Tilt, DEFAULT_TILT_DEG } from './constants.mjs';

/** @typedef {[number,number,number]} Vector3
 * @typedef {{right:Vector3,top:Vector3,normal:Vector3}} ScreenFrame
 * @typedef {typeof Tilt[keyof typeof Tilt]} Direction
 * @typedef {{ready:true,x:number,y:number,armed:boolean,direction?:Direction}} TiltReading
 * @typedef {{ready:false}|TiltReading} TiltSample
 */
const calibrationTimeMs = 500;
const holdTimeMs = 145;
const minimumHoldMs = 85;
const holdReductionMsPerDegree = 5;
const neutralZoneDeg = 10;
const timeConstantMs = 55;
const neutralHoldMs = 65;
const maxGestureGapMs = 220;
const resetGapMs = 650;
const alphaGraceMs = 250;
const calibrationToleranceDeg = 4;
const minCalibrationSamples = 3;
const radiansPerDegree = Math.PI / 180;
const projectionEpsilon = 1e-8;
// Adjacent sectors leave a 20° buffer around each diagonal.
const sectorHalfAngleDeg = 35;
const sectorSlope = Math.tan(sectorHalfAngleDeg * radiansPerDegree);

/** Exclude ambiguous diagonals before starting a gesture.
 * @param {number} x Horizontal tilt in degrees.
 * @param {number} y Vertical tilt in degrees.
 * @returns {boolean} Whether the tilt lies within 35° of a cardinal direction.
 */
export function inTiltSector(x, y) {
  const ax = Math.abs(x),
    ay = Math.abs(y);
  return Math.min(ax, ay) <= Math.max(ax, ay) * sectorSlope;
}

/** Resolve the dominant screen axis. Callers handle neutral and diagonal input.
 * @param {number} x Horizontal tilt in degrees.
 * @param {number} y Vertical tilt in degrees.
 * @returns {Direction} Nearest cardinal direction.
 */
export function tiltDirection(x, y) {
  if (Math.abs(x) > Math.abs(y)) return x > 0 ? Tilt.RIGHT : Tilt.LEFT;
  return y > 0 ? Tilt.DOWN : Tilt.UP;
}

/** Stronger tilts need less dwell time. The lower bound rejects brief jolts.
 * @param {number} excessDeg Tilt beyond the selected threshold.
 */
function requiredHoldMs(excessDeg) {
  return Math.max(minimumHoldMs, holdTimeMs - holdReductionMsPerDegree * excessDeg);
}

/** Signed angular difference, wrapped across the ±180° boundary.
 * @param {number} a Current angle in degrees.
 * @param {number} b Reference angle in degrees.
 */
const delta = (a, b) => ((a - b + 540) % 360) - 180;
/** Rotate tilt components from device axes into display axes.
 * @param {number} dx Horizontal component in degrees.
 * @param {number} dy Vertical component in degrees.
 * @param {number} angle Display rotation in degrees.
 */
function screenAxes(dx, dy, angle) {
  const rad = angle * radiansPerDegree;
  return {
    x: dx * Math.cos(rad) + dy * Math.sin(rad),
    y: dy * Math.cos(rad) - dx * Math.sin(rad),
  };
}
/**
 * DeviceOrientation uses intrinsic Z-X-Y rotations. The three columns
 * are the screen axes expressed in the sensor reference frame.
 * @param {number} alpha Rotation around Z in degrees.
 * @param {number} beta Rotation around X in degrees.
 * @param {number} gamma Rotation around Y in degrees.
 * @returns {ScreenFrame}
 */
function screenFrame(alpha, beta, gamma) {
  const a = alpha * radiansPerDegree;
  const b = beta * radiansPerDegree;
  const g = gamma * radiansPerDegree;
  const ca = Math.cos(a),
    sa = Math.sin(a);
  const cb = Math.cos(b),
    sb = Math.sin(b);
  const cg = Math.cos(g),
    sg = Math.sin(g);
  return {
    right: [ca * cg - sa * sb * sg, sa * cg + ca * sb * sg, -cb * sg],
    top: [-sa * cb, ca * cb, sb],
    normal: [ca * sg + sa * sb * cg, sa * sg - ca * sb * cg, cb * cg],
  };
}
/** Dot product; for unit vectors it gives the cosine of the angle between them.
 * @param {Vector3} a
 * @param {Vector3} b
 */
function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
/**
 * Project the current screen normal onto the calibrated screen plane.
 * Screen Y points down, opposite the top axis. atan2 recovers the angle
 * from the in-plane length and normal component, even past vertical.
 * A vanishing projection has no reliable direction.
 * @param {ScreenFrame} base Calibrated orientation.
 * @param {ScreenFrame} frame Current orientation.
 * @param {number} angle Display rotation in degrees.
 * @returns {{x:number,y:number}} Screen-relative tilt in degrees.
 */
function relativeTilt(base, frame, angle) {
  const x = dot(frame.normal, base.right);
  const y = -dot(frame.normal, base.top);
  const length = Math.hypot(x, y);
  const scale =
    length < projectionEpsilon
      ? 0
      : (Math.atan2(length, dot(frame.normal, base.normal)) * 180) / Math.PI / length;
  return screenAxes(x * scale, y * scale, angle);
}
/** Recognize held directions relative to a stable, calibrated phone position. */
export class TiltFilter {
  /** @type {{beta:number,gamma:number,frame:ScreenFrame|null,now:number}[]} */
  samples = [];
  /** @type {{frame:ScreenFrame}|{beta:number,gamma:number,frame:null}|null} */
  reference = null;
  /** @type {number|null} */
  neutralSince = null;
  /** @type {number|null} */
  lastTime = null;
  /** @type {Direction|null} */
  candidate = null;
  x = 0;
  y = 0;
  armed = false;
  /** @type {number|null} */
  #missingAlphaSince = null;
  #twoAxis = false;
  /** @type {Direction|null} */
  lockedDirection = null;
  since = 0;
  /**
   * @param {number} [threshold] Trigger threshold in degrees.
   */
  constructor(threshold = DEFAULT_TILT_DEG) {
    this.threshold = threshold;
  }
  /**
   * Discard the reference and gesture state so the next stable pose can calibrate.
   * @returns {void}
   */
  reset() {
    this.#missingAlphaSince = null;
    this.#twoAxis = false;
    this.reference = null;
    this.samples = [];
    this.x = this.y = 0;
    this.lastTime = null;
    this.disarm();
  }
  /** @returns {void} Block repeats while allowing a direct switch to a different direction. */
  disarm() {
    this.lockedDirection = Math.hypot(this.x, this.y) < neutralZoneDeg ? null : tiltDirection(this.x, this.y);
    this.armed = this.reference !== null && !this.lockedDirection;
    this.neutralSince = null;
    this.candidate = null;
  }
  /**
   * @param {number} beta Rotation about the transverse axis in degrees.
   * @param {number} gamma Rotation about the longitudinal axis in degrees.
   * @param {number} angle Screen rotation in degrees.
   * @param {number} now Monotonic timestamp in milliseconds.
   * @param {number|null} [alpha] Rotation about Z in degrees, if available.
   * @returns {TiltSample|null} Calibration state or filtered tilt. Invalid readings return null.
   */
  sample(beta, gamma, angle, now, alpha = null) {
    if (![beta, gamma, angle, now].every(Number.isFinite)) return null;
    const gap = this.#sampleInterval(now, angle);
    if (this.#waitingForAlpha(alpha, now)) return null;
    this.angle = angle;
    this.lastTime = now;
    const frame =
      !this.#twoAxis && alpha !== null && Number.isFinite(alpha) ? screenFrame(alpha, beta, gamma) : null;
    if (!this.reference) this.#calibrate(beta, gamma, now, frame);
    if (!this.reference) return { ready: false };
    const raw = this.#relativeAngles(beta, gamma, angle, frame);
    if (!raw) return null;
    // Make the low-pass filter follow elapsed time rather than the sample rate.
    const gain = 1 - Math.exp(-Math.max(0, gap) / timeConstantMs);
    this.x += gain * (raw.x - this.x);
    this.y += gain * (raw.y - this.y);
    return this.#gesture(raw, gap, now);
  }
  /** A long reading gap, reversed timestamp or screen rotation invalidates calibration.
   * @param {number} now Time in milliseconds.
   * @param {number} angle Display rotation in degrees.
   */
  #sampleInterval(now, angle) {
    const gap = this.lastTime === null ? 0 : now - this.lastTime;
    if (gap > resetGapMs || gap < 0 || angle !== this.angle) {
      this.reset();
      return 0;
    }

    return gap;
  }

  /**
   * Ignore a brief loss of alpha and cancel any pending gesture. If alpha
   * remains unavailable, recalibrate using beta and gamma until the next reset.
   * @param {number|null} alpha
   * @param {number} now
   */
  #waitingForAlpha(alpha, now) {
    const spatial = this.reference?.frame ?? this.samples[0]?.frame;
    if (!spatial || Number.isFinite(alpha)) {
      this.#missingAlphaSince = null;
      return false;
    }
    this.#missingAlphaSince ??= now;
    this.candidate = null;
    this.neutralSince = null;
    if (now - this.#missingAlphaSince < alphaGraceMs) return true;
    this.reset();
    this.#twoAxis = true;
    return false;
  }

  /** @param {number} beta
   * @param {number} gamma
   * @param {number} angle
   * @param {ScreenFrame|null} frame
   */
  #relativeAngles(beta, gamma, angle, frame) {
    const base = this.reference;
    if (!base) return null;
    if (base.frame) return frame ? relativeTilt(base.frame, frame, angle) : null;
    return screenAxes(delta(gamma, base.gamma), delta(beta, base.beta), angle);
  }

  /** @param {number} beta
   * @param {number} gamma
   * @param {ScreenFrame|null} frame
   */
  #stable(beta, gamma, frame) {
    const first = this.samples[0];
    if (!first) return false;
    if (!frame && !first.frame)
      return Math.hypot(delta(beta, first.beta), delta(gamma, first.gamma)) <= calibrationToleranceDeg;
    if (!frame || !first.frame) return false;
    const limit = Math.cos(calibrationToleranceDeg * radiansPerDegree);
    return dot(first.frame.normal, frame.normal) >= limit && dot(first.frame.top, frame.top) >= limit;
  }

  /**
   * Restart the stability window if the phone moves. In spatial mode keep
   * an actual orthonormal frame rather than averaging Euler angles near 90°.
   * @param {number} beta Transverse rotation in degrees.
   * @param {number} gamma Longitudinal rotation in degrees.
   * @param {number} now Sample time in milliseconds.
   * @param {ScreenFrame|null} frame Current device basis, absent in two-axis mode.
   */
  #calibrate(beta, gamma, now, frame) {
    if (!this.#stable(beta, gamma, frame)) this.samples = [];
    this.samples.push({ beta, gamma, now, frame });
    const first = this.samples[0];
    if (now - first.now < calibrationTimeMs || this.samples.length < minCalibrationSamples) {
      return;
    }
    /** @param {"beta"|"gamma"} key */
    const average = (key) =>
      first[key] +
      this.samples.reduce((sum, point) => sum + delta(point[key], first[key]), 0) / this.samples.length;
    this.#twoAxis = !frame;
    this.reference = frame ? { frame } : { frame: null, beta: average('beta'), gamma: average('gamma') };
    this.armed = true;
    this.samples = [];
  }
  /**
   * @param {{x:number,y:number}} raw Unfiltered tilt relative to calibration.
   * @param {number} gap Elapsed milliseconds since the last valid reading.
   * @param {number} now Monotonic time in milliseconds.
   */
  #gesture(raw, gap, now) {
    const strength = Math.hypot(this.x, this.y);
    this.#updateNeutral(strength, raw, now);
    /** @type {TiltReading} */
    const result = { ready: true, x: this.x, y: this.y, armed: this.armed };
    const direction = tiltDirection(this.x, this.y);
    if (direction === this.lockedDirection || strength < this.threshold || !inTiltSector(this.x, this.y)) {
      this.candidate = null;
      return result;
    }

    // A direction change or long sample gap restarts the required hold time.
    if (this.candidate !== direction || gap > maxGestureGapMs) {
      this.candidate = direction;
      this.since = now;
    } else if (now - this.since >= requiredHoldMs(strength - this.threshold)) {
      result.direction = direction;
      result.armed = false;
      this.disarm();
    }
    return result;
  }
  /** Require both raw and filtered tilt to stay near neutral before allowing repeats.
   * @param {number} strength Filtered tilt magnitude in degrees.
   * @param {{x:number,y:number}} raw Raw tilt.
   * @param {number} now Timestamp in milliseconds. */
  #updateNeutral(strength, raw, now) {
    if (strength < neutralZoneDeg && Math.hypot(raw.x, raw.y) < neutralZoneDeg) {
      this.neutralSince ??= now;
      if (now - this.neutralSince >= neutralHoldMs) {
        this.armed = true;
        this.lockedDirection = null;
      }
    } else {
      this.neutralSince = null;
    }
  }
}
