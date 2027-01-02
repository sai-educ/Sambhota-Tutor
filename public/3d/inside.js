// Sambhota Tutor - "Inside a letter": takes one letter apart to show what the app knows about it.
//
// Nothing here is an imitation. The strokes, the pen's path and the check points are the ones the
// practice page uses, and the sample writing is checked by the same code.

import { createStage, glide, prefersStillness } from './stage.js';
import { COLORS, createLetter, createLine, disposeTree, toScene } from './letter.js';
import { Color, Group, InstancedMesh, Matrix4, MeshStandardMaterial, SphereGeometry } from '../vendor/three.min.js';

const FRAME = { width: 0.98, height: 1.02 };
const WRITING_TIME_S = 4.5;
const STEP_SPEED = 5;               // from one step to the next; higher is quicker
const POINT_RADIUS = 0.0095;
const WRITING_RADIUS = 0.011;
const WRITING_Z = 0.15;

/** What each step shows. `spread`, `glass`, `numbers` and `checks` go from 0 (off) to 1 (on). */
const VIEWS = {
    whole: { spread: 0, glass: 0, numbers: 0, checks: 0, turn: -0.42, tilt: 0.06 },
    strokes: { spread: 1, glass: 0, numbers: 1, checks: 0, turn: -0.78, tilt: 0.16 },
    path: { spread: 0, glass: 1, numbers: 1, checks: 0, turn: -0.3, tilt: 0.05 },
    check: { spread: 0, glass: 1, numbers: 0, checks: 1, turn: 0.55, tilt: 0.12 }
};

/** The sample writing in front of the letter, and the letter's check points changing colour. */
function createCheck(glyph) {
    const sample = writeSample(glyph.paths);
    const { points, coverage } = checkWritingSample(glyph.model, sample);
    const group = new Group();
    const lines = sample.map(stroke => createLine(stroke, { color: COLORS.ink, radius: WRITING_RADIUS, z: WRITING_Z }));
    const lengths = sample.map(pathLength);
    const total = lengths.reduce((a, b) => a + b, 0);
    const dots = new InstancedMesh(new SphereGeometry(POINT_RADIUS, 12, 8), new MeshStandardMaterial({ roughness: 0.45 }), points.length);
    points.forEach((point, i) => dots.setMatrixAt(i, new Matrix4().setPosition(toScene(point))));
    group.add(dots, ...lines.map(({ line }) => line));

    const colors = Object.fromEntries(['waiting', 'good', 'missed'].map(name => [name, new Color(COLORS[name])]));
    /** Show the check after a share of the writing (0..1). */
    const draw = progress => {
        let written = progress * total;
        lines.forEach(({ draw: drawLine }, i) => {
            drawLine(Math.min(Math.max(written / lengths[i], 0), 1));
            written -= lengths[i];
        });
        points.forEach(({ coveredAt }, i) => {
            const isMissed = progress >= 1 && coveredAt === Infinity;
            dots.setColorAt(i, coveredAt <= progress ? colors.good : colors[isMissed ? 'missed' : 'waiting']);
        });
        dots.instanceColor.needsUpdate = true;
    };
    return { group, draw, coverage };
}

/**
 * @param {HTMLElement} host
 * @param {(facts:{char:string, strokes:number, checkPoints:number, coverage:number}) => void} onFacts told
 *        about every letter that is shown, if its strokes are known
 * @returns {{show:(char:string) => void, view:(name:string) => void}}
 */
export function createInside(host, onFacts) {
    const stage = createStage(host, { view: FRAME, home: VIEWS.whole });
    const now = { ...VIEWS.whole };
    let target = { ...VIEWS.whole };
    let letter = null;
    let check = null;
    let glyph = null;
    let progress = 0;           // of the writing in the current step
    let shown = 'whole';

    const apply = () => {
        letter.setSpread(now.spread);
        letter.setGlass(now.glass, now.checks < 0.5);
        letter.setNumbers(now.numbers);
        check.group.visible = now.checks > 0.5;
    };
    const writeStep = seconds => {
        const isWriting = (shown === 'path' || shown === 'check') && progress < 1;
        if (!isWriting) return false;
        progress = prefersStillness() ? 1 : Math.min(progress + seconds / WRITING_TIME_S, 1);
        if (shown === 'check') check.draw(progress);
        else if (letter.hasOrder) letter.write(sharesAt(glyph.paths, progress));
        return true;
    };
    stage.onTick(seconds => {
        if (!letter) return false;
        const keys = ['spread', 'glass', 'numbers', 'checks'];
        keys.forEach(key => { now[key] = glide(now[key], target[key], seconds, STEP_SPEED); });
        apply();
        return writeStep(seconds) || keys.some(key => now[key] !== target[key]);
    });

    /** Begin the current step again, with the letter as it is before any writing. */
    const restart = () => {
        if (!letter) return;
        progress = 0;
        letter.write(Array(letter.count).fill(1));
        check.draw(0);
        stage.invalidate();
    };
    const view = name => {
        if (name === shown) return;
        shown = name;
        target = { ...VIEWS[name] };
        stage.turnTo(VIEWS[name]);
        restart();
    };
    const show = char => {
        glyph = glyphFor({ char, isNumber: false });
        [letter, check].filter(Boolean).forEach(({ group }) => group.removeFromParent());
        letter?.dispose();
        if (check) disposeTree(check.group);
        letter = createLetter(char, glyph);
        check = glyph.paths ? createCheck(glyph) : { group: new Group(), draw: () => {}, coverage: 0 };
        stage.model.add(letter.group, check.group);
        stage.canvas.setAttribute('role', 'application');
        stage.canvas.setAttribute('aria-label', `The inside of ${char} in 3D. Turn it with the arrow keys.`);
        restart();
        if (letter.hasOrder) onFacts({ char, strokes: letter.count, checkPoints: glyph.model.count, coverage: check.coverage });
    };
    return { show, view };
}

/** How much of each stroke is written after a share of the whole letter's length. */
function sharesAt(paths, progress) {
    const lengths = paths.map(pathLength);
    let written = progress * lengths.reduce((a, b) => a + b, 0);
    return lengths.map(length => {
        const share = Math.min(Math.max(written / length, 0), 1);
        written -= length;
        return share;
    });
}
