const test = require('node:test');
const assert = require('node:assert/strict');
const { distanceTo, thinMask, buildGlyphModel, distanceOutside } = require('../public/glyph-geometry.js');
const { SHAPE_SIZE, maskOf, LETTER } = require('./helpers/shapes.js');

test('distanceTo matches a brute-force distance for every pixel', () => {
    const size = 24;
    const mask = maskOf([[0.2, 0.2, 0.4, 0.7], [0.6, 0.5, 0.65, 0.55]], size);
    const fast = distanceTo(mask, size, 1);
    for (let i = 0; i < mask.length; i++) {
        let best = Infinity;
        for (let j = 0; j < mask.length; j++) {
            if (mask[j]) best = Math.min(best, Math.hypot(i % size - j % size, Math.floor(i / size) - Math.floor(j / size)));
        }
        assert.ok(Math.abs(fast[i] - best) < 1e-4, `pixel ${i}: ${fast[i]} should be ${best}`);
    }
});

test('thinMask reduces a thick bar to a line along its middle', () => {
    const thin = thinMask(maskOf([[0.2, 0.4, 0.8, 0.6]]), SHAPE_SIZE);
    const middleColumn = Array.from({ length: SHAPE_SIZE }, (_, y) => thin[y * SHAPE_SIZE + SHAPE_SIZE / 2]);
    assert.equal(middleColumn.reduce((a, b) => a + b, 0), 1);
    assert.ok(Math.abs(middleColumn.indexOf(1) / SHAPE_SIZE - 0.5) < 0.02);
});

test('thinMask keeps a ring closed', () => {
    const outer = maskOf([[0.2, 0.2, 0.8, 0.8]]);
    const hole = maskOf([[0.4, 0.4, 0.6, 0.6]]);
    const thin = thinMask(outer.map((v, i) => (hole[i] ? 0 : v)), SHAPE_SIZE);
    const row = SHAPE_SIZE / 2;
    const crossings = [...thin.slice(row * SHAPE_SIZE, (row + 1) * SHAPE_SIZE)].filter(Boolean).length;
    assert.equal(crossings, 2);
});

test('buildGlyphModel follows the middle of each stroke and knows its half-width', () => {
    const model = buildGlyphModel(maskOf([[0.2, 0.4, 0.8, 0.6]]), SHAPE_SIZE);
    assert.ok(model.count > 40);
    assert.ok(Math.abs(model.medianRadius - 0.1) < 0.01);
    // Corner forks are pruned, so every point stays on the middle line.
    model.y.forEach(y => assert.ok(Math.abs(y - 0.5) < 0.02, `centreline strays to ${y}`));
});

test('buildGlyphModel reports the extent of the letter', () => {
    const { bounds } = buildGlyphModel(maskOf(LETTER), SHAPE_SIZE);
    assert.ok(bounds.left > 0.29 && bounds.left < 0.36);
    assert.ok(bounds.right > 0.6 && bounds.right < 0.71);
    assert.ok(bounds.top > 0.3 && bounds.top < 0.36);
    assert.ok(bounds.bottom > 0.68 && bounds.bottom < 0.76);
});

test('buildGlyphModel does not change the mask it is given', () => {
    const mask = maskOf(LETTER);
    const before = Uint8Array.from(mask);
    buildGlyphModel(mask, SHAPE_SIZE);
    assert.deepEqual(mask, before);
});

test('buildGlyphModel copes with an empty picture', () => {
    const model = buildGlyphModel(new Uint8Array(SHAPE_SIZE * SHAPE_SIZE), SHAPE_SIZE);
    assert.equal(model.count, 0);
    assert.equal(model.medianRadius, 0);
});

test('distanceOutside is 0 on the letter, grows away from it, and is infinite off the canvas', () => {
    const model = buildGlyphModel(maskOf([[0.4, 0.4, 0.6, 0.6]]), SHAPE_SIZE);
    assert.equal(distanceOutside(model, 0.5, 0.5), 0);
    assert.ok(Math.abs(distanceOutside(model, 0.8, 0.5) - 0.2) < 0.02);
    assert.equal(distanceOutside(model, 1.2, 0.5), Infinity);
    assert.equal(distanceOutside(model, -0.01, 0.5), Infinity);
});
