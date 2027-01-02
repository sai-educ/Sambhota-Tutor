const test = require('node:test');
const assert = require('node:assert/strict');
const { buildGlyphModel } = require('../public/glyph-geometry.js');
const { matchShape, findBetterMatch, hasShapeOf } = require('../public/shape-match.js');
const { SAMPLE_SPACING, assessTrace, sampleStrokes, scoreTrace } = require('../public/trace-core.js');
const { SHAPE_SIZE, maskOf, line, LETTER, LETTER_STROKES } = require('./helpers/shapes.js');

const letter = buildGlyphModel(maskOf(LETTER), SHAPE_SIZE);
// The same letter with a second stem, as Tibetan letters often differ by one stroke.
const TWO_STEMS = [...LETTER, [0.32, 0.3, 0.38, 0.75]];
const twoStems = buildGlyphModel(maskOf(TWO_STEMS), SHAPE_SIZE);
const TWO_STEM_STROKES = [...LETTER_STROKES, line(0.35, 0.33, 0.35, 0.74)];

const samplesOf = strokes => sampleStrokes(strokes, SAMPLE_SPACING);

/** The same strokes, resized around the top-left corner and moved. */
function moved(strokes, scale, dx, dy) {
    return strokes.map(stroke => stroke.map(p => ({ x: p.x * scale + dx, y: p.y * scale + dy })));
}

test('writing that is smaller and off to one side is laid over the letter', () => {
    const written = moved(LETTER_STROKES, 0.75, 0.02, 0.2);
    assert.ok(scoreTrace(assessTrace(letter, written)).stars < 3, 'does not line up as written');
    const { fit, gap } = matchShape(samplesOf(written), letter);
    assert.equal(scoreTrace(assessTrace(letter, written, fit)).rating, 'excellent');
    assert.ok(gap < 0.03, `gap was ${gap}`);
});

test('the gap is larger for a different shape', () => {
    const own = matchShape(samplesOf(LETTER_STROKES), letter).gap;
    const other = matchShape(samplesOf(LETTER_STROKES), twoStems).gap;
    assert.ok(other > own * 2, `${other} should be well above ${own}`);
});

test('writing a different character is recognised, in either direction', () => {
    const wroteTwo = samplesOf(moved(TWO_STEM_STROKES, 0.9, 0.05, 0.05));
    const askedForOne = matchShape(wroteTwo, letter).gap;
    assert.equal(findBetterMatch(wroteTwo, askedForOne, [{ item: 'two stems', model: twoStems }]), 'two stems');

    const wroteOne = samplesOf(LETTER_STROKES);
    const askedForTwo = matchShape(wroteOne, twoStems).gap;
    assert.equal(findBetterMatch(wroteOne, askedForTwo, [{ item: 'one stem', model: letter }]), 'one stem');
});

test('writing the asked-for character is never called another one', () => {
    const written = samplesOf(moved(LETTER_STROKES, 1.2, -0.1, -0.05));
    const { gap } = matchShape(written, letter);
    assert.equal(findBetterMatch(written, gap, [{ item: 'two stems', model: twoStems }]), null);
});

test('a scribble that looks like nothing is not named as a character', () => {
    const scribble = samplesOf(Array.from({ length: 12 }, (_, i) => line(0.1, 0.1 + i * 0.07, 0.9, 0.13 + i * 0.07)));
    assert.equal(findBetterMatch(scribble, 1, [{ item: 'letter', model: letter }]), null);
});

test('a single dot does not break matching', () => {
    const { fit, gap } = matchShape([{ x: 0.5, y: 0.5 }], letter);
    assert.ok(Number.isFinite(gap) && Number.isFinite(fit.scale) && Number.isFinite(fit.dx));
});

test('hasShapeOf accepts writing and going over it again, but not a scribble over the letter', () => {
    const model = buildGlyphModel(maskOf(LETTER), SHAPE_SIZE);
    const judge = strokes => {
        const samples = sampleStrokes(strokes, SAMPLE_SPACING);
        const { fit, gap } = matchShape(samples, model);
        return hasShapeOf({ gap, inkLength: samples.length * SAMPLE_SPACING * fit.scale, letterLength: model.length });
    };
    const zigzag = Array.from({ length: 9 }, (_, i) => [0.3, 0.3 + i * 0.05, 0.7, 0.325 + i * 0.05]);
    assert.ok(judge(LETTER_STROKES));
    assert.ok(judge([...LETTER_STROKES, ...LETTER_STROKES]), 'writing over it twice');
    assert.ok(!judge(zigzag.map(ends => line(...ends))), 'a zigzag that fills the box');
});
