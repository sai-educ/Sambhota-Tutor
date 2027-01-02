// Sambhota Tutor - turns the picture of a letter into outlines, one set for each stroke, so that
// the letter can be built as a solid object (see 3d/letter.js).
//
// Pure functions with no DOM access. Pictures are square lists of how much of each pixel has ink
// (0..1). Positions are fractions of the picture (0..1), x to the right and y down.

/** Ink above this share of a pixel counts as inside. */
const EDGE_LEVEL = 0.5;

/** Pieces smaller than this share of the picture are specks, not parts of a letter. */
const MIN_PIECE_AREA = 0.0004;

/** Pixels by which leftover ink reaches into the stroke it is given to. */
const PIECE_MARGIN = 3;

/** The pen is drawn this much wider than the stroke, so that no slivers are left along its edges. */
const PEN_MARGIN = 1.1;

/** Points per side of the grid on which the distance to every pen is worked out. */
const FIELD_GRID = 112;

/**
 * Where the outline crosses a cell of four neighbouring pixels, for every combination of pixels
 * inside (top left 1, top right 2, bottom right 4, bottom left 8). Sides are t, r, b and l. Every
 * crossing keeps the inside on its left, so the crossings of neighbouring cells join end to end.
 */
const CROSSINGS = [
    [], ['lt'], ['tr'], ['lr'], ['rb'], ['lt', 'rb'], ['tb'], ['lb'],
    ['bl'], ['bt'], ['tr', 'bl'], ['br'], ['rl'], ['rt'], ['tl'], []
];

/** The two cells with opposite corners inside, when ink joins those corners in the middle. */
const JOINED_CROSSINGS = { 5: ['rt', 'lb'], 10: ['tl', 'br'] };

/** The sides of a cell: the two pixels each lies between, as steps from the top left pixel. */
const SIDES = {
    t: [[0, 0], [1, 0]],
    r: [[1, 0], [1, 1]],
    b: [[0, 1], [1, 1]],
    l: [[0, 0], [0, 1]]
};

/** Every outline in a picture, as closed loops of points (marching squares). */
function traceOutlines(picture, size) {
    const value = (x, y) => picture[y * size + x];
    const crossing = (x, y, side) => {
        const [a, b] = SIDES[side].map(([dx, dy]) => ({ x: x + dx, y: y + dy }));
        const from = value(a.x, a.y);
        const t = (EDGE_LEVEL - from) / (value(b.x, b.y) - from);
        return {
            key: (a.y * size + a.x) * 2 + (a.y === b.y ? 0 : 1),
            point: { x: (a.x + (b.x - a.x) * t + 0.5) / size, y: (a.y + (b.y - a.y) * t + 0.5) / size }
        };
    };

    const steps = new Map();   // start of a crossing -> { point, next }
    for (let y = 0; y < size - 1; y++) {
        for (let x = 0; x < size - 1; x++) {
            const corners = [value(x, y), value(x + 1, y), value(x + 1, y + 1), value(x, y + 1)];
            const kind = corners.reduce((sum, v, i) => sum + (v > EDGE_LEVEL ? 1 << i : 0), 0);
            if (kind === 0 || kind === 15) continue;
            const isJoined = corners.reduce((a, b) => a + b, 0) / 4 > EDGE_LEVEL;
            const sides = (isJoined && JOINED_CROSSINGS[kind]) || CROSSINGS[kind];
            sides.forEach(([from, to]) => {
                const start = crossing(x, y, from);
                steps.set(start.key, { point: start.point, next: crossing(x, y, to).key });
            });
        }
    }
    return joinSteps(steps);
}

/** Follow crossings from one to the next until every loop is closed. */
function joinSteps(steps) {
    const loops = [];
    const visited = new Set();
    for (const first of steps.keys()) {
        const loop = [];
        for (let key = first; steps.has(key) && !visited.has(key); key = steps.get(key).next) {
            visited.add(key);
            loop.push(steps.get(key).point);
        }
        if (loop.length > 2) loops.push(loop);
    }
    return loops;
}

/** Area of a loop. Its sign tells which way round the loop runs, so holes differ from outlines. */
function signedArea(loop) {
    return loop.reduce((sum, p, i) => {
        const q = loop[(i + 1) % loop.length];
        return sum + (p.x * q.y - q.x * p.y) / 2;
    }, 0);
}

function distanceToLine(p, a, b) {
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length === 0) return Math.hypot(p.x - a.x, p.y - a.y);
    return Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / length;
}

/** The fewest points that stay within `tolerance` of a line of points (Douglas-Peucker). */
function simplifyLine(points, tolerance) {
    if (points.length < 3) return points;
    const last = points.length - 1;
    const far = points.reduce((best, p, i) => {
        const gap = i > 0 && i < last ? distanceToLine(p, points[0], points[last]) : 0;
        return gap > best.gap ? { gap, i } : best;
    }, { gap: 0, i: 0 });
    if (far.gap <= tolerance) return [points[0], points[last]];
    return [
        ...simplifyLine(points.slice(0, far.i + 1), tolerance).slice(0, -1),
        ...simplifyLine(points.slice(far.i), tolerance)
    ];
}

/** Drop the points of a closed loop that do not change its shape. */
function simplifyLoop(loop, tolerance) {
    const farthestFrom = origin => loop.reduce((best, p, i) => {
        const gap = Math.hypot(p.x - origin.x, p.y - origin.y);
        return gap > best.gap ? { gap, i } : best;
    }, { gap: -1, i: 0 }).i;
    // Start and turn at points that are certainly corners: two that lie far apart.
    const middle = { x: loop.reduce((s, p) => s + p.x, 0) / loop.length, y: loop.reduce((s, p) => s + p.y, 0) / loop.length };
    const start = farthestFrom(middle);
    const turned = [...loop.slice(start), ...loop.slice(0, start)];
    const turn = (farthestFrom(loop[start]) - start + loop.length) % loop.length;
    return [
        ...simplifyLine(turned.slice(0, turn + 1), tolerance).slice(0, -1),
        ...simplifyLine([...turned.slice(turn), turned[0]], tolerance).slice(0, -1)
    ];
}

function isInsideLoop(point, loop) {
    return loop.reduce((isInside, a, i) => {
        const b = loop[(i + 1) % loop.length];
        const isCrossed = (a.y > point.y) !== (b.y > point.y)
            && point.x < a.x + ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y);
        return isCrossed ? !isInside : isInside;
    }, false);
}

/** Sort loops into solid pieces with the holes inside them. */
function nestLoops(loops) {
    const areas = loops.map(signedArea);
    const big = loops.map((loop, i) => ({ loop, area: areas[i] })).filter(({ area }) => Math.abs(area) >= MIN_PIECE_AREA);
    if (big.length === 0) return [];
    // The largest loop is always the outside of something, so loops that run its way are outlines.
    const direction = Math.sign(big.reduce((a, b) => (Math.abs(b.area) > Math.abs(a.area) ? b : a)).area);
    const isOutline = ({ area }) => Math.sign(area) === direction;
    const holes = big.filter(item => !isOutline(item));
    return big.filter(isOutline).map(({ loop }) => ({
        outline: loop,
        holes: holes.filter(hole => isInsideLoop(hole.loop[0], loop)).map(hole => hole.loop)
    }));
}

/**
 * The picture of every stroke of a letter: the ink that its pen covers. Strokes overlap where they
 * meet, like real pen strokes, so each is whole when it is shown alone. Where the letter is wider
 * than the pen, as at the ends of a head line, the ink left over goes to the nearest stroke.
 * @param {Array<Array<{x:number, y:number}>>} paths strokes in writing order
 * @param {number[][]} penWidths width of the pen at every point of every path
 * @returns {Float32Array[]}
 */
function strokeMasks(picture, size, paths, penWidths) {
    const inked = [...picture.keys()].filter(pixel => picture[pixel] > 0);
    const fields = penFields(paths, penWidths.map(steadyWidths));
    const depths = fields.map(field => fillPixels(picture.length, inked, -1, pixel =>
        sampleField(field, pixel % size + 0.5, Math.floor(pixel / size) + 0.5, size)));
    const masks = depths.map(depth => fillPixels(picture.length, inked, 0, pixel =>
        picture[pixel] * Math.min(Math.max(depth[pixel] * size + 0.5, 0), 1)));
    inkOutsidePens(picture, size, depths, inked).forEach(({ pixels, stroke }) => {
        pixels.forEach(pixel => { masks[stroke][pixel] = picture[pixel]; });
    });
    return masks;
}

/** A picture that is `empty` except at some pixels. Most of a letter's picture is empty. */
function fillPixels(length, pixels, empty, valueAt) {
    const filled = new Float32Array(length).fill(empty);
    pixels.forEach(pixel => { filled[pixel] = valueAt(pixel); });
    return filled;
}

/** How deep inside each stroke every place on a coarse grid lies; negative is outside. */
function penFields(paths, widths) {
    return paths.map((path, i) => Float32Array.from({ length: FIELD_GRID * FIELD_GRID }, (_, cell) => {
        const x = (cell % FIELD_GRID + 0.5) / FIELD_GRID;
        const y = (Math.floor(cell / FIELD_GRID) + 0.5) / FIELD_GRID;
        return -distanceBeyondPen(x, y, path, widths[i]);
    }));
}

/**
 * Connected pieces of ink that no pen covers, each with the closest stroke that it touches. A piece
 * reaches a little into its surroundings, so that no gap shows. Specks are left out.
 */
function inkOutsidePens(picture, size, depths, inked) {
    const isLeft = pixel => picture[pixel] > EDGE_LEVEL && depths.every(depth => depth[pixel] < 0);
    const neighbours = pixel => [pixel - 1, pixel + 1, pixel - size, pixel + size];
    const visited = new Uint8Array(size * size);
    const pieces = [];
    inked.forEach(first => {
        if (visited[first] || !isLeft(first)) return;
        const piece = [first];
        visited[first] = 1;
        for (let i = 0; i < piece.length; i++) {
            neighbours(piece[i]).filter(next => !visited[next] && isLeft(next)).forEach(next => {
                visited[next] = 1;
                piece.push(next);
            });
        }
        if (piece.length < MIN_PIECE_AREA * size * size) return;
        let pixels = new Set(piece);
        for (let step = 0; step < PIECE_MARGIN; step++) pixels = new Set([...pixels].flatMap(p => [p, ...neighbours(p)]));
        const nearness = depths.map(depth => ([...pixels].some(pixel => depth[pixel] >= 0)
            ? piece.reduce((sum, pixel) => sum + depth[pixel], 0)
            : -Infinity));
        pieces.push({ pixels, stroke: nearness.indexOf(Math.max(...nearness)) });
    });
    return pieces;
}

/** The value of a field between its grid points, at a place measured in pixels. */
function sampleField(field, px, py, size) {
    const last = FIELD_GRID - 1;
    const x = Math.min(Math.max((px / size) * FIELD_GRID - 0.5, 0), last);
    const y = Math.min(Math.max((py / size) * FIELD_GRID - 0.5, 0), last);
    const left = Math.min(Math.floor(x), last - 1);
    const top = Math.min(Math.floor(y), last - 1);
    const corner = top * FIELD_GRID + left;
    const below = corner + FIELD_GRID;
    const upper = field[corner] + (field[corner + 1] - field[corner]) * (x - left);
    const lower = field[below] + (field[below + 1] - field[below]) * (x - left);
    return upper + (lower - upper) * (y - top);
}

/** Strokes look thicker where they meet others, so the pen hardly gets wider than usual. */
function steadyWidths(widths) {
    const usual = [...widths].sort((a, b) => a - b)[widths.length >> 1];
    return widths.map(width => Math.min(width, usual) * PEN_MARGIN);
}

/** How far along the line from `a` to `b` the nearest place to a point is (0..1). */
function shareOfSegment(x, y, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const squared = dx * dx + dy * dy;
    return squared > 0 ? Math.min(Math.max(((x - a.x) * dx + (y - a.y) * dy) / squared, 0), 1) : 0;
}

/** How far a point lies outside the ink of a pen that follows a path; 0 or less is under the pen. */
function distanceBeyondPen(x, y, path, widths) {
    let shortest = Infinity;
    for (let i = 1; i < path.length; i++) {
        const a = path[i - 1];
        const along = shareOfSegment(x, y, a, path[i]);
        const width = widths[i - 1] + (widths[i] - widths[i - 1]) * along;
        const offsetX = a.x + (path[i].x - a.x) * along - x;
        const offsetY = a.y + (path[i].y - a.y) * along - y;
        const gap = Math.sqrt(offsetX * offsetX + offsetY * offsetY) - width / 2;
        if (gap < shortest) shortest = gap;
    }
    return shortest;
}

/** For every place on a grid, how far along a stroke the nearest point of its path is (0..1). */
function alongStroke(path, gridSize) {
    return Float32Array.from({ length: gridSize * gridSize }, (_, cell) => {
        const x = (cell % gridSize + 0.5) / gridSize;
        const y = (Math.floor(cell / gridSize) + 0.5) / gridSize;
        let shortest = Infinity;
        let nearest = 0;
        for (let i = 1; i < path.length; i++) {
            const along = shareOfSegment(x, y, path[i - 1], path[i]);
            const offsetX = path[i - 1].x + (path[i].x - path[i - 1].x) * along - x;
            const offsetY = path[i - 1].y + (path[i].y - path[i - 1].y) * along - y;
            const gap = offsetX * offsetX + offsetY * offsetY;
            if (gap < shortest) { shortest = gap; nearest = i - 1 + along; }
        }
        return nearest / (path.length - 1);
    });
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { traceOutlines, simplifyLoop, nestLoops, signedArea, strokeMasks, alongStroke };
}
