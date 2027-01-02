// Sambhota Tutor - a 3D letter that is written stroke by stroke and can then be turned by hand.
// Used at the top of the home page and on the page of every letter.

import { createStage, prefersStillness } from './stage.js';
import { createLetter } from './letter.js';

const HOME_POSE = { turn: 0, tilt: 0 };      // from the front, the way it is written
const FRAME = { width: 0.94, height: 1.06 };

/**
 * @param {HTMLElement} host
 * @param {{onStroke?:(stroke:number, count:number) => void}} options `onStroke` is told which
 *        stroke is being written, or 0 once the letter is complete. `count` is 0 if the strokes of
 *        the letter are not known
 */
export function createWriter(host, { onStroke = () => {} } = {}) {
    const stage = createStage(host, { view: FRAME, home: HOME_POSE });
    let letter = null;
    let paths = null;
    let stopWriting = () => {};

    const finish = () => {
        letter.write(Array(letter.count).fill(1));
        onStroke(0, letter.hasOrder ? letter.count : 0);
        stage.invalidate();
    };
    const replay = () => {
        stopWriting();
        if (!letter?.hasOrder) return;
        letter.write(Array(letter.count).fill(0));
        stopWriting = playStrokes(paths, paths.map((_, i) => i), written => {
            letter.write(paths.map((_, i) => written[i]?.share ?? 0));
            onStroke(Math.max(written.length, 1), letter.count);   // the first frame has no ink yet
            stage.invalidate();
        }, finish);
    };
    const show = char => {
        stopWriting();
        const glyph = glyphFor({ char, isNumber: false });
        letter?.group.removeFromParent();
        letter?.dispose();
        letter = createLetter(char, glyph);
        paths = glyph.paths;
        stage.model.add(letter.group);
        stage.canvas.setAttribute('role', 'application');
        stage.canvas.setAttribute('aria-label', `${char} in 3D. Turn it with the arrow keys.`);
        stage.turnTo(HOME_POSE);
        if (letter.hasOrder && !prefersStillness()) replay();
        else finish();
        return { hasOrder: letter.hasOrder };
    };
    return { show, replay };
}
