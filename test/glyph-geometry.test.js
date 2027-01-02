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

test('the line of a slanted head does not run out into its corners', () => {
    // A short flat head cut off at a slant, like the ones on top of most letters.
    const head = Uint8Array.from({ length: SHAPE_SIZE * SHAPE_SIZE }, (_, i) => {
        const x = (i % SHAPE_SIZE + 0.5) / SHAPE_SIZE;
        const y = (Math.floor(i / SHAPE_SIZE) + 0.5) / SHAPE_SIZE;
        const slant = (0.55 - y) * 0.6;
        return y >= 0.45 && y <= 0.55 && x >= 0.3 + slant && x <= 0.6 + slant ? 1 : 0;
    });
    const model = buildGlyphModel(head, SHAPE_SIZE);
    assert.ok(model.count > 10, 'the head itself is still there');
    model.radius.forEach((radius, i) => assert.ok(radius > 0.025,
        `centreline reaches a corner at ${model.x[i].toFixed(2)}, ${model.y[i].toFixed(2)}`));
});

test('a thin tapering tail keeps its full length', () => {
    // 0.2 wide at the top, narrowing to almost nothing at the bottom.
    const tail = Uint8Array.from({ length: SHAPE_SIZE * SHAPE_SIZE }, (_, i) => {
        const x = (i % SHAPE_SIZE + 0.5) / SHAPE_SIZE;
        const y = (Math.floor(i / SHAPE_SIZE) + 0.5) / SHAPE_SIZE;
        const isHead = y >= 0.1 && y <= 0.2 && x >= 0.2 && x <= 0.8;
        return isHead || (y > 0.2 && y <= 0.9 && Math.abs(x - 0.5) <= 0.06 * (1 - (y - 0.2) / 0.75)) ? 1 : 0;
    });
    assert.ok(buildGlyphModel(tail, SHAPE_SIZE).bounds.bottom > 0.85);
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
