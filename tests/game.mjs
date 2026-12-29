import test from 'node:test';
import assert from 'node:assert/strict';
import { puzzles } from '../js/puzzles.mjs';
import { check, mate, moves, parse, tilt, preview, directions, tiltPlan } from '../js/rules.mjs';
import { solutions, finishers, turns, hint, defense } from '../js/solver.mjs';
import { Match } from '../js/match.mjs';
import { lessons } from '../js/tutorial.mjs';
import { progress } from '../js/storage.mjs';

for (const [index, puzzle] of puzzles.entries()) {
  test('Puzzle ' + (index + 1) + ' has a unique solution and supports undo', () => {
    const initial = parse(puzzle.position);
    assert.equal(initial.length, 25);
    assert.ok(!check(initial, 'white') && !check(initial, 'black'));
    assert.equal(finishers(initial).length, 0);
    const wins = solutions(initial);
    assert.equal(wins.length, 1);
    assert.equal(solutions(initial, false).length, 0);
    const key = wins[0];
    // These are the two puzzles whose key requires leaving the board level.
    const levelKey = ['.........N.b.K......N...k', '.p.N..NpP.k......P....K..'].includes(puzzle.position);
    assert.equal(Boolean(key.direction), !levelKey);
    for (const reply of moves(key.board, 'black')) {
      assert.equal(finishers(reply.board).length, 1);
    }
    const match = new Match(puzzle.position);
    const advice = [1, 2, 3, 4].map((level) => hint(initial, 0, puzzles[index].clue, level));
    assert.equal(advice[0].from, undefined);
    assert.equal(advice[1].from, key.from);
    assert.equal(advice[2].to, key.to);
    assert.ok(advice[3].done);
    assert.ok(match.play(key.from, key.to, key.promotion));
    const before = match.board.slice();
    assert.equal(match.finish(), false);
    if (key.direction) match.choose(key.direction, key.tiltPromotions);
    assert.deepEqual(match.board, before);
    assert.deepEqual(match.plan?.board ?? match.board, key.board);
    match.finish({ skipTilt: !key.direction });
    assert.equal(match.phase, 'reply');
    assert.equal(match.finish(), false);
    match.reply();
    assert.equal(match.phase, 'move');
    const afterReply = match.board.slice();
    const last = finishers(match.board)[0];
    match.play(last.from, last.to, last.promotion);
    if (last.direction) match.choose(last.direction, last.tiltPromotions);
    match.finish({ skipTilt: !last.direction });
    assert.equal(match.phase, 'win');
    assert.ok(mate(match.board, 'black'));
    assert.equal(match.turn, 2);
    match.undo();
    assert.deepEqual(match.board, afterReply);
    match.undo();
    assert.deepEqual(match.board, initial);
  });
}

test('Every tilt preview matches the committed position', () => {
  let total = 0;
  let crossing = 0;
  for (const { position } of puzzles) {
    for (const move of moves(parse(position), 'white')) {
      for (const [direction, [dx, dy]] of Object.entries(directions)) {
        const plan = preview(move.board, direction);
        if (plan.error) {
          assert.equal(move.board[plan.index].toUpperCase(), 'K');
          continue;
        }
        total++;
        const occupied = new Set();
        for (const { from, to, piece } of plan.motions) {
          if (to === null) continue;
          assert.equal((to % 5) - (from % 5), dx);
          assert.equal(Math.floor(to / 5) - Math.floor(from / 5), dy);
          assert.equal(plan.board[to], plan.promotions?.[to] ?? piece);
          assert.ok(!occupied.has(to));
          occupied.add(to);
        }
        assert.equal(occupied.size + plan.fallen.length, move.board.filter(Boolean).length);
        if (plan.fallen.some((motion) => occupied.has(motion.from))) crossing++;
      }
    }
  }
  assert.ok(total > 735);
  assert.ok(crossing > 102);
});

test('Kings cannot fall off the board or occupy adjacent squares', () => {
  const b = Array(25).fill(null);
  b[0] = 'K';
  b[24] = 'k';
  for (const name of Object.keys(directions)) assert.equal(tilt(b, name), null);
  const c = Array(25).fill(null);
  c[11] = 'K';
  c[13] = 'k';
  assert.ok(!moves(c, 'white').some((m) => m.to === 12));
});

test('Every proposed defense is legal', () => {
  for (const puzzle of puzzles) {
    for (const turn of turns(parse(puzzle.position))) {
      const replies = moves(turn.board, 'black');
      const reason = defense(turn.board);
      if (replies.length) assert.ok(replies.some((m) => m.from === reason.from && m.to === reason.to));
      else assert.equal(reason, null);
    }
  }
});

test('All lessons can be completed using the game rules', () => {
  const [first, second, third] = lessons;
  const practice = new Match(first.position);
  assert.ok(practice.play(first.from, first.to));
  assert.deepEqual(practice.board, parse(second.position));
  assert.ok(preview(practice.board, 'up').error);
  assert.ok(preview(practice.board, 'down').error);
  const plan = tiltPlan(practice.board, 'right');
  assert.equal(plan.board[14], 'R');
  assert.equal(plan.fallen[0].piece, 'n');
  const end = new Match(third.position);
  assert.ok(end.play(third.from, third.to));
  end.finish({ skipTilt: true });
  assert.equal(end.reply().to, 5);
  assert.ok(end.play(third.finish.from, third.finish.to));
  end.finish({ skipTilt: true });
  assert.equal(end.phase, 'win');
});

test('Progress survives invalid legacy entries', () => {
  const entries = new Map([['tiltchess.completed.v1', 'invalid JSON']]);
  const storage = { getItem: (k) => entries.get(k), setItem: (k, v) => entries.set(k, v) };
  const saved = progress(storage);
  saved.mark('abc');
  saved.mark('abc');
  assert.ok(progress(storage).has('abc'));
  assert.equal(entries.size, 2);
  const memory = progress({});
  assert.equal(memory.mark('abc'), false);
  assert.ok(memory.has('abc'));
});

test('The puzzle collection preserves the curated order and starting positions', () => {
  assert.deepEqual(
    puzzles.map((p) => p.position),
    [
      '.k.....RnK..............N',
      'Q.........B..rk.....K....',
      'k..N.n.K....R............',
      '.........N.b.K......N...k',
      '.K.kbN.....nP............',
      '........N.B....k..K.b....',
      '.........K...N....k.nR...',
      '....kn.......BB...PK.....',
      '.......k..K..n.....N....R',
      '.k...N...r....Q......K...',
      '..n....R........B.k..K...',
      '....r...P............k.KB',
      '..Q......k.r....N...K....',
      '.B...n....kN.....K...R...',
      '......K...r.P...Q......k.',
      'n.......r..k.......R..K.Q',
      '.p.N..NpP.k......P....K..',
      '.....k..Bn......K......R.',
      '...R.r.Q.K..b....k.......',
      '..NR...K.....n.....k....B',
      'B......k......nK.....Q...',
      '..k.......KR....r..n.Q...',
      '..R.r..K.............N.k.',
      'K..p....Pk......NPp.....N',
      '.......p.K.PP.Nk......b.Q',
    ]
  );
});

test('Black refutes an incorrect first turn', () => {
  for (const { position } of puzzles) {
    const initial = parse(position);
    const [key] = solutions(initial);
    for (const turn of turns(initial)) {
      if (
        turn.from === key.from &&
        turn.to === key.to &&
        turn.direction === key.direction &&
        turn.promotion === key.promotion &&
        JSON.stringify(turn.tiltPromotions) === JSON.stringify(key.tiltPromotions)
      )
        continue;
      const game = new Match(position);
      game.play(turn.from, turn.to, turn.promotion);
      if (turn.direction) game.choose(turn.direction, turn.tiltPromotions);
      game.finish({ skipTilt: !turn.direction });
      assert.notEqual(game.phase, 'win');
      if (game.phase === 'reply') {
        game.reply();
        assert.equal(finishers(game.board).length, 0);
      }
    }
  }
});

test('Cancelling a preview or skipping a tilt preserves piece positions', () => {
  const game = new Match(lessons[0].position);
  game.play(18, 13);
  const position = game.board.slice();
  game.choose('right');
  assert.ok(game.choose('up').error);
  assert.equal(game.finish(), false);
  game.choose('right');
  game.choose(null);
  assert.deepEqual(game.board, position);
  game.choose('right');
  game.finish({ skipTilt: true });
  assert.deepEqual(game.board, position);
});

test('All hints address the tilt decision after the correct piece move', () => {
  for (const [i, puzzle] of puzzles.entries()) {
    const board = parse(puzzle.position);
    const [key] = solutions(board);
    for (const [position, turn, move] of [
      [board, 0, key],
      ...moves(key.board, 'black').map((reply) => [reply.board, 1, finishers(reply.board)[0]]),
    ]) {
      for (let level = 1; level <= 4; level++) {
        const tip = hint(position, turn, puzzles[i].clue, level, move);
        assert.ok(tip.text && !tip.text.includes('undefined'));
        assert.doesNotMatch(tip.text, /Zieh von/);
        assert.equal(tip.done, level === 4);
        if (level === 4)
          assert.ok(
            tip.text.includes(
              move.direction
                ? { up: 'oben', down: 'unten', left: 'links', right: 'rechts' }[move.direction]
                : 'Ohne Kippen'
            )
          );
      }
    }
  }
});

test('Pawns attack diagonally, move forward once, and promote in four ways', () => {
  const board = parse('....k.......P.......K....');
  assert.deepEqual(
    moves(board, 'white')
      .filter((m) => m.from === 12)
      .map((m) => m.to),
    [7]
  );
  const promotion = parse('....r...P............k.KB');
  const choices = moves(promotion, 'white').filter((m) => m.from === 8 && m.to === 4);
  assert.deepEqual(
    choices.map((m) => m.promotion),
    ['Q', 'R', 'B', 'N']
  );
  const game = new Match('....r...P............k.KB');
  assert.equal(game.play(8, 4), false);
  assert.ok(game.play(8, 4, 'R'));
  assert.equal(game.board[4], 'R');
  assert.ok(game.undo());
  assert.equal(game.board[8], 'P');
});

test('Tilt promotions are preview-only and falling pawns are not promoted', () => {
  const game = new Match(lessons[3].position, { startWithTilt: true });
  assert.equal(game.choose('up').board[1], 'Q');
  assert.equal(game.choose('up', { 1: 'N' }).board[1], 'N');
  assert.equal(game.board[6], 'P');
  game.choose(null);
  assert.equal(game.board[6], 'P');
  game.choose('up', { 1: 'B' });
  assert.ok(game.finish());
  assert.equal(game.board[1], 'B');
  const black = parse('......K...........p.k....');
  assert.equal(tiltPlan(black, 'down'), null); // the black king would fall
  const legal = parse('......K.....k.....p......');
  assert.equal(tiltPlan(legal, 'down').board[23], 'q');
  const falling = parse('P.....K.....k............');
  assert.equal(tiltPlan(falling, 'up').fallen[0].piece, 'P');
});
