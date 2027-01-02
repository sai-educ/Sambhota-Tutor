// Sambhota Tutor - stroke-by-stroke guidance: compares each stroke with the one that comes next.
//
// Learners are forgiven what does not matter. They may lift the pen halfway, join two strokes, or
// write a correct stroke earlier than usual. Direction and place do matter, because they are what
// makes handwriting quick and readable later.
//
// Pure functions with no DOM access. A "path" is a list of { x, y } points, as fractions of the
// canvas (0..1), from where the pen starts to where it is lifted. Depends on nothing.

const FONT_UNITS_PER_EM = 1000;

/** Distance between the points of a finished path. */
const PATH_SPACING = 0.01;

/** Curve pieces drawn between two given points before the path is evened out. */
const CURVE_STEPS = 10;

/** A turn sharper than this is a corner, where the pen changes direction at once. */
const CORNER_TURN = Math.PI / 3;

/** Points compared along two paths. */
const COMPARE_POINTS = 24;

/** How far writing may stray from the stroke: on average, and at each end. */
const MAX_AVERAGE_GAP = 0.075;
const MAX_END_GAP = 0.14;

/** Writing must go the same way as the stroke: 1 is exactly the same way, -1 the opposite. */
const MIN_SAME_WAY = 0.3;

/** Shorter ink than this is a tap, not a stroke. */
const MIN_INK_LENGTH = 0.03;

/** The shortest piece of a stroke that counts as having started it. */
const MIN_PIECE = 0.1;

/** Stopping this close to the end finishes the stroke. */
const CLOSE_TO_END = { length: 0.09, share: 0.25 };

/** Less expected readings of the ink must match this much better than a finished next stroke. */
const HANDICAP = { done: 1, partial: 1.5, otherOrder: 1.5, extra: 1.5 };

/** At most this many strokes may be joined without lifting the pen. */
const MAX_JOINED = 3;

/** Misses on one stroke before the app shows how it goes. */
const MISSES_BEFORE_HINT = 2;

/** Above this ratio of distance to length, a stroke counts as straight. */
const STRAIGHT = 0.95;

// ---------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------

function pathLength(path) {
    return path.reduce((sum, p, i) => (i ? sum + Math.hypot(p.x - path[i - 1].x, p.y - path[i - 1].y) : 0), 0);
}

/** `count` evenly spaced points of the part of a path between two distances from its start. */
function pathBetween(path, from, to, count) {
    const points = [];
    let i = 1;
    let passed = 0;      // distance from the start of the path to point i - 1
    for (let k = 0; k < count; k++) {
        const wanted = from + ((to - from) * k) / Math.max(count - 1, 1);
        let step = i < path.length ? Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y) : 0;
        while (i < path.length - 1 && passed + step < wanted) {
            passed += step;
            i += 1;
            step = Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
        }
        const a = path[i - 1];
        const b = path[Math.min(i, path.length - 1)];
        const t = step > 0 ? Math.min(Math.max((wanted - passed) / step, 0), 1) : 0;
        points.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
    return points;
}

function isCorner(before, at, after) {
    const turn = Math.atan2(after.y - at.y, after.x - at.x) - Math.atan2(at.y - before.y, at.x - before.x);
    return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > CORNER_TURN;
}

/** Split a list of points at its sharp corners. Neighbouring runs share the corner. */
function splitAtCorners(points) {
    const corners = points.map((_, i) => i)
        .filter(i => i > 0 && i < points.length - 1 && isCorner(points[i - 1], points[i], points[i + 1]));
    const cuts = [0, ...corners, points.length - 1];
    return cuts.slice(1).map((cut, i) => points.slice(cuts[i], cut + 1));
}

/** A smooth curve through every point (Catmull-Rom). */
function curveThrough(points) {
    const at = i => points[Math.min(Math.max(i, 0), points.length - 1)];
    const blend = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t
        + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    return points.slice(1).flatMap((_, i) => Array.from({ length: CURVE_STEPS }, (__, k) => {
        const t = (k + 1) / CURVE_STEPS;
        const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
        return { x: blend(a.x, b.x, c.x, d.x, t), y: blend(a.y, b.y, c.y, d.y, t) };
    }));
}

/**
 * Turn strokes from stroke-paths.js into smooth, evenly spaced paths on the canvas.
 * @param {Array<Array<[number, number]>>} strokes in font units from the letter's origin
 * @param {{x:number, y:number, fontPx:number}} layout from layoutGlyph with size 1
 */
function buildStrokes(strokes, layout) {
    const unit = layout.fontPx / FONT_UNITS_PER_EM;
    return strokes.map(stroke => {
        const points = stroke.map(([x, y]) => ({ x: layout.x + x * unit, y: layout.y + y * unit }));
        const smooth = [points[0], ...splitAtCorners(points).flatMap(curveThrough)];
        const length = pathLength(smooth);
        return pathBetween(smooth, 0, length, Math.max(2, Math.round(length / PATH_SPACING) + 1));
    });
}

// ---------------------------------------------------------------------------
// Comparing a stroke
// ---------------------------------------------------------------------------

/** How far two evenly spaced paths go the same way, averaged over their steps (-1..1). */
function sameWay(a, b) {
    const steps = a.slice(1).map((p, i) => {
        const ink = { x: p.x - a[i].x, y: p.y - a[i].y };
        const path = { x: b[i + 1].x - b[i].x, y: b[i + 1].y - b[i].y };
        const lengths = Math.hypot(ink.x, ink.y) * Math.hypot(path.x, path.y);
        return lengths > 0 ? (ink.x * path.x + ink.y * path.y) / lengths : 0;
    });
    return steps.reduce((sum, step) => sum + step, 0) / steps.length;
}

/** How well ink follows part of a path, point by point from start to end, or null if it does not. */
function gapAlong(inkPoints, path, from, to) {
    const target = pathBetween(path, from, to, COMPARE_POINTS);
    const gaps = inkPoints.map((p, i) => Math.hypot(p.x - target[i].x, p.y - target[i].y));
    const average = gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length;
    const ends = [gaps[0], gaps[gaps.length - 1]];
    if (average > MAX_AVERAGE_GAP || Math.max(...ends) > MAX_END_GAP) return null;
    if (sameWay(inkPoints, target) < MIN_SAME_WAY) return null;
    return average + (ends[0] + ends[1]) / 4;
}

/** The unwritten strokes, in order. */
function remainingStrokes(guide) {
    return guide.done.map((_, i) => i).filter(i => !guide.done[i]);
}

/** Writing a stroke from `start`, to its end or only part of the way. */
function waysToWrite(path, index, start, alreadyWritten) {
    const length = pathLength(path);
    const close = Math.min(Math.max(CLOSE_TO_END.length, (length - start) * CLOSE_TO_END.share), MAX_END_GAP);
    const options = [{ path, from: start, to: length, verdict: 'done', accepted: [index] }];
    for (let to = start + MIN_PIECE; to < length - close; to += PATH_SPACING * 2) {
        options.push({ path, from: start, to, verdict: 'partial', accepted: [], partial: Math.max(to, alreadyWritten) });
    }
    return options;
}

/** The last bit of a stroke that counted as done before the learner had quite finished it. */
function leftoverPieces(path) {
    const length = pathLength(path);
    const count = Math.max(1, Math.floor((length - MIN_INK_LENGTH) / (PATH_SPACING * 2)));
    return Array.from({ length: count }, (_, i) => ({
        path, from: i * PATH_SPACING * 2, to: length, verdict: 'extra', accepted: []
    }));
}

/** Everything the learner could sensibly write now: what to compare, and what it would mean. */
function possibleStrokes(guide, strokes) {
    const [next, ...later] = remainingStrokes(guide);
    const from = guide.partial;
    // After a good start the learner may carry on from there or write the whole stroke again.
    const options = (from > 0 ? [from, 0] : [0]).flatMap(start => waysToWrite(strokes[next], next, start, from));
    if (guide.last !== null && from === 0) options.push(...leftoverPieces(strokes[guide.last]));

    for (let n = 1; n < MAX_JOINED && later[n - 1] === next + n; n++) {
        const accepted = [next, ...later.slice(0, n)];
        const joined = accepted.flatMap(i => strokes[i]);
        options.push({ path: joined, from, to: pathLength(joined), verdict: 'done', accepted });
    }
    later.forEach(i => options.push({
        path: strokes[i], from: 0, to: pathLength(strokes[i]), verdict: 'otherOrder', accepted: [i]
    }));
    return options;
}

/** The option that the ink matches best, or null if it matches none. */
function bestOption(ink, options) {
    const inkPoints = pathBetween(ink, 0, pathLength(ink), COMPARE_POINTS);
    return options.reduce((best, option) => {
        const gap = gapAlong(inkPoints, option.path, option.from, option.to);
        if (gap === null) return best;
        const cost = gap * HANDICAP[option.verdict];
        return !best || cost < best.cost ? { ...option, cost } : best;
    }, null);
}

// ---------------------------------------------------------------------------
// Following the learner through a letter
// ---------------------------------------------------------------------------

/**
 * Where the learner is in a letter.
 * @returns {{done:boolean[], partial:number, last:?number, misses:number, totalMisses:number}}
 *          `partial` is how much of the next stroke is written already, `last` the stroke written
 *          most recently; `misses` counts tries at the next stroke
 */
function startGuide(strokes) {
    return { done: strokes.map(() => false), partial: 0, last: null, misses: 0, totalMisses: 0 };
}

/** Index of the stroke to write next, or -1 when the letter is complete. */
function nextStroke(guide) {
    return guide.done.indexOf(false);
}

function isFinished(guide) {
    return nextStroke(guide) === -1;
}

/**
 * Judge one stroke of the learner's ink.
 * @returns {{guide:object, verdict:string, accepted:number[]}} verdict is 'done', 'partial' (a good
 *          start), 'otherOrder' (right stroke, unusual order), 'extra' (finishing off the stroke
 *          before), 'backwards', 'off' or 'tooShort'
 */
function applyStroke(guide, strokes, ink) {
    if (isFinished(guide) || pathLength(ink) < MIN_INK_LENGTH) return { guide, verdict: 'tooShort', accepted: [] };
    const options = possibleStrokes(guide, strokes);
    const match = bestOption(ink, options);
    if (!match) {
        const isBackwards = Boolean(bestOption([...ink].reverse(), options));
        const missed = { ...guide, misses: guide.misses + 1, totalMisses: guide.totalMisses + 1 };
        return { guide: missed, verdict: isBackwards ? 'backwards' : 'off', accepted: [] };
    }
    const { verdict, accepted } = match;
    if (verdict === 'extra') return { guide, verdict, accepted };
    const partial = verdict === 'partial' ? match.partial : verdict === 'otherOrder' ? guide.partial : 0;
    const done = guide.done.map((isDone, i) => isDone || accepted.includes(i));
    const last = accepted.length ? accepted[accepted.length - 1] : guide.last;
    return { guide: { ...guide, done, partial, last, misses: 0 }, verdict, accepted };
}

/** Stars for a finished letter: three for a clean first try, never fewer than one. */
function guideStars({ totalMisses }) {
    if (totalMisses === 0) return 3;
    return totalMisses <= 2 ? 2 : 1;
}

// ---------------------------------------------------------------------------
// Words for the learner
// ---------------------------------------------------------------------------

function describeMove(path) {
    const dx = path[path.length - 1].x - path[0].x;
    const dy = path[path.length - 1].y - path[0].y;
    if (Math.hypot(dx, dy) < pathLength(path) * STRAIGHT) return 'along the arrow';
    if (Math.abs(dx) > Math.abs(dy) * 2) return dx > 0 ? 'from left to right' : 'from right to left';
    if (Math.abs(dy) > Math.abs(dx) * 2) return dy > 0 ? 'from top to bottom' : 'from bottom to top';
    return 'along the arrow';
}

/** What to tell the learner after a stroke, or before the first one (verdict null). */
function strokeMessage({ verdict, guide, strokes }) {
    const next = nextStroke(guide);
    if (next === -1) return 'That is the whole letter.';
    const number = next + 1;
    const move = describeMove(strokes[next]);
    if (verdict === 'partial') return `Good start. Carry on from the dot to finish stroke ${number}.`;
    if (verdict === 'otherOrder') return `Good stroke. Stroke ${number} usually comes first, so write it now.`;
    if (verdict === 'backwards') return `That stroke goes the other way. Start at the dot and go ${move}.`;
    if (verdict === 'off' || verdict === 'tooShort') return `Not quite. Start at the dot and go ${move}.`;
    return `Stroke ${number} of ${strokes.length}: start at the dot and go ${move}.`;
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        MISSES_BEFORE_HINT, buildStrokes, pathLength, pathBetween, startGuide, applyStroke,
        nextStroke, isFinished, guideStars, describeMove, strokeMessage
    };
}
