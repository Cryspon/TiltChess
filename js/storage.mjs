import { PieceSet, Preference, DEFAULT_TILT_DEG, StorageKey } from './constants.mjs';
// Reset only keys owned by this feature. Other projects may share
// the same GitHub Pages origin.
/** @param {Storage|undefined} storage
 * @param {string} key */
function removeEntry(storage, key) {
  if (!storage) return false;
  try {
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

/** @param {Storage} storage Local browser storage.
 * @param {string} key Legacy list key.
 * @param {string} prefix Prefix for individual solutions. */
function clearProgress(storage, key, prefix) {
  // Collect keys first because deletion can change their order.
  const names = [];
  for (let i = 0; i < storage.length; i++) {
    const name = storage.key(i);
    if (name?.startsWith(prefix)) names.push(name);
  }
  for (const name of names) storage.removeItem(name);
  storage.removeItem(key);
}

/**
 * Identify puzzles by starting position so reordering the list
 * preserves the correct completion marks.
 * @param {Storage} [storage] Tests can substitute a lightweight storage object.
 * @param {string} [key] Separate keys for puzzles and individual defenses.
 * @returns {{reset:()=>boolean,has:(key:string)=>boolean,mark:(key:string)=>boolean}} Access to completed positions or variations.
 */
export function progress(storage, key = StorageKey.COMPLETED) {
  const prefix = key + '.item.';
  /** @type {Set<string>} */
  const memory = new Set();
  try {
    storage ??= window.localStorage;
  } catch {
    /* Keep changes in memory for this session. */
  }

  // Accept legacy progress lists alongside the per-solution storage keys.
  /** @param {string} position Starting position or variation identifier. */
  function has(position) {
    if (memory.has(position)) return true;
    try {
      if (storage?.getItem(prefix + position) === '1') return true;
      const previous = JSON.parse(storage?.getItem(key) || '[]');
      return Array.isArray(previous) && previous.includes(position);
    } catch {
      return false;
    }
  }
  return {
    has,
    mark(position) {
      // Write one key per solution so concurrent tabs cannot overwrite a shared list.
      try {
        if (storage) {
          storage.setItem(prefix + position, '1');
          memory.delete(position);
          return true;
        }
      } catch {
        /* Retain progress in this tab if a persistent write fails. */
      }
      memory.add(position);
      return false;
    },
    reset() {
      memory.clear();
      if (!storage) return false;
      try {
        clearProgress(storage, key, prefix);
        return true;
      } catch {
        // Apply the reset locally even if persistent storage rejects it.
        storage = undefined;
        return false;
      }
    },
  };
}

// Start with defaults so new options work even when the device
// still holds preferences from an earlier release.
/** @typedef {{mode:string, board:string, pieces:string, threshold:number, sound:boolean, reduce:boolean}} Preferences */
const choices = {
  [Preference.MODE]: ['dark', 'light', 'system'],
  [Preference.BOARD]: ['tournament', 'walnut', 'campus', 'nordic', 'midnight'],
  [Preference.PIECES]: Object.values(PieceSet),
  [Preference.THRESHOLD]: [DEFAULT_TILT_DEG, 15, 30],
  [Preference.SOUND]: [false, true],
  [Preference.REDUCE]: [false, true],
};

/**
 * @param {Storage} [storage] Defaults to local browser storage.
 * @returns {{values:Preferences,reset:()=>boolean,set:(key:string,value:string|number|boolean)=>boolean}} If storage is blocked, changes persist until reload.
 */
export function preferences(storage) {
  const key = StorageKey.SETTINGS;
  /** @type {Record<string,unknown>} */
  let saved = {};
  try {
    storage ??= window.localStorage;
    const stored = JSON.parse(storage.getItem(key) ?? '{}');
    if (stored && typeof stored === 'object') saved = stored;
  } catch {
    // Use session preferences if storage is blocked.
  }
  /** @type {Preferences} */
  const defaults = {
    mode: 'dark',
    board: 'tournament',
    pieces: PieceSet.CLASSIC,
    threshold: DEFAULT_TILT_DEG,
    sound: false,
    reduce: false,
  };
  const values = { ...defaults };
  // Reject unsupported saved values before they can reach the interface.
  /** @param {string} name
   * @param {unknown} value */
  function apply(name, value) {
    if (!isPreference(name)) return false;
    const valid = choices[name].some((option) => option === value);
    if (valid) Object.assign(values, { [name]: value });
    return valid;
  }
  let needsCleanup = false;
  for (const [name, value] of Object.entries(saved)) {
    if (!apply(name, value)) needsCleanup = true;
  }
  if (needsCleanup) persist();
  function persist() {
    if (!storage) return false;
    try {
      storage.setItem(key, JSON.stringify(values));
      return true;
    } catch {
      return false;
    }
  }
  return {
    values,
    reset() {
      // Audio feedback shares this preferences object.
      Object.assign(values, defaults);
      return removeEntry(storage, key);
    },
    set(name, value) {
      return apply(name, value) && persist();
    },
  };
}
/** @param {string} name Key from a control or saved preferences.
 * @returns {name is keyof Preferences} Whether the key is recognized.
 */
export function isPreference(name) {
  return Object.hasOwn(choices, name);
}
