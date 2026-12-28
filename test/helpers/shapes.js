// Simple shapes with known geometry, used to test the writing engine without a font.

const SHAPE_SIZE = 128;

/** A mask with the given rectangles filled. Rectangles are [left, top, right, bottom] in 0..1. */
function maskOf(rectangles, size = SHAPE_SIZE) {
    return Uint8Array.from({ length: size * size }, (_, i) => {
        const x = (i % size + 0.5) / size;
        const y = (Math.floor(i / size) + 0.5) / size;
        return rectangles.some(([l, t, r, b]) => x >= l && x <= r && y >= t && y <= b) ? 1 : 0;
    });
}

/** A straight stroke with a point every hundredth of the canvas. */
function line(x0, y0, x1, y1) {
    const steps = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) * 100));
    return Array.from({ length: steps + 1 }, (_, i) => ({
        x: x0 + ((x1 - x0) * i) / steps,
        y: y0 + ((y1 - y0) * i) / steps
    }));
}

// Like a simple letter: a head line across the top with a stem hanging from its right side.
const LETTER = [[0.3, 0.3, 0.7, 0.36], [0.62, 0.3, 0.68, 0.75]];
const LETTER_STROKES = [line(0.31, 0.33, 0.69, 0.33), line(0.65, 0.33, 0.65, 0.74)];

module.exports = { SHAPE_SIZE, maskOf, line, LETTER, LETTER_STROKES };
