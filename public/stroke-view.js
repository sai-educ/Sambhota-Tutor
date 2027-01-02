// Sambhota Tutor - draws strokes: finished ink, the stroke to write next, and the animation that
// shows how a letter is written. Depends on stroke-guide.js and letter-shapes.js.

const STROKE_COLORS = { ink: '#1D1D1F', guide: '#0071E3', onGuide: '#FFFFFF' };
const WRITING_SPEED = 0.6;         // canvas widths per second: slow enough to follow
const SHORTEST_STROKE_S = 0.45;
const PAUSE_BETWEEN_STROKES_S = 0.3;
const BADGE_RADIUS = 0.032;

let inkLayer = null;               // off-screen canvas for trimming ink to the letter

/** A cleared off-screen canvas that matches the one being drawn on. */
function clearedInkLayer(ctx) {
    inkLayer = inkLayer || document.createElement('canvas').getContext('2d');
    inkLayer.canvas.width = ctx.canvas.width;    // setting the size also clears it
    inkLayer.canvas.height = ctx.canvas.height;
    inkLayer.setTransform(ctx.getTransform());
    inkLayer.lineCap = 'round';
    inkLayer.lineJoin = 'round';
    return inkLayer;
}

/**
 * Perfect ink for strokes, trimmed to the shape of the letter.
 * @param {Array<{index:number, share:number}>} written which strokes, and how much of each (0..1)
 */
function drawWrittenStrokes(ctx, char, glyph, written, size, color = STROKE_COLORS.ink) {
    if (written.length === 0) return;
    const layer = clearedInkLayer(ctx);
    layer.strokeStyle = color;
    written.forEach(({ index, share }) => {
        const path = glyph.paths[index];
        const last = Math.round((path.length - 1) * share);
        for (let i = 1; i <= last; i++) {
            layer.lineWidth = glyph.penWidths[index][i] * size;
            layer.beginPath();
            layer.moveTo(path[i - 1].x * size, path[i - 1].y * size);
            layer.lineTo(path[i].x * size, path[i].y * size);
            layer.stroke();
        }
    });
    layer.globalCompositeOperation = 'destination-in';
    fillLetter(layer, char, glyph.layout, size, '#000');
    ctx.drawImage(layer.canvas, 0, 0, size, size);
}

function fillLetter(ctx, char, layout, size, color) {
    ctx.font = fontAt(layout.fontPx * size);
    ctx.fillStyle = color;
    ctx.fillText(char, layout.x * size, layout.y * size);
}

/** A numbered dot where a stroke starts. */
function drawBadge(ctx, point, number, size) {
    const radius = Math.max(BADGE_RADIUS * size, 10);
    ctx.save();
    ctx.fillStyle = STROKE_COLORS.guide;
    ctx.strokeStyle = STROKE_COLORS.onGuide;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(point.x * size, point.y * size, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = STROKE_COLORS.onGuide;
    ctx.font = `700 ${Math.round(radius * 1.25)}px -apple-system, Inter, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(number), point.x * size, point.y * size + radius * 0.08);
    ctx.restore();
}

/** Show the stroke to write next: a numbered dot to start from and an arrow to follow. */
function drawNextStroke(ctx, path, from, number, size) {
    const length = pathLength(path);
    const count = Math.max(2, Math.round((length - from) * 60));
    const points = pathBetween(path, from, length, count).map(p => ({ x: p.x * size, y: p.y * size }));
    const tip = points[points.length - 1];
    const before = points[Math.max(points.length - 4, 0)];
    const angle = Math.atan2(tip.y - before.y, tip.x - before.x);
    const head = size * 0.035;
    ctx.save();
    ctx.strokeStyle = STROKE_COLORS.guide;
    ctx.fillStyle = STROKE_COLORS.guide;
    ctx.lineWidth = Math.max(size * 0.008, 2);
    ctx.setLineDash([size * 0.02, size * 0.018]);
    ctx.beginPath();
    points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
    ctx.translate(tip.x, tip.y);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(head * 0.5, 0);
    ctx.lineTo(-head * 0.6, -head * 0.6);
    ctx.lineTo(-head * 0.6, head * 0.6);
    ctx.fill();
    ctx.restore();
    drawBadge(ctx, pathBetween(path, from, length, 2)[0], number, size);
}

/** Number every stroke at its start. Starts that almost touch are moved apart along the stroke. */
function drawStrokeNumbers(ctx, paths, size) {
    const placed = [];
    const isFree = point => placed.every(p => Math.hypot(p.x - point.x, p.y - point.y) > BADGE_RADIUS * 2.2);
    paths.forEach((path, i) => {
        const spot = path.slice(0, Math.ceil(path.length / 2)).find(isFree) || path[0];
        placed.push(spot);
        drawBadge(ctx, spot, i + 1, size);
    });
}

/** Starts and ends gently, like a hand. */
function easeStroke(t) {
    return t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t);
}

/**
 * Write strokes one after another.
 * @param {number[]} indices which strokes to write
 * @param {(written:Array<{index:number, share:number}>) => void} onFrame
 * @param {() => void} onDone
 * @returns {() => void} stops the animation
 */
function playStrokes(paths, indices, onFrame, onDone) {
    const durations = indices.map(i => Math.max(pathLength(paths[i]) / WRITING_SPEED, SHORTEST_STROKE_S));
    let request = 0;
    let startTime = null;
    const frame = now => {
        if (startTime === null) startTime = now;
        let elapsed = (now - startTime) / 1000;
        const written = [];
        for (let i = 0; i < indices.length && elapsed > 0; i++) {
            written.push({ index: indices[i], share: easeStroke(Math.min(elapsed / durations[i], 1)) });
            elapsed -= durations[i] + PAUSE_BETWEEN_STROKES_S;
        }
        onFrame(written);
        const isDone = written.length === indices.length && written[written.length - 1].share === 1;
        if (isDone) onDone();
        else request = requestAnimationFrame(frame);
    };
    request = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(request);
}
