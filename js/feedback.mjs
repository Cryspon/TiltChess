// The browser synthesizes short sound effects. Each tone specifies
// start and end frequencies (Hz), duration (s), gain and onset delay (s).
const sounds = {
  move: [
    [730, 315, 0.064, 0.095, 0],
    [248, 156, 0.08, 0.08, 0.012],
  ],
  capture: [
    [410, 195, 0.08, 0.1, 0],
    [830, 320, 0.07, 0.08, 0.042],
  ],
  slide: [[245, 465, 0.15, 0.043, 0]],
  fall: [
    [442, 122, 0.21, 0.075, 0],
    [188, 81, 0.1, 0.055, 0.15],
  ],
  blocked: [
    [175, 140, 0.065, 0.065, 0],
    [152, 127, 0.06, 0.048, 0.075],
  ],
  check: [
    [740, 740, 0.22, 0.052, 0.06],
    [988, 988, 0.21, 0.04, 0.135],
  ],
  win: [
    [523, 523, 0.35, 0.065, 0],
    [659, 659, 0.35, 0.065, 0.09],
    [784, 784, 0.42, 0.06, 0.18],
    [1047, 1047, 0.56, 0.052, 0.3],
  ],
};

// A short fade-in prevents clicks.
// Exponential ramps require a positive final value.
const attackSeconds = 0.005;
const minimumGain = 0.0001;
/**
 * @param {AudioContext} context Unlocked browser audio context.
 * @param {keyof typeof sounds} event Game event whose sound should play.
 */
function playSound(context, event) {
  const now = context.currentTime;
  for (const [from, to, length, volume, delay] of sounds[event]) {
    const start = now + delay;
    const tone = context.createOscillator();
    const gain = context.createGain();
    tone.type = event === 'move' || event === 'capture' ? 'triangle' : 'sine';
    tone.frequency.setValueAtTime(from, start);
    tone.frequency.exponentialRampToValueAtTime(to, start + length);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + attackSeconds);
    gain.gain.exponentialRampToValueAtTime(minimumGain, start + length);
    tone.connect(gain).connect(context.destination);
    tone.start(start);
    tone.stop(start + length);
  }
}

/**
 * @param {import('./storage.mjs').Preferences} prefs Live settings shared with the preferences dialog.
 * @returns {{play:(event:keyof typeof sounds)=>void,unlock:()=>void,hasAudio:boolean}} Sound controls for game events.
 */
export function feedback(prefs) {
  /** @type {AudioContext|undefined} */
  let context;
  const Audio =
    window.AudioContext ||
    /** @type {Window & {webkitAudioContext?: typeof AudioContext}} */ (window).webkitAudioContext;

  // Safari may require a user gesture before playing audio.
  function unlock() {
    if (!prefs.sound || !Audio) return;
    try {
      context ??= new Audio();
      if (context.state === 'suspended') context.resume().catch(() => {});
    } catch {
      // Ignore audio failures so the game remains playable.
    }
  }

  /**
   * @param {keyof typeof sounds} event
   */
  function play(event) {
    if (!prefs.sound || !context) return;
    try {
      playSound(context, event);
    } catch {
      // Switching apps can suspend audio playback.
    }
  }
  return { play, unlock, hasAudio: Boolean(Audio) };
}
