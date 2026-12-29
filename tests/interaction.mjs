import test from 'node:test';
import assert from 'node:assert/strict';
import { Session, session } from '../js/session.mjs';
import { toggleHint } from '../js/hints.mjs';
import { stageTitle } from '../js/messages.mjs';
import { puzzles } from '../js/puzzles.mjs';

import { hintCount } from '../js/solver.mjs';
import { BOARD_SIZE, SQUARE_COUNT, LAST_ROW_START, Phase, Tilt } from '../js/constants.mjs';
import { coord, directions } from '../js/rules.mjs';

test('Board dimensions and directions match every puzzle', () => {
  assert.ok(puzzles.every((p) => p.position.length === SQUARE_COUNT));
  assert.equal(coord(LAST_ROW_START), 'a1');
  assert.equal(coord(LAST_ROW_START + BOARD_SIZE - 1), 'e1');
  assert.deepEqual(Object.keys(directions), Object.values(Tilt));
});

test('Hints preserve the preview and move history', () => {
  session.start(0);
  const game = session.game;
  game.play(7, 8);
  game.choose(Tilt.LEFT);
  const before = structuredClone(game.plan);
  for (let i = 1; i <= hintCount; i++) {
    toggleHint(session);
    assert.equal(session.tipLevel, i);
    assert.ok(session.message);
  }
  assert.equal(session.hintComplete, true);
  toggleHint(session);
  assert.equal(session.message, '');
  assert.equal(session.tipLevel, 0);
  assert.deepEqual(game.plan, before);
  assert.equal(game.phase, Phase.TILT);
  assert.equal(game.history.length, 1);
});

test('A new hint clears error highlights', () => {
  session.advise({ text: 'Probe', from: 2, to: 3 });
  session.warn('Probe', 5);
  session.clearFeedback();
  assert.equal(session.danger, null);
  assert.equal(session.feedbackError, false);
  assert.deepEqual(session.marks, []);
});

test('Unavailable hints do not reveal which move failed', () => {
  session.start(0);
  const game = session.game;
  game.play(7, 6);
  game.finish({ skipTilt: true });
  game.reply();
  game.play(6, 5);
  toggleHint(session);
  assert.equal(session.message, 'Für diese Stellung ist kein Hinweis verfügbar.');
  assert.equal(session.tipLevel, 0);
  assert.equal(session.hintUnavailable, true);
  assert.deepEqual(session.marks, []);
  game.undo();
  session.clearFeedback();
  toggleHint(session);
  assert.equal(session.message, 'Für diese Stellung ist kein Hinweis verfügbar.');
  assert.equal(session.tipLevel, 0);
  assert.equal(session.hintUnavailable, true);
  assert.deepEqual(session.marks, []);
});

test('Unavailable hints do not confirm an earlier move', () => {
  session.start(0);
  const game = session.game;
  game.play(7, 8);
  game.choose(Tilt.LEFT);
  game.finish();
  game.reply();
  const other = game.legal.find((m) => m.from !== 23 || m.to !== 12);
  game.play(other.from, other.to);
  session.clearFeedback();
  toggleHint(session);
  assert.equal(session.message, 'Für diese Stellung ist kein Hinweis verfügbar.');
  assert.equal(session.tipLevel, 0);
  assert.equal(session.hintUnavailable, true);
  assert.deepEqual(session.marks, []);
});

test('Sessions protect their state and keep selections and hints separate', () => {
  const first = new Session();
  const other = new Session();
  first.start(0);
  first.select(7);
  first.advise({ text: 'Test', from: 7, to: 8 });
  assert.throws(() => {
    first.selected = 2;
  }, TypeError);
  assert.throws(() => first.marks.push(1), TypeError);
  assert.equal(other.selected, null);
  assert.equal(other.current, null);
  assert.deepEqual(other.marks, []);
  first.start(1);
  assert.deepEqual(first.marks, []);
  assert.equal(first.selected, null);
});

test('External callers cannot mutate the board, legal moves, preview or history', () => {
  const local = new Session();
  local.start(0);
  const game = local.game;
  assert.throws(() => {
    game.turn = 8;
  }, TypeError);
  assert.throws(() => {
    game.board[0] = 'K';
  }, TypeError);
  assert.throws(() => {
    game.legal[0].board.fill(null);
  }, TypeError);
  game.play(7, 8);
  game.choose(Tilt.LEFT);
  assert.throws(() => {
    game.plan.fallen.push({});
  }, TypeError);
  assert.throws(() => {
    game.history[0].move.to = 0;
  }, TypeError);
  assert.ok(game.finish());
  assert.ok(game.reply());
  assert.ok(game.undo());
  assert.equal(game.turn, 0);
});

test('Hints stay within one session and reset with the puzzle', () => {
  const first = new Session(),
    second = new Session();
  first.start(0);
  second.start(1);
  toggleHint(first);
  assert.equal(first.message, puzzles[0].clue);
  assert.equal(second.message, '');
  first.start(1);
  toggleHint(first);
  assert.equal(first.message, puzzles[1].clue);
  assert.equal(second.tipLevel, 0);
});

test('The preview heading uses natural phrasing for all four directions', () => {
  const local = new Session();
  const examples = [
    { index: 0, from: 7, to: 8, direction: Tilt.LEFT, heading: 'Vorschau nach links' },
    { index: 1, from: 0, to: 24, direction: Tilt.UP, heading: 'Vorschau nach oben' },
    { index: 2, from: 12, to: 10, direction: Tilt.DOWN, heading: 'Vorschau nach unten' },
    { index: 9, from: 14, to: 10, direction: Tilt.RIGHT, heading: 'Vorschau nach rechts' },
  ];
  for (const { index, from, to, direction, heading } of examples) {
    local.start(index);
    assert.ok(local.game.play(from, to));
    assert.ok(!local.game.choose(direction).error);
    assert.equal(stageTitle(local), heading);
  }
});
