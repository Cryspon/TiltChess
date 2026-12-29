import { PieceSet, BOARD_SIZE, SQUARE_COUNT, LAST_ROW_START, Color, Role } from './constants.mjs';
import { coord, side, check, label } from './rules.mjs';

const dragThresholdPx = 7;
const dragPieceScale = 0.88;
// The standalone export embeds SVGs in a lookup table.
const images = document.getElementById('embedded-pieces');
/** @type {Record<string,string>} */
const assets = JSON.parse(images?.textContent || '{}');
/** @type {string} */
let current = PieceSet.CLASSIC;

/**
 * @param {string} set Piece set for the board, logo and previews.
 * @returns {void}
 */
export function usePieces(set) {
  current = set;
  // Reuse image nodes when switching sets.
  for (const img of document.querySelectorAll('img[data-piece]')) {
    if (!(img instanceof HTMLImageElement) || !img.dataset.piece) continue;
    img.src = source(img.dataset.piece, set);
  }
}

/**
 * @param {string} piece Piece in board notation.
 * @param {string} set Selected piece set.
 */
function source(piece, set) {
  const key = side(piece) + '-' + piece.toUpperCase();
  return assets[set + '-' + key] || 'pieces/' + set + '-' + key + '.svg';
}

/**
 * @param {string} piece Piece code, such as K for the white king.
 * @param {string} [fixedSet] Optional fixed set for the settings preview.
 * @returns {HTMLImageElement} Decorative image. The square supplies the accessible name.
 */
export function pieceImage(piece, fixedSet) {
  const img = document.createElement('img');
  if (!fixedSet) img.dataset.piece = piece;
  img.src = source(piece, fixedSet ?? current);
  img.className = 'piece';
  img.alt = '';
  img.draggable = false;
  return img;
}

/**
 * @param {string} name Symbol from the page's SVG sprite.
 * @param {string} [className] Additional CSS classes.
 * @returns {SVGSVGElement} Decorative icon.
 */
export function icon(name, className = '') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS(svg.namespaceURI, 'use');
  use.setAttribute('href', '#i-' + name);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', className);
  svg.append(use);
  return svg;
}

/**
 * Previews do not add tab stops.
 * @param {string} position Squares in reading order.
 * @returns {HTMLElement} Non-interactive miniature of a position or piece set.
 */
export function miniature(position) {
  const grid = document.createElement('span');
  grid.className = 'mini';
  grid.setAttribute('aria-hidden', 'true');
  [...position].forEach((piece) => {
    const square = document.createElement('span');
    if (piece !== '.') square.append(pieceImage(piece));
    grid.append(square);
  });
  return grid;
}

/**
 * @param {HTMLElement} square Square receiving the coordinate label.
 * @param {string} text File letter or rank number.
 * @param {string} type CSS class for the label.
 */
function coordinate(square, text, type) {
  const mark = document.createElement('small');
  mark.className = type;
  mark.textContent = text;
  mark.setAttribute('aria-hidden', 'true');
  square.append(mark);
}

/**
 * Keep the same square elements throughout a game to preserve
 * keyboard focus and pointer capture.
 */
export class BoardView {
  /**
   * @param {HTMLElement} node Empty board container.
   * @param {{tap:(index:number)=>void,pick:(index:number)=>void,drop:(from:number,to:number|null)=>void}} actions Player input handlers.
   */
  constructor(node, actions) {
    this.node = node;
    this.actions = actions;
    /** @type {{id:number,from:number,x:number,y:number,ghost:HTMLImageElement|null,source:HTMLElement}|null} */
    this.drag = null;
    this.suppressClick = false;
    this.squares = Array.from({ length: SQUARE_COUNT }, (_, i) => {
      const square = document.createElement('button');
      square.type = 'button';
      square.dataset.square = String(i);
      square.addEventListener('click', (event) => {
        if (event.detail === 0 || !this.suppressClick) actions.tap(i);
      });
      if (i % BOARD_SIZE === 0) coordinate(square, coord(i)[1], 'rank');
      if (i >= LAST_ROW_START) coordinate(square, coord(i)[0], 'file');
      node.append(square);
      return square;
    });
    node.addEventListener('pointerdown', (event) => this.begin(event));
    node.addEventListener('pointermove', (event) => this.move(event));
    node.addEventListener('pointerup', (event) => this.end(event));
    node.addEventListener('pointercancel', () => this.cancel());
    node.addEventListener('lostpointercapture', (event) => {
      if (event.pointerId === this.drag?.id) this.cancel();
    });
    window.addEventListener('blur', () => this.cancel());
    node.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  /**
   * Draw a position without committing a preview.
   * @param {import('./rules.mjs').Board} position Position to display.
   * @param {{legal?:import('./rules.mjs').Move[],selected?:number|null,last?:import('./rules.mjs').Move|null,marks?:number[],danger?:number|null}} [options] Legal targets and highlights.
   * @returns {void}
   */
  draw(position, { legal = [], selected = null, last, marks = [], danger = null } = {}) {
    const checks = [Color.WHITE, Color.BLACK].filter((color) => check(position, color));
    const previous = new Set([last?.from, last?.to]);
    const dragging = this.drag?.ghost ? this.drag.from : null;
    const selectable = new Set(legal.map((move) => move.from));
    const targets = new Set(legal.filter((move) => move.from === selected).map((move) => move.to));
    this.squares.forEach((square, i) => {
      const piece = position[i];
      const movable = selectable.has(i);
      const target = targets.has(i);
      const checked = piece?.toUpperCase() === Role.KING && checks.includes(side(piece));
      const flags = {
        movable,
        target,
        checked,
        selected: i === selected,
        capture: Boolean(piece),
        last: previous.has(i),
        marked: marks.includes(i),
        danger: danger === i,
        dragging: dragging === i,
      };
      square.className = squareClasses(i, flags);
      square.setAttribute('aria-label', squareLabel(i, piece, flags));
      square.tabIndex = movable || target ? 0 : -1;
      // Keep the existing piece image when only its highlights change.
      const image = square.querySelector('img:not(.leaving)');
      if (image instanceof HTMLImageElement && image.dataset.piece === piece) return;
      image?.remove();
      if (piece) square.prepend(pieceImage(piece));
    });
  }

  /**
   * @param {PointerEvent} event Initial press on a movable piece.
   * @returns {void}
   */
  begin(event) {
    if (!event.isPrimary || event.button !== 0) return;
    this.suppressClick = false;
    const square = event.target instanceof Element && event.target.closest('.movable');
    if (!(square instanceof HTMLElement)) return;
    // Capture on the button so a short tap still activates that square.
    square.setPointerCapture(event.pointerId);
    this.drag = {
      source: square,
      id: event.pointerId,
      from: Number(square.dataset.square),
      x: event.clientX,
      y: event.clientY,
      ghost: null,
    };
  }

  /**
   * @param {PointerEvent} event Pointer movement while pressed.
   * @returns {void}
   */
  move(event) {
    const drag = this.drag;
    if (drag?.id !== event.pointerId) return;
    if (!(event.buttons & 1)) return this.cancel();
    if (!drag.ghost) {
      // Allow slight finger movement without starting a drag.
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < dragThresholdPx) return;
      const square = this.squares[drag.from];
      const image = square.querySelector('img:not(.leaving)');
      if (!image) return this.cancel();
      drag.ghost = /** @type {HTMLImageElement} */ (image.cloneNode());
      drag.ghost.className = 'drag';
      drag.ghost.style.width = square.clientWidth * dragPieceScale + 'px';
      document.body.append(drag.ghost);

      this.suppressClick = true;
      this.actions.pick(drag.from);
    }
    drag.ghost.style.left = event.clientX + 'px';
    drag.ghost.style.top = event.clientY + 'px';
  }

  /**
   * @param {PointerEvent} event Release over a target or outside the board.
   * @returns {void}
   */
  end(event) {
    if (event.pointerId !== this.drag?.id) return;
    const { ghost, from } = this.drag;
    this.cancel();
    if (!ghost) return;
    const square = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-square]');
    this.actions.drop(from, square instanceof HTMLElement ? Number(square.dataset.square) : null);
  }

  /**
   * Release pointer capture even when changing screens.
   * @returns {void}
   */
  cancel() {
    if (!this.drag) return;
    const { ghost, id, from, source } = this.drag;
    this.drag = null;
    ghost?.remove();
    this.squares[from].classList.remove('dragging');
    if (source.hasPointerCapture(id)) source.releasePointerCapture(id);
  }
}

/** @typedef {{movable:boolean,target:boolean,checked:boolean,selected:boolean,capture:boolean,last:boolean,marked:boolean,danger:boolean,dragging:boolean}} SquareFlags */
/** @param {number} index Square index.
 * @param {SquareFlags} flags Visual states. */
function squareClasses(index, flags) {
  const classes = ['square'];
  if (index % 2) classes.push('dark');
  for (const name of /** @type {const} */ (['movable', 'selected', 'last', 'checked', 'dragging']))
    if (flags[name]) classes.push(name);
  if (flags.target) classes.push('legal', flags.capture ? 'capture' : 'free');
  if (flags.marked) classes.push('target');
  if (flags.danger) classes.push('warn');
  return classes.join(' ');
}
/** @param {number} index Square index.
 * @param {string|null} piece Piece occupying the square.
 * @param {SquareFlags} flags State used for the accessible label. */
function squareLabel(index, piece, flags) {
  const parts = [coord(index), piece ? label(piece) : 'leer'];
  if (flags.target) parts.push(piece ? 'schlagen' : 'mögliches Ziel');
  if (flags.checked) parts.push('Schach');
  if (flags.selected) parts.push('ausgewählt');
  return parts.join(', ');
}
