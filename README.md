# TiltChess

TiltChess is a static web app with 25 chess puzzles on a 5 × 5 board. White must force checkmate in two moves against every legal defense. The twist is that after moving a piece, you can tilt your phone to shift **all pieces one square** in the same direction. A piece at the edge can fall off, opening a line of attack or removing a defender.

The app uses the browser's **Device Orientation API** to detect the tilt. The interface is in German.

## Run the app

Serve the extracted project directory with any static web server. No build step or npm installation is required to play. For example, with Python 3, run this command from the directory containing `index.html`.

```sh
python -m http.server 8000
```

Open [localhost:8000](http://localhost:8000/) on the same computer. Opening `index.html` directly can prevent the browser from loading JavaScript modules.

**On a phone**, use an HTTPS site such as GitHub Pages. Publish the project with `index.html` at the site root. The app checks for a secure context before enabling tilt controls. A plain HTTP address on your local network will generally leave them unavailable.

## Try the tilt controls

1. From the home screen, choose **Spielanleitung → Tutorial starten**. Tap **Überspringen** once to reach **Kippen üben**.
2. Tap the phone icon, grant permission if prompted and hold the phone still for about half a second.
3. Tilt the phone to the right. In the preview, the white rook slides from d3 to e3 and the black knight falls off the board.
4. Return the phone to its resting position. The preview stays on screen until you confirm with **Rechts kippen** or change the selection.

In a puzzle, drag a white piece or tap its starting square and destination. After the move, confirm a tilt or choose **Ohne Kippen** to leave the pieces in place. Black replies automatically and never tilts. Both kings must stay on the board, and White's king must be safe before and after the shift.

If sensor access is unavailable, use the on-screen arrows or the keyboard arrow keys. The full rules and notation are under **Spielanleitung**.

## How tilt detection works

`js/phoneInput.mjs` handles permissions and listens for `deviceorientation` events. `js/sensors.mjs` converts those readings into directions relative to the phone's resting position.

- **Calibration.** At least three stable readings over 500 ms establish the reference orientation. Rotating the display or receiving no valid readings for more than 650 ms triggers recalibration on the next sample.
- **Direction.** With all three angles available, the filter projects the current screen normal onto the calibrated screen plane. This avoids abrupt changes in individual angles when the phone is nearly upright. If alpha remains unavailable, the filter falls back to beta and gamma, which are less reliable near vertical.
- **Gesture recognition.** A low-pass filter smooths small movements. A tilt must reach the selected threshold (15°, 20° or 30°) and stay within 35° of a cardinal direction. Stronger tilts require a shorter hold. The gap between sectors keeps diagonal movements from selecting a direction accidentally.

After a gesture, the filter blocks repeats of that direction. This lets the player switch directly to a different preview. Returning to neutral releases the lock. A sensor event alone can never commit a move.

## Code guide

| Area | Where to look |
| --- | --- |
| Rules and puzzle solutions | `js/rules.mjs` generates legal moves and simultaneous shifts. `js/solver.mjs` checks whether White can mate after every black reply. |
| Turn handling | `js/match.mjs` separates the piece move, tilt preview and confirmation. `js/game.mjs` coordinates player input and Black's reply. |
| Interface | `index.html` defines the screens. `js/board.mjs` handles board interaction. `css/responsive.css` adapts the layout to small screens, landscape mode and desktop displays. |
| Storage and offline play | `js/storage.mjs` saves preferences and progress locally. `sw.js` caches the app for offline play after the first successful installation. |

Moves and sensor readings stay on the device. The bundled DM Sans and Fraunces fonts include their SIL Open Font Licenses in `fonts/`.

## Development and testing

With Node.js 24, run `npm test` to execute the game and sensor tests without installing development dependencies. The suite checks all 25 puzzles and 44 legal replies to their key moves. Each puzzle must have exactly one winning first move and tilt choice, no mate in one, and a unique mating continuation after every defense.

For the full set of checks, run the following commands.

```sh
npm ci
npm run check
```

This runs linting, type checking, tests, JSDoc and formatting checks, verifies the offline manifest and builds the standalone HTML file. After editing app files, run `npm run format` and `npm run offline` before `npm run check`. Commit the updated `sw.js` with the changed files.

For browser tests, keep the local server running and use a second terminal.

```sh
python -m pip install playwright
python -m playwright install chromium
python tests/browser.py
```

The browser tests cover phone and desktop layouts, drag-and-drop and keyboard interactions, progress across tabs and offline reloads. They simulate sensor availability. Use the phone walkthrough above to check physical gestures.

## Use of AI

ChatGPT (Astra 6.3) assisted with the concept, interface design, puzzle creation, implementation, testing, refactoring and documentation. AI tools also helped create the chess pieces and app icon.
