// Sambhota Tutor - pure helpers for tracing practice (layout, scoring and feedback).
// No DOM access here, so these run in the browser and in Node tests alike.
// All positions and lengths are fractions of the canvas (0..1), so a trace gets the same
// score on every screen size. Depends on glyph-geometry.js and shape-match.js.

const traceHelpers = typeof module !== 'undefined' && module.exports
    ? { ...require('./glyph-geometry.js'), ...require('./shape-match.js') }
    : { distanceOutside, applyFit };

/** Font size (px) at which glyph metrics are measured before scaling. */
const REF_FONT_PX = 100;

/** A trace needs at least this many ink samples before it is scored. */
const MIN_INK_SAMPLES = 12;

/** Distance between ink samples along a stroke. */
const SAMPLE_SPACING = 0.006;

/** How far outside the letter still counts as "on" it. */
const TOLERANCE = 0.035;

/** Ink this close to the middle of a stroke covers it. Thicker strokes allow their own half-width. */
const MIN_COVER_RADIUS = 0.03;

/** Name a missed part only when at least this share of the letter was missed there. */
const MIN_MISSED_SHARE = 0.05;

const RATING_THRESHOLDS = [
    { rating: 'excellent', stars: 3, coverage: 0.85, accuracy: 0.85 },
    { rating: 'good', stars: 2, coverage: 0.6, accuracy: 0.7 }
];

const IDENTITY_FIT = Object.freeze({ scale: 1, dx: 0, dy: 0 });

/**
 * Turn the measurements of a trace into a rating.
 * - coverage: share of the letter's strokes (measured along their centre) that the ink followed.
 * - accuracy: share of the learner's ink that stayed on (or close to) the letter.
 * Writing with the shape of a different character, or of none, never earns more than one star.
 * @param {{coverage:number, accuracy:number, inkSamples:number, isOtherShape?:boolean}} measurements
 * @returns {{rating:string, stars:number, coverage:number, accuracy:number}}
 */
function scoreTrace({ coverage, accuracy, inkSamples, isOtherShape = false }) {
    if (inkSamples < MIN_INK_SAMPLES) {
        return { rating: 'empty', stars: 0, coverage: 0, accuracy: 0 };
    }
    const match = !isOtherShape
        && RATING_THRESHOLDS.find(t => coverage >= t.coverage && accuracy >= t.accuracy);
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

/** Whether a point lies on the letter or within the tolerance around it. */
function isOnLetter(model, x, y) {
    return traceHelpers.distanceOutside(model, x, y) <= TOLERANCE;
}

/** Mark (in `covered`) every centreline point that ink at (x, y) covers. Returns how many are new. */
function markCovered(model, covered, x, y) {
    let added = 0;
    for (let i = 0; i < model.count; i++) {
        if (covered[i]) continue;
        const dx = model.x[i] - x;
        const dy = model.y[i] - y;
        const reach = Math.max(MIN_COVER_RADIUS, model.radius[i]);
        if (dx * dx + dy * dy <= reach * reach) {
            covered[i] = 1;
            added += 1;
        }
    }
    return added;
}

/**
 * Compare strokes with a letter. Writing from memory rarely lands exactly on the letter, so
 * `fit` (from matchShape) can move and resize it first: the shape counts, not size or place.
 * @returns {{covered:Uint8Array, coverage:number, accuracy:number, inkSamples:number, fit:object}}
 */
function assessTrace(model, strokes, fit = IDENTITY_FIT) {
    const samples = sampleStrokes(strokes, SAMPLE_SPACING);
    const covered = new Uint8Array(model.count);
    let coveredCount = 0;
    let onLetter = 0;
    samples.forEach(sample => {
        const { x, y } = traceHelpers.applyFit(fit, sample);
        if (isOnLetter(model, x, y)) onLetter += 1;
        coveredCount += markCovered(model, covered, x, y);
    });
    return {
        covered,
        coverage: model.count > 0 ? coveredCount / model.count : 0,
        accuracy: samples.length > 0 ? onLetter / samples.length : 0,
        inkSamples: samples.length,
        fit
    };
}

/** Name the part of the letter that a centreline point belongs to. */
function partAt(x, y, bounds, { headY, baseY, vowelPosition }) {
    // Shares of the height from the head line to the base line, so they suit every letter size.
    const HEAD_LINE_ABOVE = 0.05;
    const HEAD_LINE_BELOW = 0.145;
    const body = baseY - headY;
    if (headY !== undefined) {
        if (y < headY - body * HEAD_LINE_ABOVE) {
            return vowelPosition === 'above' ? 'the vowel sign above the letter' : 'the part above the head line';
        }
        if (y <= headY + body * HEAD_LINE_BELOW) return 'the head line';
        if (y > baseY + body * HEAD_LINE_ABOVE) {
            return vowelPosition === 'below' ? 'the vowel sign below the letter' : 'the part below the base line';
        }
    }
    const top = headY === undefined ? bounds.top : headY;
    const bottom = headY === undefined ? bounds.bottom : Math.min(bounds.bottom, baseY);
    const vertical = y < (top + bottom) / 2 ? 'upper' : 'lower';
    const horizontal = x < (bounds.left + bounds.right) / 2 ? 'left' : 'right';
    return `the ${vertical} ${horizontal} part`;
}

/**
 * The part of the letter where most of the missing ink belongs, or null if little is missing.
 * @param {object} model
 * @param {Uint8Array} covered from assessTrace
 * @param {{headY?:number, baseY?:number, vowelPosition?:string}} lines leave empty for numerals
 */
function describeMissedPart(model, covered, lines = {}) {
    const missed = new Map();
    for (let i = 0; i < model.count; i++) {
        if (covered[i]) continue;
        const part = partAt(model.x[i], model.y[i], model.bounds, lines);
        missed.set(part, (missed.get(part) || 0) + 1);
    }
    const [part, count] = [...missed].reduce((most, entry) => (entry[1] > most[1] ? entry : most), [null, 0]);
    return count >= model.count * MIN_MISSED_SHARE ? part : null;
}

/**
 * A short, specific tip for the learner based on a score.
 * `lookalike` is the character the writing was recognised as, if not the asked-for one;
 * `isUnlike` means that it does not look like a letter we know at all.
 */
function feedbackFor({
    rating, coverage = 0, accuracy = 0, missedPart = null, isFromMemory = false, lookalike = null, isUnlike = false
}) {
    if (lookalike) {
        return `This looks more like ${lookalike.char} (${lookalike.label}). Compare your writing with the letter, then try again.`;
    }
    if (rating === 'empty') {
        return isFromMemory
            ? 'Write the letter first, then press Check.'
            : 'Trace over the letter first, then press Check.';
    }
    if (isUnlike) return 'That does not have the shape of the letter yet. Compare the two, then try again.';
    if (rating === 'excellent') {
        return isFromMemory
            ? 'Excellent! You wrote it from memory.'
            : 'Excellent! Your tracing matches the letter closely.';
    }
    const coverageTip = missedPart
        ? `Next time, also ${isFromMemory ? 'write' : 'trace'} ${missedPart}.`
        : 'Try to trace the whole letter, including the head line and every part of the body.';
    const accuracyTip = isFromMemory
        ? 'Compare the red ink with the letter to see what to change.'
        : 'Try to keep your strokes inside the letter outline.';
    const tip = coverage < accuracy ? coverageTip : accuracyTip;
    return rating === 'good' ? `Good work! ${tip}` : `Keep practicing. ${tip}`;
}

/**
 * Work out where to draw a glyph on a square canvas: as large as fits, in the middle, so that
 * every letter is comfortable to trace with a finger. The head line stays true to the letter: it
 * runs where the head of the reference glyph (ཀ) would be at the same size.
 * Metrics are canvas TextMetrics measured at REF_FONT_PX:
 * left = actualBoundingBoxLeft, right = actualBoundingBoxRight,
 * ascent = actualBoundingBoxAscent, descent = actualBoundingBoxDescent.
 */
function layoutGlyph(glyph, reference, size, { maxWidthRatio, maxHeightRatio }) {
    const width = Math.max(glyph.left + glyph.right, 1);
    const height = Math.max(glyph.ascent + glyph.descent, 1);
    const scale = Math.min((size * maxWidthRatio) / width, (size * maxHeightRatio) / height);
    const y = (size - height * scale) / 2 + glyph.ascent * scale;
    return {
        fontPx: REF_FONT_PX * scale,
        x: (size - width * scale) / 2 + glyph.left * scale,
        y,
        headY: y - reference.ascent * scale,
        baseY: y + reference.descent * scale
    };
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        REF_FONT_PX, MIN_INK_SAMPLES, SAMPLE_SPACING, TOLERANCE, IDENTITY_FIT,
        scoreTrace, feedbackFor, layoutGlyph, sampleStrokes, isOnLetter, markCovered,
        assessTrace, describeMissedPart
    };
}
