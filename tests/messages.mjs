import test from 'node:test';
import assert from 'node:assert/strict';
import { Session } from '../js/session.mjs';
import { defaultMessage, stageTitle } from '../js/messages.mjs';
import { toggleHint } from '../js/hints.mjs';
import { Tilt } from '../js/constants.mjs';
import { solutions, finishers } from '../js/solver.mjs';
import { Tutorial } from '../js/tutorial.mjs';

const message = (session, active = false) => defaultMessage(session, active, () => false);

function playTurn(game, turn) {
  assert.ok(game.play(turn.from, turn.to, turn.promotion));
  if (turn.direction) assert.ok(!game.choose(turn.direction, turn.tiltPromotions).error);
  assert.ok(game.finish({ skipTilt: !turn.direction }));
}

test('A puzzle shows only ordinary game status until the player requests a hint', () => {
  const session = new Session();
  session.start(0);
  const game = session.game;
  assert.equal(stageTitle(session), 'Weiß am Zug');
  assert.equal(message(session), '');
  session.select(7);
  assert.equal(message(session), '');
  assert.ok(game.play(7, 8));
  assert.equal(stageTitle(session), 'Kipprichtung wählen');
  assert.equal(message(session), 'Wähle eine Richtung oder tippe auf Ohne Kippen.');
  assert.equal(message(session, true), 'Neige dein Handy oder tippe auf einen Pfeil.');
  assert.ok(!game.choose(Tilt.LEFT).error);
  assert.equal(message(session), '');
  assert.equal(session.tipLevel, 0);
  assert.equal(session.message, '');
  assert.deepEqual(session.marks, []);
  assert.ok(game.finish());
  assert.equal(message(session), 'Schwarz ist am Zug.');
  assert.ok(game.reply());
  assert.equal(message(session), 'Schwarz zieht von a5 nach b5.');
  assert.equal(session.tipLevel, 0);
});

test('The four opening hints preserve their wording, highlights and dismissal', () => {
  const session = new Session();
  session.start(0);
  const expected = [
    ['Welche schwarze Figur steht deinem Turm im Weg?', []],
    ['Was kann der Turm auf c4 erreichen?', [7]],
    ['Zieh von c4 nach d4.', [7, 8]],
    ['Zieh von c4 nach d4. Kippe dann nach links.', [7, 8]],
  ];
  for (const [index, [text, marks]] of expected.entries()) {
    toggleHint(session);
    assert.equal(session.message, text);
    assert.deepEqual(session.marks, marks);
    assert.equal(session.tipLevel, index + 1);
    assert.equal(session.hintComplete, index === expected.length - 1);
  }
  toggleHint(session);
  assert.equal(session.tipLevel, 0);
  assert.equal(session.message, '');
  assert.deepEqual(session.marks, []);
});

test('The four tilt hints preserve their wording without highlighting the old position', () => {
  const session = new Session();
  session.start(0);
  assert.ok(session.game.play(7, 8));
  const expected = [
    'Der Zug passt. Schau dir jetzt die Felder rund um den schwarzen König an.',
    'Achte darauf, welche Figuren beim Kippen vom Brett fallen und wo der König landet.',
    'Du musst nach links oder rechts kippen.',
    'Kippe jetzt nach links.',
  ];
  for (const [index, text] of expected.entries()) {
    toggleHint(session);
    assert.equal(session.message, text);
    assert.deepEqual(session.marks, []);
    assert.equal(session.hintComplete, index === expected.length - 1);
  }
});

test('A losing attempt does not provide unsolicited tactical advice', () => {
  const session = new Session();
  session.start(0);
  playTurn(session.game, { from: 7, to: 6 });
  assert.ok(session.game.reply());
  playTurn(session.game, { from: 6, to: 5 });
  assert.equal(stageTitle(session), 'Noch kein Matt');
  assert.equal(message(session), 'Schwarz ist nach zwei Zügen noch nicht matt.');
  assert.equal(session.tipLevel, 0);
  assert.deepEqual(session.marks, []);
});

test('Stalemate is reported separately from an unsuccessful mating attempt', () => {
  const session = new Session();
  session.start(0);
  playTurn(session.game, { from: 9, to: 8, direction: Tilt.LEFT });
  assert.equal(stageTitle(session), 'Noch kein Matt');
  assert.equal(message(session), 'Patt. Schwarz hat keinen Zug und steht nicht im Schach.');
});

test('A checking black reply includes the check status but no solution', () => {
  const session = new Session();
  session.start(2);
  playTurn(session.game, { from: 3, to: 14 });
  assert.ok(session.game.reply());
  assert.equal(message(session), 'Schwarz zieht von a4 nach b2. Du stehst im Schach.');
  assert.equal(session.tipLevel, 0);
});

test('Victory distinguishes a saved solution from unavailable persistent storage', () => {
  const session = new Session();
  session.start(0);
  playTurn(session.game, solutions(session.game.board)[0]);
  assert.ok(session.game.reply());
  playTurn(session.game, finishers(session.game.board)[0]);
  assert.equal(stageTitle(session), 'Schachmatt!');
  assert.equal(message(session), 'Du hast das Rätsel in zwei Zügen gelöst.');
  session.reportSave(false);
  assert.equal(message(session), 'Gelöst! Dein Browser konnte den Fortschritt nicht speichern.');
});

test('Victory reports partial and complete variation progress', () => {
  const session = new Session();
  session.start(8);
  playTurn(session.game, solutions(session.game.board)[0]);
  assert.ok(session.game.reply());
  playTurn(session.game, finishers(session.game.board)[0]);
  const first = session.game.defenses[0];
  assert.equal(
    defaultMessage(session, false, (reply) => reply.from === first.from && reply.to === first.to),
    '1 von 4 Varianten gelöst.'
  );
  assert.equal(
    defaultMessage(session, false, () => true),
    'Du hast alle 4 Varianten gelöst.'
  );
});

test('Tutorial instructions and success remain separate from puzzle hints', () => {
  const session = new Session();
  const lesson = new Tutorial(1);
  session.start(0, lesson);
  assert.equal(message(session), lesson.lesson.task);
  assert.ok(!session.game.choose(Tilt.RIGHT).error);
  assert.equal(message(session), 'Bestätige mit Rechts kippen.');
  assert.ok(session.game.finish());
  lesson.advance(session.game.phase);
  assert.equal(stageTitle(session), 'Geschafft!');
  assert.equal(message(session), lesson.lesson.success);
  assert.equal(session.tipLevel, 0);
});

test('Both tilt lessons offer gestures only after calibration', () => {
  for (const index of [1, 3]) {
    const session = new Session();
    session.start(0, new Tutorial(index));
    assert.match(message(session), /aktiviere.*Neigung/);
    session.reportSensor('Handy kurz ruhig halten');
    assert.match(message(session), /^Tippe .*Pfeil/);
    assert.doesNotMatch(message(session), /aktiviere|Neige/);
    assert.match(message(session, true), /^Neige dein Handy/);
    session.reportSensor('Zugriff abgelehnt.');
    assert.doesNotMatch(message(session), /aktiviere|Neige/);
  }
});
