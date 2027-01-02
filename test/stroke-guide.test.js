const test = require('node:test');
const assert = require('node:assert/strict');
const { STROKE_PATHS } = require('../public/stroke-paths.js');
const {
    buildStrokes, pathLength, pathBetween, startGuide, applyStroke, nextStroke, isFinished,
    guideStars, describeMove, strokeMessage
} = require('../public/stroke-guide.js');
const { strokesOf, seededRandom, handwrite } = require('./helpers/letters.js');
const { line } = require('./helpers/shapes.js');

const CHARACTERS = Object.keys(STROKE_PATHS);
const WOBBLE = 0.05;
const reversed = path => [...path].reverse();
const write = (strokes, inks) => inks.reduce((guide, ink) => applyStroke(guide, strokes, ink).guide, startGuide(strokes));

test('buildStrokes places font units on the canvas and keeps sharp corners', () => {
    const layout = { x: 0.1, y: 0.9, fontPx: 1 };
    const [stroke] = buildStrokes([[[0, -500], [0, 0], [500, 0]]], layout);
    assert.deepEqual(stroke[0], { x: 0.1, y: 0.4 });
    assert.ok(Math.abs(pathLength(stroke) - 1) < 0.01, 'a right angle is not rounded off');
    assert.ok(stroke.every(p => p.x >= 0.1 - 1e-9 && p.y <= 0.9 + 1e-9), 'and the path does not overshoot it');
});

test('pathBetween returns evenly spaced points of part of a path', () => {
    const points = pathBetween(line(0, 0, 1, 0), 0.25, 0.75, 3);
    assert.deepEqual(points.map(p => Math.round(p.x * 1000) / 1000), [0.25, 0.5, 0.75]);
});

test('unsteady but correct writing is accepted for every character', () => {
    const random = seededRandom(7);
    for (const char of CHARACTERS) {
        const strokes = strokesOf(char);
        for (let attempt = 0; attempt < 20; attempt++) {
            const guide = write(strokes, strokes.map(path => handwrite(path, random, WOBBLE)));
            assert.ok(isFinished(guide), `${char}: stopped at stroke ${nextStroke(guide) + 1}`);
            assert.equal(guide.totalMisses, 0, `${char}: counted a mistake`);
        }
    }
});

test('a stroke written in the wrong direction is recognised for every character', () => {
    for (const char of CHARACTERS) {
        const strokes = strokesOf(char);
        strokes.forEach((path, i) => {
            const before = write(strokes, strokes.slice(0, i));
            const { verdict, guide } = applyStroke(before, strokes, reversed(path));
            assert.equal(verdict, 'backwards', `${char}: stroke ${i + 1}`);
            assert.equal(guide.totalMisses, 1);
            assert.equal(nextStroke(guide), i, 'the learner tries the same stroke again');
        });
    }
});

test('a correct stroke out of order is kept, and the skipped one is still asked for', () => {
    const strokes = strokesOf('ཀ');
    const afterHead = write(strokes, [strokes[0]]);
    const { guide, verdict, accepted } = applyStroke(afterHead, strokes, strokes[3]);
    assert.equal(verdict, 'otherOrder');
    assert.deepEqual(accepted, [3]);
    assert.equal(guide.totalMisses, 0, 'teachers differ, so this is not a mistake');
    assert.equal(nextStroke(guide), 1);
    assert.ok(isFinished(write(strokes, [strokes[0], strokes[3], strokes[1], strokes[2]])));
});

test('lifting the pen halfway is fine: the rest of the stroke can follow', () => {
    const strokes = strokesOf('ང');
    const curve = strokes[1];
    const half = pathLength(curve) / 2;
    const afterHead = write(strokes, [strokes[0]]);
    const first = applyStroke(afterHead, strokes, pathBetween(curve, 0, half, 30));
    assert.equal(first.verdict, 'partial');
    assert.equal(nextStroke(first.guide), 1);
    assert.ok(Math.abs(first.guide.partial - half) < 0.06, `continued from ${first.guide.partial}, not ${half}`);
    const second = applyStroke(first.guide, strokes, pathBetween(curve, half, pathLength(curve), 30));
    assert.equal(second.verdict, 'done');
    assert.ok(isFinished(second.guide));
    assert.equal(second.guide.totalMisses, 0);
});

test('any stroke of any character can be written in two parts, wherever the pen is lifted', () => {
    const failures = [];
    for (const char of CHARACTERS) {
        const strokes = strokesOf(char);
        for (const share of [0.5, 0.7, 0.85]) {
            const parts = strokes.flatMap(path => {
                const length = pathLength(path);
                return [pathBetween(path, 0, length * share, 30), pathBetween(path, length * share, length, 30)];
            });
            const guide = write(strokes, parts);
            if (!isFinished(guide) || guide.totalMisses > 0) failures.push(`${char} at ${share}`);
        }
    }
    assert.deepEqual(failures, []);
});

test('finishing off a stroke that already counted changes nothing', () => {
    const strokes = strokesOf('ཀ');
    const head = strokes[0];
    const length = pathLength(head);
    const before = write(strokes, [pathBetween(head, 0, length * 0.85, 30)]);
    assert.equal(nextStroke(before), 1, 'close enough to count as done');
    const { guide, verdict } = applyStroke(before, strokes, pathBetween(head, length * 0.85, length, 30));
    assert.equal(verdict, 'extra');
    assert.equal(guide, before);
});

test('after a good start, writing the whole stroke again from its beginning is fine too', () => {
    const strokes = strokesOf('ང');
    const started = write(strokes, [strokes[0], pathBetween(strokes[1], 0, pathLength(strokes[1]) / 2, 30)]);
    assert.ok(started.partial > 0);
    const { guide, verdict } = applyStroke(started, strokes, strokes[1]);
    assert.equal(verdict, 'done');
    assert.equal(guide.totalMisses, 0);
});

test('two strokes joined without lifting the pen count as both', () => {
    const strokes = strokesOf('ཆ');
    const afterHead = write(strokes, [strokes[0]]);
    const { verdict, accepted, guide } = applyStroke(afterHead, strokes, [...strokes[1], ...strokes[2]]);
    assert.equal(verdict, 'done');
    assert.deepEqual(accepted, [1, 2]);
    assert.ok(isFinished(guide));
});

test('ink in the wrong place is not accepted, and a tap is ignored', () => {
    const strokes = strokesOf('ང');
    const guide = startGuide(strokes);
    const off = applyStroke(guide, strokes, line(0.2, 0.95, 0.8, 0.95));
    assert.equal(off.verdict, 'off');
    assert.equal(off.guide.misses, 1);
    const tap = applyStroke(guide, strokes, line(0.5, 0.5, 0.505, 0.5));
    assert.equal(tap.verdict, 'tooShort');
    assert.equal(tap.guide, guide);
});

test('misses on one stroke reset once it is written, but still count for the stars', () => {
    const strokes = strokesOf('ང');
    const guide = write(strokes, [reversed(strokes[0]), strokes[0]]);
    assert.equal(guide.misses, 0);
    assert.equal(guide.totalMisses, 1);
});

test('applyStroke does not change the guide it is given', () => {
    const strokes = strokesOf('ཀ');
    const guide = Object.freeze({ ...startGuide(strokes), done: Object.freeze([false, false, false, false]) });
    applyStroke(guide, strokes, strokes[0]);
    assert.deepEqual(guide.done, [false, false, false, false]);
});

test('guideStars rewards a clean first try and never goes below one star', () => {
    const stars = totalMisses => guideStars({ totalMisses });
    assert.deepEqual([0, 1, 2, 3, 50].map(stars), [3, 2, 2, 1, 1]);
});

test('describeMove names straight strokes and points to the arrow for the rest', () => {
    const ka = strokesOf('ཀ');
    assert.equal(describeMove(ka[0]), 'from left to right');
    assert.equal(describeMove(ka[3]), 'from top to bottom');
    assert.equal(describeMove(strokesOf('ཆ')[1]), 'along the arrow');
});

test('strokeMessage tells the learner what happened and what to write next', () => {
    const strokes = strokesOf('ཀ');
    const say = (verdict, guide) => strokeMessage({ verdict, guide, strokes });
    const start = startGuide(strokes);
    assert.match(say(null, start), /^Stroke 1 of 4: start at the dot and go from left to right\.$/);
    assert.match(say('done', write(strokes, [strokes[0]])), /Stroke 2 of 4/);
    assert.match(say('backwards', start), /other way/);
    assert.match(say('partial', start), /carry on/i);
    assert.match(say('otherOrder', start), /stroke 1 usually comes first/i);
    assert.match(say('off', start), /start at the dot/i);
});
