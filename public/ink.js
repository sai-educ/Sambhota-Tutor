// Sambhota Tutor - ink for the writing engine.
//
// Raw pointer positions are joined with smooth curves instead of straight lines, and the pen
// behaves like the broad reed pen used for uchen script: wide on horizontal strokes, narrower
// on vertical ones. A stylus also responds to pressure.
//
// Everything except paintSegment is a pure function, tested in Node.
// Positions and widths are fractions of the canvas (0..1).

/** Pointer moves shorter than this are hand jitter and are skipped. */
const MIN_POINT_DISTANCE = 0.0025;

/** Vertical to horizontal stroke thickness, measured on the letters of Noto Serif Tibetan Bold. */
const NIB_CONTRAST = 0.68;

/** Ink width compared with the letter's own strokes, kept within a comfortable range. */
const INK_TO_STROKE_RATIO = 0.65;
const INK_WIDTH_RANGE = { min: 0.032, max: 0.05 };

/** Share of the previous width kept at each point, so the ink swells and thins gradually. */
const WIDTH_SMOOTHING = 0.75;

/** The horizontal pen width that suits a letter whose strokes have this median half-width. */
function inkWidthFor(medianRadius) {
    const wanted = medianRadius * 2 * INK_TO_STROKE_RATIO;
    return Math.min(Math.max(wanted, INK_WIDTH_RANGE.min), INK_WIDTH_RANGE.max);
}

/** Width factor for a pen moving in direction (dx, dy). `contrast` 1 means a round pen. */
function nibFactor(dx, dy, contrast) {
    const length = Math.hypot(dx, dy);
    if (length === 0) return 1;
    return contrast + (1 - contrast) * (Math.abs(dx) / length);
}

/** Only a stylus reports real pressure; a mouse or finger always writes at normal strength. */
function pressureFactor(pointerType, pressure) {
    if (pointerType !== 'pen' || !(pressure > 0)) return 1;
    return 0.7 + 0.6 * Math.min(pressure, 1);
}

/**
 * The next point of a stroke with its ink width, or null if the pen has hardly moved.
 * @param {{x:number, y:number, width:number}|undefined} previous last point of the stroke
 * @param {{x:number, y:number, pressure?:number, pointerType?:string}} raw
 * @param {{baseWidth:number, contrast:number}} pen
 */
function nextInkPoint(previous, raw, { baseWidth, contrast }) {
    const pressed = baseWidth * pressureFactor(raw.pointerType, raw.pressure);
    if (!previous) return { x: raw.x, y: raw.y, width: pressed };
    const dx = raw.x - previous.x;
    const dy = raw.y - previous.y;
    if (Math.hypot(dx, dy) < MIN_POINT_DISTANCE) return null;
    const target = pressed * nibFactor(dx, dy, contrast);
    const width = previous.width * WIDTH_SMOOTHING + target * (1 - WIDTH_SMOOTHING);
    return { x: raw.x, y: raw.y, width };
}

function midpoint(a, b) {
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

/**
 * The curve piece around point `i`: from halfway to the previous point to halfway to the next,
 * bending through the point itself. Neighbouring pieces join without corners. The first and
 * last pieces reach the ends of the stroke.
 */
function inkSegment(points, i) {
    const point = points[i];
    const from = i === 0 ? point : midpoint(points[i - 1], point);
    const to = i === points.length - 1 ? point : midpoint(point, points[i + 1]);
    return { from, control: point, to, width: point.width };
}

/** Paint one curve piece on a canvas that is `size` CSS pixels wide. */
function paintSegment(ctx, { from, control, to, width }, color, size) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width * size;
    ctx.beginPath();
    ctx.moveTo(from.x * size, from.y * size);
    ctx.quadraticCurveTo(control.x * size, control.y * size, to.x * size, to.y * size);
    ctx.stroke();
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        MIN_POINT_DISTANCE, NIB_CONTRAST, INK_WIDTH_RANGE,
        inkWidthFor, nibFactor, pressureFactor, nextInkPoint, inkSegment
    };
}
