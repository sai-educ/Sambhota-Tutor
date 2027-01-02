// Sambhota Tutor - recognises which character the learner wrote from memory.
//
// Many Tibetan letters share most of their shape (པ བ ཕ, ང ད ར, ཏ ཉ ཧ), so covering the asked-for
// letter is not enough: the writing must look more like it than like any other. Writing is moved
// and resized to lie on each letter as well as possible, then the average gap is compared.
//
// Pure functions with no DOM access. Positions are fractions of the canvas (0..1).

/** Points used from each shape. More points cost time without changing the answer. */
const MATCH_POINTS = 120;

/** Rounds of "pair nearest points, then move to fit them". It settles within a few. */
const FIT_ROUNDS = 8;

/** How much writing may be enlarged or shrunk to match a letter, which fills most of the canvas. */
const FIT_SCALE_RANGE = { min: 0.5, max: 3 };

/** Another character must fit better than this share of the asked-for one's gap to be named. */
const CLEARLY_BETTER = 0.8;

/** Writing further than this from every character is not named as another one. */
const CONVINCING_GAP = 0.045;

/** Writing that is further than this from the letter on average does not look like it. */
const MAX_LETTER_GAP = 0.06;

/** Much more ink than the letter needs is fine when going over strokes again, so only if it is close. */
const LONG_INK = { ratio: 1.5, gap: 0.035 };

/** At most `limit` items, evenly spread over the list. */
function spread(items, limit) {
    if (items.length <= limit) return items;
    return Array.from({ length: limit }, (_, i) => items[Math.floor((i * items.length) / limit)]);
}

function limitScale(scale) {
    return Math.min(Math.max(scale, FIT_SCALE_RANGE.min), FIT_SCALE_RANGE.max);
}

function boundsOf(points) {
    return points.reduce((b, p) => ({
        left: Math.min(b.left, p.x),
        right: Math.max(b.right, p.x),
        top: Math.min(b.top, p.y),
        bottom: Math.max(b.bottom, p.y)
    }), { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity });
}

/** First guess: put the writing's box over the letter's box. */
function fitBoxes(ink, letter) {
    const a = boundsOf(ink);
    const b = boundsOf(letter);
    const inkSize = Math.hypot(a.right - a.left, a.bottom - a.top);
    const letterSize = Math.hypot(b.right - b.left, b.bottom - b.top);
    const scale = inkSize > 0 ? limitScale(letterSize / inkSize) : 1;
    return {
        scale,
        dx: (b.left + b.right) / 2 - scale * (a.left + a.right) / 2,
        dy: (b.top + b.bottom) / 2 - scale * (a.top + a.bottom) / 2
    };
}

/** Move a point from where the learner wrote it to the matching place on the letter. */
function applyFit({ scale, dx, dy }, point) {
    return { x: point.x * scale + dx, y: point.y * scale + dy };
}

/** Pair every point of each shape with its nearest point in the other, and average the gaps. */
function pairNearest(ink, letter, fit) {
    const placed = ink.map(p => applyFit(fit, p));
    const nearestLetter = placed.map(() => ({ gap: Infinity, index: 0 }));
    const nearestInk = letter.map(() => ({ gap: Infinity, index: 0 }));
    for (let i = 0; i < placed.length; i++) {
        for (let j = 0; j < letter.length; j++) {
            const dx = placed[i].x - letter[j].x;
            const dy = placed[i].y - letter[j].y;
            const gap = dx * dx + dy * dy;
            if (gap < nearestLetter[i].gap) { nearestLetter[i].gap = gap; nearestLetter[i].index = j; }
            if (gap < nearestInk[j].gap) { nearestInk[j].gap = gap; nearestInk[j].index = i; }
        }
    }
    const average = list => list.reduce((sum, n) => sum + Math.sqrt(n.gap), 0) / list.length;
    return {
        pairs: [
            ...nearestLetter.map((n, i) => ({ from: ink[i], to: letter[n.index] })),
            ...nearestInk.map((n, j) => ({ from: ink[n.index], to: letter[j] }))
        ],
        gap: (average(nearestLetter) + average(nearestInk)) / 2
    };
}

/** The move and resize that brings each pair as close together as possible (least squares). */
function fitPairs(pairs) {
    const mean = pick => pairs.reduce((sum, pair) => sum + pick(pair), 0) / pairs.length;
    const from = { x: mean(p => p.from.x), y: mean(p => p.from.y) };
    const to = { x: mean(p => p.to.x), y: mean(p => p.to.y) };
    let along = 0;
    let spreadOfInk = 0;
    pairs.forEach(p => {
        const fx = p.from.x - from.x;
        const fy = p.from.y - from.y;
        along += fx * (p.to.x - to.x) + fy * (p.to.y - to.y);
        spreadOfInk += fx * fx + fy * fy;
    });
    const scale = spreadOfInk > 0 ? limitScale(along / spreadOfInk) : 1;
    return { scale, dx: to.x - scale * from.x, dy: to.y - scale * from.y };
}

/**
 * Lay writing over a letter as well as possible.
 * @param {Array<{x:number, y:number}>} inkSamples
 * @param {{count:number, x:Float32Array, y:Float32Array}} model from buildGlyphModel
 * @returns {{fit:{scale:number, dx:number, dy:number}, gap:number}} gap is the average distance
 *          between the two, compared with the size of the letter
 */
function matchShape(inkSamples, model) {
    const letterPoints = Array.from({ length: model.count }, (_, i) => ({ x: model.x[i], y: model.y[i] }));
    const letter = spread(letterPoints, MATCH_POINTS);
    const ink = spread(inkSamples, MATCH_POINTS);
    let best = { fit: fitBoxes(ink, letter), gap: Infinity };
    let fit = best.fit;
    for (let round = 0; round < FIT_ROUNDS; round++) {
        const { pairs, gap } = pairNearest(ink, letter, fit);
        if (gap >= best.gap) break;
        best = { fit, gap };
        fit = fitPairs(pairs);
    }
    const { left, right, top, bottom } = boundsOf(letter);
    return { fit: best.fit, gap: best.gap / Math.hypot(right - left, bottom - top) };
}

/**
 * Whether writing has the shape of the letter. A scribble that fills the letter's box covers the
 * letter too, but it strays further from it and takes far more ink.
 * @param {{gap:number, inkLength:number, letterLength:number}} match `gap` from matchShape;
 *        `inkLength` after resizing the ink to fit the letter
 */
function hasShapeOf({ gap, inkLength, letterLength }) {
    if (gap > MAX_LETTER_GAP) return false;
    return inkLength <= letterLength * LONG_INK.ratio || gap <= LONG_INK.gap;
}

/**
 * The other character that the writing clearly looks more like, or null if the asked-for one
 * is the best match (or nearly so), or if nothing matches well.
 * @param {Array<{x:number, y:number}>} inkSamples
 * @param {number} wantedGap gap returned by matchShape for the asked-for character
 * @param {Array<{item:object, model:object}>} others
 */
function findBetterMatch(inkSamples, wantedGap, others) {
    const closest = others
        .map(({ item, model }) => ({ item, gap: matchShape(inkSamples, model).gap }))
        .reduce((best, match) => (match.gap < best.gap ? match : best), { item: null, gap: Infinity });
    const isConvincing = closest.gap <= CONVINCING_GAP && closest.gap < wantedGap * CLEARLY_BETTER;
    return isConvincing ? closest.item : null;
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { applyFit, matchShape, hasShapeOf, findBetterMatch };
}
