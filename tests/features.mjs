import test from 'node:test';
import assert from 'node:assert/strict';
import { puzzles } from '../js/puzzles.mjs';
import { moves, parse, mate } from '../js/rules.mjs';
import { solutions, finishers } from '../js/solver.mjs';
import { Match } from '../js/match.mjs';
import { record, replyKey, notation } from '../js/record.mjs';
import { preferences, progress } from '../js/storage.mjs';
import { readFileSync } from 'node:fs';
import { feedback } from '../js/feedback.mjs';

function play(game, turn) {
  assert.ok(game.play(turn.from, turn.to, turn.promotion));
  if (turn.direction) game.choose(turn.direction, turn.tiltPromotions);
  assert.ok(game.finish({ skipTilt: !turn.direction }));
}

test('All 25 starting positions and opening clues are distinct', () => {
  assert.equal(new Set(puzzles.map((p) => p.position)).size, 25);
  assert.equal(new Set(puzzles.map((p) => p.clue)).size, puzzles.length);
  for (const [i, puzzle] of puzzles.entries()) {
    assert.equal(puzzle.name, 'Rätsel ' + (i + 1));
    assert.match(puzzle.position, /^[KQRBNPkqrbnp.]{25}$/);
  }
});

test('Every defense is playable and selected puzzles require distinct mating moves', () => {
  // Positions, not collection indices, identify puzzles designed around variations.
  const distinctFinishes = new Set([
    '..NR...K.....n.....k....B',
    '...R.r.Q.K..b....k.......',
    '.B...n....kN.....K...R...',
    '.k...N...r....Q......K...',
    '..Q......k.r....N...K....',
    'B......k......nK.....Q...',
    '.....k..Bn......K......R.',
    'n.......r..k.......R..K.Q',
    '..k.......KR....r..n.Q...',
    '.......p.K.PP.Nk......b.Q',
  ]);
  const keys = new Set();
  for (const puzzle of puzzles) {
    const game = new Match(puzzle.position);
    const [key] = solutions(game.board);
    play(game, key);
    const auto = game.reply();
    assert.ok(!game.changeDefense(0, 0));
    const replies = game.defenses;
    assert.deepEqual(replies, moves(key.board, 'black'));
    if (distinctFinishes.has(puzzle.position)) assert.ok(replies.length > 1);
    const finishes = new Set();
    for (const reply of replies) {
      if (replyKey(puzzle.position, reply) !== replyKey(puzzle.position, auto)) {
        assert.ok(game.changeDefense(reply.from, reply.to, reply.promotion));
        assert.equal(game.turn, 1);
        assert.equal(game.phase, 'move');
      }
      keys.add(replyKey(puzzle.position, reply));
      assert.deepEqual(game.board, reply.board);
      const [last] = finishers(reply.board);
      finishes.add(last.from + '-' + last.to);
      play(game, last);
      assert.ok(mate(game.board, 'black'));
      assert.ok(!game.changeDefense(reply.from, reply.to, reply.promotion));
      assert.ok(!game.changeDefense(24, 24));
      const steps = record(game.history);
      assert.deepEqual(
        steps.map((s) => s.board),
        [parse(puzzle.position), key.board, reply.board, last.board]
      );
      if (key.direction) assert.match(steps[1].text, /[←↑→↓]/);
      assert.match(steps[2].text, /^1… [KDTLSa-e]/);
      assert.match(steps[3].text, /#$/);
      assert.equal(game.phase, 'win');
    }
    if (distinctFinishes.has(puzzle.position)) assert.equal(finishes.size, replies.length);
    assert.ok(game.undo());
    assert.deepEqual(game.board, replies.at(-1).board);
    assert.equal(record(game.history).length, 3);
    assert.ok(game.undo());
    assert.deepEqual(record(game.history), []);
    assert.deepEqual(game.board, parse(puzzle.position));
  }
  assert.equal(keys.size, 44);
});

test('History excludes pending tilts and evaluates check after confirmation', () => {
  const game = new Match(puzzles[0].position);
  game.play(7, 8);
  game.choose('left');
  const pending = record(game.history)[1];
  assert.deepEqual(pending.board, game.board);
  assert.equal(pending.text, '1. Txd4 …');
  assert.match(pending.tilt ?? '', /offen/);
  game.finish();
  assert.equal(record(game.history)[1].text, '1. Txd4 ←');
  assert.equal(record(game.history)[1].tilt, 'Nach links gekippt');
  const other = new Match(puzzles[1].position);
  play(other, solutions(other.board)[0]);
  assert.match(record(other.history)[1].text, /↑\+$/);
});

test('Notation distinguishes rooks of the same color', () => {
  const before = parse('..k.......R...R.......K..');
  const options = moves(before, 'white').filter((m) => m.to === 12);
  assert.deepEqual(
    options.map((m) => notation(before, m, m.board)),
    ['Tac3+', 'Tec3+']
  );
});

test('Preferences, solved puzzles and variations are stored separately', () => {
  const map = new Map();
  const storage = { getItem: (key) => map.get(key), setItem: (key, value) => map.set(key, value) };
  map.set('tiltchess.completed.v1', JSON.stringify([puzzles[0].position]));
  map.set('tiltchess.settings.v1', '{"mode":"system","threshold":-1,"sound":true,"pieces":"fremd"}');
  const prefs = preferences(storage);
  assert.deepEqual(JSON.parse(map.get('tiltchess.settings.v1')), prefs.values);
  assert.equal(prefs.values.mode, 'system');
  assert.equal(prefs.values.threshold, 20);
  assert.equal(prefs.values.pieces, 'classic');
  assert.equal(prefs.values.sound, true);
  assert.equal(prefs.set('threshold', 15), true);
  assert.equal(prefs.set('board', 'midnight'), true);
  assert.equal(prefs.set('pieces', 'royale'), true);
  assert.equal(prefs.set('pieces', 'fremd'), false);
  assert.deepEqual(preferences(storage).values, prefs.values);
  const variants = progress(storage, 'tiltchess.defenses.v1');
  variants.mark('A');
  assert.ok(progress(storage, 'tiltchess.defenses.v1').has('A'));
  assert.ok(!progress(storage).has('A'));
  assert.ok(progress(storage).has(puzzles[0].position));
  const memory = preferences({});
  assert.equal(memory.set('pieces', 'campus'), false);
  assert.equal(memory.values.pieces, 'campus');
});

test('All four sets contain twelve standalone vector images each', () => {
  const images = new Set();
  for (const set of ['classic', 'modern', 'campus', 'royale']) {
    for (const side of ['white', 'black']) {
      for (const role of 'KQRBNP') {
        const svg = readFileSync(
          new URL('../pieces/' + set + '-' + side + '-' + role + '.svg', import.meta.url),
          'utf8'
        ).trim();
        assert.match(svg, /^<svg .*<\/svg>$/s);
        assert.doesNotMatch(svg, /undefined|NaN|<script|<image|href=/);
        images.add(svg);
      }
    }
  }
  assert.equal(images.size, 48);
});

test('Play continues without audio permission', (t) => {
  globalThis.window = {
    AudioContext: class {
      constructor() {
        throw new Error('gesperrt');
      }
    },
  };
  t.after(() => {
    delete globalThis.window;
  });
  const effects = feedback({ sound: true });
  assert.doesNotThrow(() => effects.unlock());
  assert.doesNotThrow(() => effects.play('win'));
});

test('Tournament is the default unless a board preference exists', () => {
  const storage = { getItem: () => null };
  assert.equal(preferences(storage).values.board, 'tournament');
  storage.getItem = () => '{"board":"walnut"}';
  assert.equal(preferences(storage).values.board, 'walnut');
});

test('Reset keeps preferences, progress, variations and unrelated data separate', () => {
  const values = new Map([['andere-app', 'behalten']]);
  const storage = {
    getItem: (key) => values.get(key),
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
    get length() {
      return values.size;
    },
    key: (i) => [...values.keys()][i],
  };
  const prefs = preferences(storage);
  const audioSettings = prefs.values;
  const solved = progress(storage);
  const branches = progress(storage, 'tiltchess.defenses.v1');
  solved.mark('A');
  branches.mark('A/1-2');
  prefs.set('board', 'campus');
  prefs.set('pieces', 'royale');
  prefs.set('sound', true);
  prefs.set('threshold', 30);
  assert.ok(prefs.reset());
  assert.equal(prefs.values, audioSettings);
  assert.deepEqual(audioSettings, {
    mode: 'dark',
    board: 'tournament',
    pieces: 'classic',
    sound: false,

    reduce: false,
    threshold: 20,
  });
  assert.deepEqual(preferences(storage).values, audioSettings);
  assert.ok(progress(storage).has('A'));
  assert.ok(branches.has('A/1-2'));
  prefs.set('mode', 'light');
  assert.ok(solved.reset());
  assert.ok(branches.reset());
  assert.ok(!solved.has('A') && !branches.has('A/1-2'));
  assert.ok(!progress(storage).has('A'));
  assert.ok(!progress(storage, 'tiltchess.defenses.v1').has('A/1-2'));
  assert.equal(preferences(storage).values.mode, 'light');
  assert.equal(values.get('andere-app'), 'behalten');
});

test('Local reset works without storage access', () => {
  const prefs = preferences({});
  const solved = progress({});
  prefs.set('sound', true);
  solved.mark('B');
  assert.equal(prefs.reset(), false);
  assert.equal(solved.reset(), false);
  assert.equal(prefs.values.sound, false);
  assert.equal(solved.has('B'), false);
});

test('Concurrent tabs retain both solutions and share resets', () => {
  const data = new Map([['tiltchess.completed.v1', '["alt"]']]);
  const store = {
    get length() {
      return data.size;
    },
    key: (i) => [...data.keys()][i],
    getItem: (k) => data.get(k),
    setItem: (k, v) => data.set(k, v),
    removeItem: (k) => data.delete(k),
  };
  const a = progress(store),
    b = progress(store);
  a.mark('A');
  b.mark('B');
  assert.ok(b.has('A') && a.has('B') && a.has('alt'));
  b.reset();
  a.mark('C');
  assert.ok(b.has('C') && !a.has('B') && !b.has('A') && !a.has('alt'));
});

test('A failed storage deletion still resets the current tab', () => {
  const storage = {
    length: 0,
    getItem: () => '["A"]',
    removeItem() {
      throw new Error('Zugriff gesperrt');
    },
  };
  const solved = progress(storage);
  assert.ok(solved.has('A'));
  assert.equal(solved.reset(), false);
  assert.equal(solved.has('A'), false);
  assert.equal(solved.mark('B'), false);
  assert.ok(solved.has('B'));
});
