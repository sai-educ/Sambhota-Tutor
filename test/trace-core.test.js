const test = require('node:test');
const assert = require('node:assert/strict');
const { scoreTrace, feedbackFor, layoutGlyph, sampleStrokes, REF_FONT_PX, SAMPLE_SPACING_PX } = require('../public/trace-core.js');

test('scoreTrace rates an empty or tiny trace as empty', () => {
    const result = scoreTrace({ glyphPixels: 1000, coveredGlyphPixels: 0, inkSamples: 3, inkSamplesOnGlyph: 3 });
    assert.equal(result.rating, 'empty');
    assert.equal(result.stars, 0);
});

test('scoreTrace rates a full, accurate trace as excellent', () => {
    const result = scoreTrace({ glyphPixels: 1000, coveredGlyphPixels: 900, inkSamples: 200, inkSamplesOnGlyph: 190 });
    assert.equal(result.rating, 'excellent');
    assert.equal(result.stars, 3);
    assert.equal(result.coverage, 0.9);
    assert.equal(result.accuracy, 0.95);
});

test('scoreTrace rates a partial trace as good', () => {
    const result = scoreTrace({ glyphPixels: 1000, coveredGlyphPixels: 700, inkSamples: 100, inkSamplesOnGlyph: 80 });
    assert.equal(result.rating, 'good');
    assert.equal(result.stars, 2);
});

test('scoreTrace does not rate tracing only part of the letter as excellent', () => {
    const result = scoreTrace({ glyphPixels: 1000, coveredGlyphPixels: 800, inkSamples: 100, inkSamplesOnGlyph: 100 });
    assert.equal(result.rating, 'good');
});

test('scoreTrace does not reward scribbling all over the canvas', () => {
    const result = scoreTrace({ glyphPixels: 1000, coveredGlyphPixels: 950, inkSamples: 400, inkSamplesOnGlyph: 120 });
    assert.equal(result.rating, 'keep-practicing');
    assert.equal(result.stars, 1);
});

test('scoreTrace handles a glyph with no pixels without dividing by zero', () => {
    const result = scoreTrace({ glyphPixels: 0, coveredGlyphPixels: 0, inkSamples: 50, inkSamplesOnGlyph: 0 });
    assert.equal(result.coverage, 0);
    assert.equal(result.rating, 'keep-practicing');
});

test('feedbackFor gives a specific tip for low coverage and for low accuracy', () => {
    const lowCoverage = feedbackFor({ rating: 'keep-practicing', coverage: 0.2, accuracy: 0.95 });
    const lowAccuracy = feedbackFor({ rating: 'keep-practicing', coverage: 0.9, accuracy: 0.4 });
    assert.match(lowCoverage, /whole letter/i);
    assert.match(lowAccuracy, /inside/i);
    assert.match(feedbackFor({ rating: 'empty' }), /trace/i);
});

test('layoutGlyph puts the reference body between the head and base lines', () => {
    const ref = { left: 0, right: 50, ascent: 60, descent: 0 };
    const layout = layoutGlyph(ref, ref, 400, { headRatio: 0.3, bodyRatio: 0.45, maxWidthRatio: 0.8 });
    assert.equal(layout.headY, 120);
    assert.equal(layout.baseY, 300);
    const scale = layout.fontPx / REF_FONT_PX;
    assert.equal(layout.y - ref.ascent * scale, layout.headY);
    // centred horizontally
    const left = layout.x - ref.left * scale;
    const right = layout.x + ref.right * scale;
    assert.ok(Math.abs((left + right) / 2 - 200) < 1e-9);
});

test('layoutGlyph shrinks a glyph that would be wider than allowed', () => {
    const ref = { left: 0, right: 50, ascent: 60, descent: 0 };
    const wide = { left: 0, right: 300, ascent: 60, descent: 0 };
    const layout = layoutGlyph(wide, ref, 400, { headRatio: 0.3, bodyRatio: 0.45, maxWidthRatio: 0.8 });
    const scale = layout.fontPx / REF_FONT_PX;
    assert.ok(wide.right * scale <= 400 * 0.8 + 1e-9);
});

// --- Ink sampling -------------------------------------------------------------

/** A horizontal stroke from x = 0 to x = length, split into `pieces` equal segments. */
function straightStroke(length, pieces) {
    return Array.from({ length: pieces + 1 }, (_, i) => ({ x: (length * i) / pieces, y: 0 }));
}

test('sampleStrokes places one sample every spacing along a straight stroke', () => {
    const samples = sampleStrokes([straightStroke(30, 1)], 3);
    assert.equal(samples.length, 11);
    samples.forEach((p, i) => assert.ok(Math.abs(p.x - i * 3) < 1e-9));
});

test('sampleStrokes keeps the same spacing when a stroke arrives as many tiny pointer moves', () => {
    // Slow drawing produces many sub-spacing segments; they must not be skipped.
    const coarse = sampleStrokes([straightStroke(30, 1)], 3);
    const fine = sampleStrokes([straightStroke(30, 60)], 3);
    assert.equal(fine.length, coarse.length);
    fine.forEach((p, i) => assert.ok(Math.abs(p.x - coarse[i].x) < 1e-9));
});

test('sampleStrokes starts every stroke with its first point and ignores empty strokes', () => {
    const dot = [{ x: 5, y: 5 }];
    const samples = sampleStrokes([dot, [], straightStroke(6, 2)], 3);
    assert.deepEqual(samples.map(p => p.x), [5, 0, 3, 6]);
});

test('the sampling spacing used for scoring is 3 pixels', () => {
    assert.equal(SAMPLE_SPACING_PX, 3);
});
