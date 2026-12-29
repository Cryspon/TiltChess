// Squares run row by row from a5 to e1.
export const BOARD_SIZE = 5;
export const SQUARE_COUNT = BOARD_SIZE ** 2;
export const LAST_ROW_START = SQUARE_COUNT - BOARD_SIZE;
export const MAX_WHITE_TURNS = 2;
export const DEFAULT_TILT_DEG = 20;

export const Phase = Object.freeze({
  MOVE: 'move',
  TILT: 'tilt',
  REPLY: 'reply',
  WIN: 'win',
  LOSE: 'lose',
  TRAPPED: 'trapped',
  PRACTICED: 'practiced',
});
/** @typedef {(typeof Phase)[keyof typeof Phase]} GamePhase */
export const Tilt = Object.freeze({ LEFT: 'left', UP: 'up', RIGHT: 'right', DOWN: 'down' });
export const Color = Object.freeze({ WHITE: 'white', BLACK: 'black' });
export const Role = Object.freeze({ KING: 'K', QUEEN: 'Q', ROOK: 'R', BISHOP: 'B', KNIGHT: 'N', PAWN: 'P' });
export const Goal = Object.freeze({ MOVE: 'move', TILT: 'tilt', MATE: 'mate', PROMOTION: 'promotion' });
export const Screen = Object.freeze({ HOME: 'home', LIST: 'list', PLAY: 'play' });
export const Panel = Object.freeze({
  RULES: 'rules',
  HISTORY: 'history',
  SETTINGS: 'settings',
  OPTIONS: 'options',
});
export const Preference = Object.freeze({
  SOUND: 'sound',
  REDUCE: 'reduce',
  PIECES: 'pieces',
  THRESHOLD: 'threshold',
  MODE: 'mode',
  BOARD: 'board',
});
export const StorageKey = Object.freeze({
  COMPLETED: 'tiltchess.completed.v1',
  DEFENSES: 'tiltchess.defenses.v1',
  SETTINGS: 'tiltchess.settings.v1',
});

export const PieceSet = Object.freeze({
  CLASSIC: 'classic',
  CAMPUS: 'campus',
  MODERN: 'modern',
  ROYALE: 'royale',
});
export const FILES = 'abcde';
