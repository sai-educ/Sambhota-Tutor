// Sambhota Tutor - pure helpers for tracing practice (layout and scoring).
// No DOM access here, so these run in the browser and in Node tests alike.

/** Font size (px) at which glyph metrics are measured before scaling. */
const REF_FONT_PX = 100;

/** A trace needs at least this many ink samples before it is scored. */
const MIN_INK_SAMPLES = 12;

/** Distance (canvas pixels) between ink samples along a stroke. */
const SAMPLE_SPACING_PX = 3;

const RATING_THRESHOLDS = [
    { rating: 'excellent', stars: 3, coverage: 0.85, accuracy: 0.85 },
    { rating: 'good', stars: 2, coverage: 0.6, accuracy: 0.7 }
];

/**
 * Score a trace.
 * - coverage: share of the letter's pixels the learner's ink passed over.
 * - accuracy: share of the learner's ink that stayed on (or close to) the letter.
 * @param {{glyphPixels:number, coveredGlyphPixels:number, inkSamples:number, inkSamplesOnGlyph:number}} counts
 * @returns {{rating:string, stars:number, coverage:number, accuracy:number}}
 */
function scoreTrace({ glyphPixels, coveredGlyphPixels, inkSamples, inkSamplesOnGlyph }) {
    if (inkSamples < MIN_INK_SAMPLES) {
        return { rating: 'empty', stars: 0, coverage: 0, accuracy: 0 };
    }
    const coverage = glyphPixels > 0 ? coveredGlyphPixels / glyphPixels : 0;
    const accuracy = inkSamplesOnGlyph / inkSamples;
    const match = RATING_THRESHOLDS.find(t => coverage >= t.coverage && accuracy >= t.accuracy);
    return match
        ? { rating: match.rating, stars: match.stars, coverage, accuracy }
        : { rating: 'keep-practicing', stars: 1, coverage, accuracy };
}

/**
 * Points along each stroke at an even arc-length spacing, in the same units as the input.
 * Every stroke starts with its first point. The distance since the last sample carries over
 * from one segment to the next, so a stroke that arrives as many tiny pointer moves (slow
 * drawing) is sampled exactly like the same stroke drawn in one long move.
 * @param {Array<Array<{x:number, y:number}>>} strokes
 * @param {number} spacing
 * @returns {Array<{x:number, y:number}>}
 */
function sampleStrokes(strokes, spacing) {
    return strokes.flatMap(stroke => {
        if (stroke.length === 0) return [];
        const samples = [{ x: stroke[0].x, y: stroke[0].y }];
        let sinceLastSample = 0;
        for (let i = 1; i < stroke.length; i++) {
            const a = stroke[i - 1];
            const b = stroke[i];
            const length = Math.hypot(b.x - a.x, b.y - a.y);
            let along = spacing - sinceLastSample;
            while (along <= length) {
                const t = along / length;
                samples.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
                along += spacing;
            }
            sinceLastSample = length - (along - spacing);
        }
        return samples;
    });
}

/** A short, specific tip for the learner based on a score. */
function feedbackFor({ rating, coverage = 0, accuracy = 0 }) {
    if (rating === 'empty') return 'Trace over the letter first, then press Check.';
    if (rating === 'excellent') return 'Excellent! Your tracing matches the letter closely.';

    const tip = coverage < accuracy
        ? 'Try to trace the whole letter, including the head line and every part of the body.'
        : 'Try to keep your strokes inside the letter outline.';
    return rating === 'good' ? `Good work! ${tip}` : `Keep practicing. ${tip}`;
}

/**
 * Work out where to draw a glyph on a square canvas.
 * The reference glyph's body (e.g. ཀ) is scaled to span from the head line (headRatio) down
 * to the base line (headRatio + bodyRatio), so letters and vowel combinations share the same
 * guide lines, as in handwriting practice. Each glyph is centred horizontally by its own bounds.
 * Metrics are canvas TextMetrics measured at REF_FONT_PX:
 * left = actualBoundingBoxLeft, right = actualBoundingBoxRight,
 * ascent = actualBoundingBoxAscent, descent = actualBoundingBoxDescent.
 */
function layoutGlyph(glyph, reference, size, { headRatio, bodyRatio, maxWidthRatio }) {
    const headY = size * headRatio;
    const bodyHeight = size * bodyRatio;
    const refHeight = Math.max(reference.ascent + reference.descent, 1);

    let scale = bodyHeight / refHeight;
    const glyphWidth = (glyph.left + glyph.right) * scale;
    const maxWidth = size * maxWidthRatio;
    let topOffset = 0;
    if (glyphWidth > maxWidth) {
        const shrink = maxWidth / glyphWidth;
        topOffset = (bodyHeight - bodyHeight * shrink) / 2;
        scale *= shrink;
    }

    const width = (glyph.left + glyph.right) * scale;
    return {
        fontPx: REF_FONT_PX * scale,
        x: (size - width) / 2 + glyph.left * scale,
        y: headY + topOffset + reference.ascent * scale,
        headY,
        baseY: headY + bodyHeight
    };
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { REF_FONT_PX, MIN_INK_SAMPLES, SAMPLE_SPACING_PX, scoreTrace, feedbackFor, layoutGlyph, sampleStrokes };
}
