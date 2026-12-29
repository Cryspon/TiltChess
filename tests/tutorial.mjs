import test from 'node:test';
import assert from 'node:assert/strict';
import { Match } from '../js/match.mjs';
import { Tutorial, lessons } from '../js/tutorial.mjs';

function exercise(goal) {
  const tutorial = new Tutorial(lessons.findIndex((lesson) => lesson.goal === goal));
  const game = new Match(tutorial.lesson.position, { startWithTilt: tutorial.startsWithTilt });
  return { tutorial, game };
}

test('Lesson one accepts only the prescribed rook move', () => {
  const { tutorial, game } = exercise('move');
  assert.match(tutorial.moveError(0, 18, 8), /d2.*d3/);
  assert.equal(tutorial.moveError(0, 18, 13), null);
  assert.ok(game.play(18, 13));
  tutorial.advance(game.phase);
  assert.ok(tutorial.done);
  assert.deepEqual(game.board, exercise('tilt').game.board);
});

test('The tilt lesson requires confirmation in the correct direction', () => {
  const { tutorial, game } = exercise('tilt');
  assert.equal(game.phase, 'tilt');
  assert.ok(tutorial.tiltError(null, true));
  assert.ok(tutorial.tiltError('left', false));
  game.choose('right');
  assert.equal(tutorial.tiltError(game.direction, false), null);
  assert.equal(tutorial.done, false);
  assert.ok(game.finish());
  tutorial.advance(game.phase);
  assert.ok(tutorial.done);
  assert.equal(game.fallen.length, 1);
});

test('The mate lesson waits for Black and ends after the second white move', () => {
  const { tutorial, game } = exercise('mate');
  assert.ok(tutorial.tiltError('right', false));
  for (const [from, to] of [
    [3, 7],
    [4, 20],
  ]) {
    assert.equal(tutorial.moveError(game.turn, from, to), null);
    assert.ok(game.play(from, to));
    tutorial.advance(game.phase);
    assert.equal(tutorial.done, false);
    assert.equal(tutorial.tiltError(null, true), null);
    assert.ok(game.finish({ skipTilt: true }));
    tutorial.advance(game.phase);
    if (game.phase === 'reply') {
      assert.equal(tutorial.done, false);
      assert.equal(game.reply().to, 5);
    }
  }
  assert.equal(game.phase, 'win');
  assert.ok(tutorial.done);
});

test('Restart clears both previews and lesson completion', () => {
  const { tutorial, game } = exercise('tilt');
  game.choose('right');
  game.finish();
  tutorial.advance(game.phase);
  const retry = exercise('tilt');
  assert.equal(retry.tutorial.done, false);
  assert.equal(retry.game.direction, null);
  assert.equal(retry.game.turn, 0);
});

test('The standalone tilt lesson ends without a pending reply', () => {
  const { game } = exercise('tilt');
  game.choose('right');
  game.finish();
  assert.notEqual(game.phase, 'reply');
  assert.equal(game.reply(), undefined);
  assert.equal(game.undo(), false);
});
