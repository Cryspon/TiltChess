import { Phase, Color, Role } from './constants.mjs';
/** @typedef {Readonly<import('./session.mjs').Session>} Session */
import { moves, label, coord, directionNames } from './rules.mjs';
/** @param {Session} session Current game and lesson.
 * @param {boolean} active Whether gestures are calibrated.
 * @param {(reply:import('./rules.mjs').Move)=>boolean} mastered Check which variations have been solved.
 * @returns {string} Instructions for the current turn phase.
 */
export function defaultMessage(session, active, mastered) {
  if (session.practice?.done) return session.practice.lesson.success;
  if (session.game.phase === Phase.WIN) {
    return victoryText(session, mastered);
  }
  if (session.game.phase === Phase.TRAPPED) return 'Du hast keinen legalen Zug mehr.';
  if (session.game.phase === Phase.LOSE) {
    return moves(session.game.board, Color.BLACK).length
      ? 'Schwarz ist nach zwei Zügen noch nicht matt.'
      : 'Patt. Schwarz hat keinen Zug und steht nicht im Schach.';
  }
  if (session.game.phase === Phase.REPLY) return 'Schwarz ist am Zug.';
  if (session.game.phase === Phase.TILT) {
    return tiltText(session, active);
  }
  return moveText(session);
}
/** @param {Session} session */
function moveText(session) {
  if (session.practice !== null)
    return session.game.turn === 1
      ? (session.practice.lesson.replyTask ?? session.practice.lesson.task)
      : session.practice.lesson.task;
  if (session.game.last) {
    return (
      'Schwarz zieht von ' +
      coord(session.game.last.from) +
      ' nach ' +
      coord(session.game.last.to) +
      (session.game.inCheck ? '. Du stehst im Schach.' : '.')
    );
  }
  return session.game.inCheck ? 'Du stehst im Schach.' : '';
}

/**
 * @param {import('./rules.mjs').Motion[]} fallen
 */
function fallingText(fallen) {
  const names = fallen.map((m) => {
    const article = m.piece.toUpperCase() === Role.QUEEN ? 'die' : 'der';
    const name = label(m.piece);
    return article + ' ' + name[0].toLowerCase() + name.slice(1) + ' auf ' + coord(m.from);
  });
  const last = names.pop() ?? '';
  const subject = names.length ? names.join(', ') + ' und ' + last : last;
  return (
    subject[0].toUpperCase() +
    subject.slice(1) +
    (fallen.length === 1 ? ' fällt vom Brett.' : ' fallen vom Brett.')
  );
}

/** @param {Session} session Active session.
 * @returns {string} Short heading for the next action. */
export function stageTitle(session) {
  if (session.practice?.done) return session.practice?.requiresMate ? 'Schachmatt!' : 'Geschafft!';
  if (session.game.direction) return 'Vorschau nach ' + directionNames[session.game.direction];
  return {
    [Phase.PRACTICED]: 'Geschafft!',
    [Phase.MOVE]: 'Weiß am Zug',
    [Phase.TILT]: 'Kipprichtung wählen',
    [Phase.REPLY]: 'Schwarz antwortet',
    [Phase.WIN]: 'Schachmatt!',
    [Phase.LOSE]: 'Noch kein Matt',
    [Phase.TRAPPED]: 'Kein legaler Zug',
  }[session.game.phase];
}

/** @param {Session} session
 * @param {(reply:import('./rules.mjs').Move)=>boolean} mastered */
function victoryText(session, mastered) {
  const replies = session.game.defenses;
  if (replies.length > 1 && session.savedLocally) {
    const count = replies.filter(mastered).length;
    return count === replies.length
      ? 'Du hast alle ' + count + ' Varianten gelöst.'
      : count + ' von ' + replies.length + ' Varianten gelöst.';
  }
  return session.savedLocally
    ? 'Du hast das Rätsel in zwei Zügen gelöst.'
    : 'Gelöst! Dein Browser konnte den Fortschritt nicht speichern.';
}
/** @param {Session} session
 * @param {boolean} active Whether gestures are calibrated. */
function tiltText(session, active) {
  const instruction = session.practice?.tiltHint(
    session.game.direction,
    active,
    Boolean(session.sensorStatus)
  );
  if (instruction) return instruction;
  if (session.game.direction) {
    if (session.game.plan?.fallen.length) return fallingText(session.game.plan.fallen);
    return '';
  }
  return active
    ? 'Neige dein Handy oder tippe auf einen Pfeil.'
    : 'Wähle eine Richtung oder tippe auf Ohne Kippen.';
}
