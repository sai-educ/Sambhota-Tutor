// Sambhota Tutor - letter shapes: measures each character once and draws the tracing guide.
//
// Letters come from the same Tibetan font the learner reads, so every shape is correct.
// Depends on glyph-geometry.js, trace-core.js, ink.js, stroke-paths.js and stroke-guide.js.

const TRACE_FONT = '"Noto Serif Tibetan", "Jomolhari", "Kailasa", "Microsoft Himalaya", serif';
const TRACE_WEIGHT = 700;          // bold strokes are easier to trace with a finger
const REFERENCE_GLYPH = 'ཀ';
const GLYPH_BOX = { maxWidthRatio: 0.72, maxHeightRatio: 0.72 };
const LOWEST_GUIDE_LINE = 0.95;    // a short letter is drawn large, so its base line may be off the canvas
const STROKE_FIT = { tolerance: 0.01, share: 0.97 };
const PEN_TO_STROKE_RATIO = 1.3;   // a little wider than the stroke, then trimmed to the letter
const ROUND_PEN = 1;               // numerals have even strokes, so they get a pen without contrast
const GUIDE_COLORS = {
    missed: 'rgba(217, 119, 6, 0.75)',
    guideFill: 'rgba(139, 69, 19, 0.18)',
    guideOutline: 'rgba(139, 69, 19, 0.55)',
    guideLine: '#E2D3C5'
};

const glyphCache = new Map();      // character -> { layout, model, pen, paths, penWidths }
let analysisCtx = null;

/** One small off-screen canvas, reused for every letter. */
function createAnalysisContext() {
    const canvas = document.createElement('canvas');
    canvas.width = ANALYSIS_SIZE;
    canvas.height = ANALYSIS_SIZE;
    return canvas.getContext('2d', { willReadFrequently: true });
}

/** Layout and geometry of a character. Independent of canvas size, so each is worked out once. */
function glyphFor(item) {
    const cached = glyphCache.get(item.char);
    if (cached) return cached;

    analysisCtx = analysisCtx || createAnalysisContext();
    const ctx = analysisCtx;
    const metrics = measure(ctx, item.char);
    const reference = item.isNumber ? metrics : measure(ctx, REFERENCE_GLYPH);
    const layout = layoutGlyph(metrics, reference, 1, GLYPH_BOX);
    const model = buildGlyphModel(rasterizeGlyph(ctx, item.char, layout), ANALYSIS_SIZE);
    const glyph = {
        layout,
        model,
        pen: { baseWidth: inkWidthFor(model.medianRadius), contrast: item.isNumber ? ROUND_PEN : NIB_CONTRAST },
        ...strokesFor(item.char, layout, model)
    };
    glyphCache.set(item.char, glyph);
    return glyph;
}

/**
 * The strokes of a character in writing order, and how wide the pen is along each of them.
 * `paths` is null for numerals, and when the device's own font is in use: the strokes were drawn
 * for Noto Serif Tibetan, and a guide that misses the letter would teach the wrong thing.
 */
function strokesFor(char, layout, model) {
    const strokes = STROKE_PATHS[char];
    if (!strokes) return { paths: null, penWidths: null };
    const paths = buildStrokes(strokes, layout);
    const points = paths.flat();
    const onLetter = points.filter(p => distanceOutside(model, p.x, p.y) <= STROKE_FIT.tolerance);
    if (onLetter.length < points.length * STROKE_FIT.share) return { paths: null, penWidths: null };
    const penWidths = paths.map(path => path.map(p => strokeWidthAt(model, p) * PEN_TO_STROKE_RATIO));
    return { paths, penWidths };
}

/** Thickness of the letter's stroke at the centreline point nearest to `point`. */
function strokeWidthAt(model, point) {
    let nearest = 0;
    let shortest = Infinity;
    for (let i = 0; i < model.count; i++) {
        const gap = (model.x[i] - point.x) ** 2 + (model.y[i] - point.y) ** 2;
        if (gap < shortest) { shortest = gap; nearest = i; }
    }
    return model.radius[nearest] * 2;
}

function fontAt(px) {
    return `${TRACE_WEIGHT} ${px}px ${TRACE_FONT}`;
}

function measure(ctx, text) {
    ctx.font = fontAt(REF_FONT_PX);
    const m = ctx.measureText(text);
    return {
        left: m.actualBoundingBoxLeft,
        right: m.actualBoundingBoxRight,
        ascent: m.actualBoundingBoxAscent,
        descent: m.actualBoundingBoxDescent
    };
}

function rasterizeGlyph(ctx, char, layout) {
    const HALF_OPAQUE = 128;
    ctx.clearRect(0, 0, ANALYSIS_SIZE, ANALYSIS_SIZE);
    ctx.font = fontAt(layout.fontPx * ANALYSIS_SIZE);
    ctx.fillStyle = '#000';
    ctx.fillText(char, layout.x * ANALYSIS_SIZE, layout.y * ANALYSIS_SIZE);
    const { data } = ctx.getImageData(0, 0, ANALYSIS_SIZE, ANALYSIS_SIZE);
    const mask = new Uint8Array(ANALYSIS_SIZE * ANALYSIS_SIZE);
    for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4 + 3] >= HALF_OPAQUE ? 1 : 0;
    return mask;
}

/** Head line and base line, as on Tibetan handwriting practice sheets. */
function drawGuideLines(ctx, { headY, baseY }, size) {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-over';
    ctx.strokeStyle = GUIDE_COLORS.guideLine;
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 6]);
    [headY, baseY].filter(y => y <= LOWEST_GUIDE_LINE).forEach(y => {
        ctx.beginPath();
        ctx.moveTo(size * 0.05, y * size);
        ctx.lineTo(size * 0.95, y * size);
        ctx.stroke();
    });
    ctx.restore();
}

/**
 * The shaded letter with a dashed outline. Letters are built from overlapping pieces in the
 * font, so the outline is drawn first and its inside removed; no dashes cross the letter.
 */
function drawLetter(ctx, char, layout, size) {
    const OUTLINE_WIDTH = 1.5;
    const x = layout.x * size;
    const y = layout.y * size;
    ctx.save();
    ctx.font = fontAt(layout.fontPx * size);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'butt';
    ctx.lineWidth = OUTLINE_WIDTH * 2;
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = GUIDE_COLORS.guideOutline;
    ctx.strokeText(char, x, y);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#000';
    ctx.fillText(char, x, y);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = GUIDE_COLORS.guideFill;
    ctx.fillText(char, x, y);
    ctx.restore();
}

/** Mark the strokes the learner left out. */
function drawMissedParts(ctx, model, covered, size) {
    ctx.fillStyle = GUIDE_COLORS.missed;
    ctx.beginPath();
    for (let i = 0; i < model.count; i++) {
        if (covered[i]) continue;
        const x = model.x[i] * size;
        const y = model.y[i] * size;
        const radius = Math.max(model.radius[i] * size * 0.5, 2);
        ctx.moveTo(x + radius, y);
        ctx.arc(x, y, radius, 0, Math.PI * 2);
    }
    ctx.fill();
}
