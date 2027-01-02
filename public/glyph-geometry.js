// Sambhota Tutor - glyph geometry for the writing engine.
//
// Turns a picture of a letter into the two things the engine needs:
// - centerline: the path a pen follows through the middle of each stroke, with the stroke's
//   half-width at every point. Scoring uses this, so thick and thin strokes count alike.
// - outside: for every pixel, the distance to the letter. This gives instant green/red feedback.
//
// Pure functions with no DOM access, so they run in the browser and in Node tests alike.
// The typed arrays are filled in place for speed, but arguments are never changed.

/** Width and height (pixels) of the square grid every letter is analysed on. */
const ANALYSIS_SIZE = 256;

/** Branches shorter than this many stroke half-widths are corner artefacts, not strokes. */
const SPUR_LENGTH_RATIO = 1.4;

/** Average length of one step along a one-pixel line: straight steps are 1, diagonal ones 1.41. */
const PIXEL_STEP = 1.15;

/** A line that thins below this share of its width within this many half-widths ends in a corner. */
const CORNER_WIDTH_RATIO = 0.6;
const CORNER_REACH_RATIO = 1.5;

/** For each pixel, the squared distance to the nearest target pixel in the same column. */
function columnDistances(mask, size, target) {
    const NONE = size * 4;   // further away than anything on the grid
    const steps = new Int32Array(size * size);
    for (let i = 0; i < steps.length; i++) {
        const above = i >= size ? steps[i - size] + 1 : NONE;
        steps[i] = mask[i] === target ? 0 : Math.min(above, NONE);
    }
    for (let i = steps.length - size - 1; i >= 0; i--) {
        if (steps[i + size] + 1 < steps[i]) steps[i] = steps[i + size] + 1;
    }
    return steps.map(d => d * d);
}

/**
 * Exact distance (in pixels) from every pixel to the nearest pixel whose mask value is `target`
 * (Felzenszwalb & Huttenlocher: columns first, then the lower envelope of parabolas per row).
 * @param {Uint8Array} mask size * size values of 0 or 1
 * @param {number} size
 * @param {0|1} target
 * @returns {Float32Array}
 */
function distanceTo(mask, size, target) {
    const columns = columnDistances(mask, size, target);
    const distances = new Float32Array(size * size);
    const hull = new Int32Array(size);            // columns whose parabolas form the envelope
    const starts = new Float64Array(size + 1);    // where each of them takes over
    for (let row = 0; row < distances.length; row += size) {
        let k = 0;
        hull[0] = 0;
        starts[0] = -Infinity;
        starts[1] = Infinity;
        for (let q = 1; q < size; q++) {
            const height = columns[row + q] + q * q;
            let start = (height - columns[row + hull[k]] - hull[k] * hull[k]) / (2 * (q - hull[k]));
            while (start <= starts[k]) {
                k -= 1;
                start = (height - columns[row + hull[k]] - hull[k] * hull[k]) / (2 * (q - hull[k]));
            }
            k += 1;
            hull[k] = q;
            starts[k] = start;
            starts[k + 1] = Infinity;
        }
        k = 0;
        for (let q = 0; q < size; q++) {
            while (starts[k + 1] < q) k += 1;
            const d = q - hull[k];
            distances[row + q] = Math.sqrt(d * d + columns[row + hull[k]]);
        }
    }
    return distances;
}

/** Offsets of the eight neighbours, clockwise from north. */
function neighbourOffsets(size) {
    return [-size, -size + 1, 1, size + 1, size, size - 1, -1, -size - 1];
}

/** How many separate branches meet at a pixel: 1 at a stroke end, 3 or more at a junction. */
function branchCount(mask, index, offsets) {
    let count = 0;
    for (let k = 0; k < 8; k++) {
        if (!mask[index + offsets[k]] && mask[index + offsets[(k + 1) % 8]]) count += 1;
    }
    return count;
}

/** Whether Zhang-Suen thinning may peel this pixel off in the given half-pass. */
function canPeel(mask, index, offsets, isFirstHalf) {
    let filled = 0;
    for (let k = 0; k < 8; k++) filled += mask[index + offsets[k]];
    if (filled < 2 || filled > 6 || branchCount(mask, index, offsets) !== 1) return false;
    const north = mask[index + offsets[0]];
    const east = mask[index + offsets[2]];
    const south = mask[index + offsets[4]];
    const west = mask[index + offsets[6]];
    return isFirstHalf
        ? !(north && east && south) && !(east && south && west)
        : !(north && east && west) && !(north && south && west);
}

/** Copy of a mask with its outermost pixels cleared, so neighbour lookups stay in range. */
function withClearBorder(mask, size) {
    const copy = Uint8Array.from(mask);
    for (let i = 0; i < size; i++) {
        copy[i] = 0;
        copy[(size - 1) * size + i] = 0;
        copy[i * size] = 0;
        copy[i * size + size - 1] = 0;
    }
    return copy;
}

/** Thin a shape to one-pixel-wide lines that keep its connections (Zhang-Suen). */
function thinMask(mask, size) {
    const thinned = withClearBorder(mask, size);
    const offsets = neighbourOffsets(size);
    let remaining = [];
    thinned.forEach((value, i) => { if (value) remaining.push(i); });

    let changed = true;
    while (changed) {
        changed = false;
        for (const isFirstHalf of [true, false]) {
            const peeled = remaining.filter(i => canPeel(thinned, i, offsets, isFirstHalf));
            if (peeled.length === 0) continue;
            changed = true;
            peeled.forEach(i => { thinned[i] = 0; });
            remaining = remaining.filter(i => thinned[i]);
        }
    }
    return thinned;
}

/** Follow a line from a stroke end until it meets a junction, another end, or `limit` pixels. */
function walkBranch(lines, start, offsets, limit) {
    const path = [start];
    const seen = new Set(path);
    let current = start;
    while (path.length <= limit) {
        // Prefer straight neighbours (even offsets) so diagonal steps don't skip pixels.
        const next = [0, 2, 4, 6, 1, 3, 5, 7]
            .map(k => current + offsets[k])
            .find(i => lines[i] && !seen.has(i));
        if (next === undefined) return { path, junction: null };
        if (branchCount(lines, next, offsets) >= 3) return { path, junction: next };
        path.push(next);
        seen.add(next);
        current = next;
    }
    return { path, junction: null };
}

/**
 * Which pixels at the end of a line only reach into a corner of the stroke. Towards a corner
 * the stroke narrows abruptly; a tail that tapers slowly is real and keeps its full length.
 */
function cornerPixels(path, junction, halfWidth) {
    const junctionWidth = junction === null ? 0 : halfWidth[junction];
    if (path.length <= junctionWidth * SPUR_LENGTH_RATIO) return path;
    const widest = path.reduce((most, i) => Math.max(most, halfWidth[i]), junctionWidth);
    const firstFull = path.findIndex(i => halfWidth[i] >= widest * CORNER_WIDTH_RATIO);
    const reach = firstFull === -1 ? path.length : firstFull;
    return reach <= widest * CORNER_REACH_RATIO ? path.slice(0, reach) : [];
}

/** Remove what thinning leaves in the corners of flat stroke ends, where no pen ever goes. */
function pruneSpurs(lines, size, halfWidth) {
    const offsets = neighbourOffsets(size);
    const pruned = Uint8Array.from(lines);
    lines.forEach((value, i) => {
        if (!value || branchCount(lines, i, offsets) !== 1) return;
        const longest = Math.ceil(size * 0.2);
        const { path, junction } = walkBranch(lines, i, offsets, longest);
        cornerPixels(path, junction, halfWidth).forEach(p => { pruned[p] = 0; });
    });
    return pruned;
}

/**
 * Everything the engine needs to know about one letter. Coordinates and distances are
 * fractions of the canvas (0..1), so results are the same on a phone and a large screen.
 * @param {Uint8Array} mask 1 where the letter has ink
 * @param {number} size width and height of the mask
 * @returns {{size:number, count:number, x:Float32Array, y:Float32Array, radius:Float32Array,
 *            outside:Float32Array, medianRadius:number, length:number,
 *            bounds:{left:number, right:number, top:number, bottom:number}}}
 */
function buildGlyphModel(mask, size) {
    const halfWidth = distanceTo(mask, size, 0);
    const lines = pruneSpurs(thinMask(mask, size), size, halfWidth);
    const indices = [];
    lines.forEach((value, i) => { if (value) indices.push(i); });

    const x = Float32Array.from(indices, i => (i % size + 0.5) / size);
    const y = Float32Array.from(indices, i => (Math.floor(i / size) + 0.5) / size);
    const radius = Float32Array.from(indices, i => halfWidth[i] / size);
    const sortedRadius = Float32Array.from(radius).sort();

    return {
        size,
        count: indices.length,
        x,
        y,
        radius,
        outside: distanceTo(mask, size, 1).map(d => d / size),
        medianRadius: indices.length ? sortedRadius[indices.length >> 1] : 0,
        length: (indices.length * PIXEL_STEP) / size,
        bounds: {
            left: x.reduce((a, b) => Math.min(a, b), 1),
            right: x.reduce((a, b) => Math.max(a, b), 0),
            top: y.reduce((a, b) => Math.min(a, b), 1),
            bottom: y.reduce((a, b) => Math.max(a, b), 0)
        }
    };
}

/** Distance from a point (0..1 coordinates) to the letter; 0 on it, Infinity off the canvas. */
function distanceOutside(model, x, y) {
    const px = Math.floor(x * model.size);
    const py = Math.floor(y * model.size);
    if (px < 0 || py < 0 || px >= model.size || py >= model.size) return Infinity;
    return model.outside[py * model.size + px];
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { ANALYSIS_SIZE, distanceTo, thinMask, pruneSpurs, buildGlyphModel, distanceOutside };
}
