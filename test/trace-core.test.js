const test = require('node:test');
const assert = require('node:assert/strict');
const { buildGlyphModel } = require('../public/glyph-geometry.js');
const {
    REF_FONT_PX, SAMPLE_SPACING, scoreTrace, feedbackFor, layoutGlyph, sampleStrokes,
    markCovered, assessTrace, describeMissedPart
} = require('../public/trace-core.js');
const { SHAPE_SIZE, maskOf, line, LETTER, LETTER_STROKES } = require('./helpers/shapes.js');

const model = buildGlyphModel(maskOf(LETTER), SHAPE_SIZE);
const assessAndScore = strokes => scoreTrace(assessTrace(model, strokes));

// --- Rating -------------------------------------------------------------------

test('scoreTrace rates an empty or tiny trace as empty', () => {
    const result = scoreTrace({ coverage: 0.1, accuracy: 1, inkSamples: 3 });
    assert.equal(result.rating, 'empty');
    assert.equal(result.stars, 0);
});

test('scoreTrace needs both coverage and accuracy for each rating', () => {
    const stars = (coverage, accuracy) => scoreTrace({ coverage, accuracy, inkSamples: 200 }).stars;
    assert.equal(stars(0.9, 0.95), 3);
    assert.equal(stars(0.8, 1), 2);
    assert.equal(stars(1, 0.8), 2);
    assert.equal(stars(0.5, 1), 1);
    assert.equal(stars(1, 0.5), 1);
});

// --- Comparing strokes with a letter ------------------------------------------

test('tracing every stroke once is excellent', () => {
    const result = assessAndScore(LETTER_STROKES);
    assert.equal(result.rating, 'excellent');
    assert.ok(result.coverage > 0.98 && result.accuracy === 1);
});

test('one pass along a very thick stroke covers it, as Tibetan numerals need', () => {
    const thick = buildGlyphModel(maskOf([[0.2, 0.42, 0.8, 0.58]]), SHAPE_SIZE);
    const { coverage } = assessTrace(thick, [line(0.22, 0.5, 0.78, 0.5)]);
    assert.ok(coverage > 0.98, `coverage was ${coverage}`);
});

test('tracing only the head line is not enough', () => {
    const result = assessAndScore([LETTER_STROKES[0]]);
    assert.equal(result.rating, 'keep-practicing');
    assert.equal(result.accuracy, 1);
});

test('scribbling all over the canvas is not rewarded', () => {
    const scribble = Array.from({ length: 20 }, (_, i) => line(0.05, 0.05 + i * 0.047, 0.95, 0.05 + i * 0.047));
    const result = assessAndScore(scribble);
    assert.ok(result.coverage > 0.9);
    assert.equal(result.rating, 'keep-practicing');
});

test('ink off the canvas or a letter with no strokes scores 0 without errors', () => {
    assert.equal(assessTrace(model, [line(1.2, 0.5, 1.5, 0.5)]).accuracy, 0);
    const empty = buildGlyphModel(new Uint8Array(SHAPE_SIZE * SHAPE_SIZE), SHAPE_SIZE);
    assert.equal(assessTrace(empty, LETTER_STROKES).coverage, 0);
    assert.equal(assessTrace(model, []).inkSamples, 0);
});

test('live coverage adds up to the same result as checking the whole trace', () => {
    const covered = new Uint8Array(model.count);
    const live = sampleStrokes(LETTER_STROKES, SAMPLE_SPACING)
        .reduce((sum, p) => sum + markCovered(model, covered, p.x, p.y), 0);
    assert.equal(live / model.count, assessTrace(model, LETTER_STROKES).coverage);
});

test('writing recognised as another character earns one star at most', () => {
    const result = scoreTrace({ coverage: 1, accuracy: 1, inkSamples: 200, isOtherShape: true });
    assert.equal(result.stars, 1);
});

// --- Feedback -----------------------------------------------------------------

test('describeMissedPart names the head line or the side that was missed', () => {
    const lines = { headY: 0.3, baseY: 0.72 };
    const missedAfter = strokes => describeMissedPart(model, assessTrace(model, strokes).covered, lines);
    assert.equal(missedAfter([LETTER_STROKES[1]]), 'the head line');
    assert.match(missedAfter([LETTER_STROKES[0]]), /lower right|upper right/);
    assert.equal(missedAfter(LETTER_STROKES), null);
});

test('describeMissedPart recognises vowel signs above and below the letter', () => {
    const shape = [[0.4, 0.1, 0.6, 0.15], [0.3, 0.3, 0.7, 0.36], [0.4, 0.8, 0.6, 0.85]];
    const withVowels = buildGlyphModel(maskOf(shape), SHAPE_SIZE);
    const missedAfter = (strokes, vowelPosition) => describeMissedPart(
        withVowels, assessTrace(withVowels, strokes).covered, { headY: 0.3, baseY: 0.72, vowelPosition });
    const head = line(0.31, 0.33, 0.69, 0.33);
    const above = line(0.4, 0.125, 0.6, 0.125);
    const below = line(0.4, 0.825, 0.6, 0.825);
    assert.match(missedAfter([head, below], 'above'), /vowel sign above/);
    assert.match(missedAfter([head, above], 'below'), /vowel sign below/);
    assert.match(missedAfter([head, below]), /above the head line/);
});

test('feedbackFor names the missed part and speaks about writing in memory mode', () => {
    const result = { rating: 'good', coverage: 0.7, accuracy: 0.95, missedPart: 'the head line' };
    assert.match(feedbackFor(result), /Good work!.*trace the head line/);
    assert.match(feedbackFor({ ...result, isFromMemory: true }), /write the head line/);
    assert.match(feedbackFor({ rating: 'excellent', isFromMemory: true }), /memory/);
});

test('feedbackFor says which character the writing looks like when it is a different one', () => {
    const message = feedbackFor({ rating: 'keep-practicing', lookalike: { char: 'པ', label: 'pa' } });
    assert.match(message, /looks more like པ \(pa\)/);
});

test('feedbackFor gives a specific tip for low coverage and for low accuracy', () => {
    const lowCoverage = feedbackFor({ rating: 'keep-practicing', coverage: 0.2, accuracy: 0.95 });
    const lowAccuracy = feedbackFor({ rating: 'keep-practicing', coverage: 0.9, accuracy: 0.4 });
    assert.match(lowCoverage, /whole letter/i);
    assert.match(lowAccuracy, /inside/i);
    assert.match(feedbackFor({ rating: 'empty' }), /trace/i);
});

const BOX = { maxWidthRatio: 0.7, maxHeightRatio: 0.7 };

test('layoutGlyph makes every letter as large as fits, in the middle of the canvas', () => {
    const reference = { left: 0, right: 65, ascent: 68, descent: 49 };
    const shapes = { tall: reference, short: { left: -3, right: 64, ascent: 68, descent: -3 }, wide: { left: 0, right: 200, ascent: 60, descent: 0 } };
    for (const [name, glyph] of Object.entries(shapes)) {
        const layout = layoutGlyph(glyph, reference, 400, BOX);
        const scale = layout.fontPx / REF_FONT_PX;
        const box = {
            left: layout.x - glyph.left * scale, right: layout.x + glyph.right * scale,
            top: layout.y - glyph.ascent * scale, bottom: layout.y + glyph.descent * scale
        };
        const longest = Math.max(box.right - box.left, box.bottom - box.top);
        assert.ok(Math.abs(longest - 280) < 1e-9, `${name} fills ${longest} of 280 px`);
        assert.ok(Math.abs((box.left + box.right) / 2 - 200) < 1e-9, `${name} is centred across`);
        assert.ok(Math.abs((box.top + box.bottom) / 2 - 200) < 1e-9, `${name} is centred down`);
    }
});

test('layoutGlyph puts the head line where the reference letter has its head', () => {
    const reference = { left: 0, right: 65, ascent: 68, descent: 49 };
    const withVowelAbove = { left: 0, right: 65, ascent: 109, descent: 49 };
    const layout = layoutGlyph(withVowelAbove, reference, 1, BOX);
    const scale = layout.fontPx / REF_FONT_PX;
    assert.ok(Math.abs(layout.headY - (layout.y - 68 * scale)) < 1e-9);
    assert.ok(Math.abs(layout.baseY - (layout.y + 49 * scale)) < 1e-9);
    assert.ok(layout.headY > layout.y - 109 * scale, 'the vowel sign is above the head line');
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

test('writing without the shape of the letter gets one star and says so', () => {
    const result = scoreTrace({ coverage: 1, accuracy: 1, inkSamples: 200, isOtherShape: true });
    assert.equal(result.stars, 1);
    assert.match(feedbackFor({ ...result, isFromMemory: true, isUnlike: true }), /shape of the letter/);
});
