// Sambhota Tutor - an example of somebody's writing, checked the way the practice page checks it.
// The home page uses it to show what happens inside the app. Pure functions with no DOM access.

const sampleHelpers = typeof module !== 'undefined' && module.exports
    ? require('./trace-core.js')
    : { sampleStrokes, markCovered, SAMPLE_SPACING };

/** How far the unsteady hand strays from the perfect stroke, as a fraction of the canvas. */
const SAMPLE_WOBBLE = 0.009;

/** How much of its last stroke the sample writes, so that there is something to find missing. */
const LAST_STROKE_SHARE = 0.55;

/** Distance between the check points that are shown. The app itself checks many more. */
const SHOWN_SPACING = 0.018;

/** Strokes written by an unsteady hand that stops too early. Always the same for a letter. */
function writeSample(paths) {
    return paths.map((path, stroke) => {
        const isLast = stroke === paths.length - 1;
        const count = isLast ? Math.ceil(path.length * LAST_STROKE_SHARE) : path.length;
        return path.slice(0, count).map((p, i) => ({
            x: p.x + Math.sin(i / 7 + stroke * 2) * SAMPLE_WOBBLE,
            y: p.y + Math.cos(i / 9 + stroke) * SAMPLE_WOBBLE
        }));
    });
}

/**
 * When the pen reaches each check point of a letter.
 * @param {object} model the letter, from buildGlyphModel
 * @param {Array<Array<{x:number, y:number}>>} strokes the writing
 * @returns {{coverage:number, points:Array<{x:number, y:number, coveredAt:number}>}} `coveredAt`
 *          is a share of the whole writing (0..1), or Infinity for points that were left out
 */
function checkWritingSample(model, strokes) {
    const samples = sampleHelpers.sampleStrokes(strokes, sampleHelpers.SAMPLE_SPACING);
    const covered = new Uint8Array(model.count);
    const coveredAt = new Float32Array(model.count).fill(Infinity);
    let coveredCount = 0;
    samples.forEach(({ x, y }, sample) => {
        const added = sampleHelpers.markCovered(model, covered, x, y);
        if (added === 0) return;
        coveredCount += added;
        covered.forEach((isCovered, i) => {
            if (isCovered && coveredAt[i] === Infinity) coveredAt[i] = sample / (samples.length - 1);
        });
    });
    return {
        coverage: model.count > 0 ? coveredCount / model.count : 0,
        points: spacedPoints(model, SHOWN_SPACING).map(i => ({ x: model.x[i], y: model.y[i], coveredAt: coveredAt[i] }))
    };
}

/** Indices of centre line points that are at least `spacing` apart. */
function spacedPoints(model, spacing) {
    const chosen = [];
    for (let i = 0; i < model.count; i++) {
        const isFree = chosen.every(j => Math.hypot(model.x[i] - model.x[j], model.y[i] - model.y[j]) >= spacing);
        if (isFree) chosen.push(i);
    }
    return chosen;
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { writeSample, checkWritingSample };
}
