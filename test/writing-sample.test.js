const test = require('node:test');
const assert = require('node:assert/strict');
const { writeSample, checkWritingSample } = require('../public/writing-sample.js');
const { buildGlyphModel } = require('../public/glyph-geometry.js');
const { assessTrace } = require('../public/trace-core.js');
const { SHAPE_SIZE, maskOf, LETTER, LETTER_STROKES } = require('./helpers/shapes.js');

const model = buildGlyphModel(maskOf(LETTER), SHAPE_SIZE);

test('the sample is a little unsteady and stops before the last stroke is finished', () => {
    const sample = writeSample(LETTER_STROKES);
    assert.equal(sample.length, LETTER_STROKES.length);
    assert.notDeepEqual(sample[0][10], LETTER_STROKES[0][10]);
    sample.flat().forEach(p => assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y)));
    assert.ok(sample[1].length < LETTER_STROKES[1].length);
    assert.equal(sample[0].length, LETTER_STROKES[0].length);
});

test('check points turn covered in the order the pen reaches them', () => {
    const { points } = checkWritingSample(model, writeSample(LETTER_STROKES));
    const at = (x, y) => points.reduce((best, p) =>
        (Math.hypot(p.x - x, p.y - y) < Math.hypot(best.x - x, best.y - y) ? p : best));
    assert.ok(at(0.35, 0.33).coveredAt < at(0.6, 0.33).coveredAt);
    assert.ok(at(0.6, 0.33).coveredAt < at(0.65, 0.45).coveredAt);
    assert.equal(at(0.65, 0.74).coveredAt, Infinity, 'the part left out is never covered');
});

test('the result is the one the practice page would give', () => {
    const sample = writeSample(LETTER_STROKES);
    const { coverage } = checkWritingSample(model, sample);
    assert.equal(coverage, assessTrace(model, sample).coverage);
    assert.ok(coverage > 0.6 && coverage < 0.95, `coverage ${coverage}`);
});

test('check points are spaced out so that each can be seen', () => {
    const { points } = checkWritingSample(model, writeSample(LETTER_STROKES));
    assert.ok(points.length > 20 && points.length < model.count);
    points.forEach((p, i) => points.slice(i + 1).forEach(q =>
        assert.ok(Math.hypot(p.x - q.x, p.y - q.y) >= 0.0179)));
});
