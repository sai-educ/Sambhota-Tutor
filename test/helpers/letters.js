// Letters laid out without a font, and simulated handwriting, for testing stroke guidance.

const { STROKE_PATHS } = require('../../public/stroke-paths.js');
const { layoutGlyph, REF_FONT_PX } = require('../../public/trace-core.js');
const { buildStrokes } = require('../../public/stroke-guide.js');

const FONT_UNITS = 1000;
const HALF_STROKE = 70;   // font units from the middle of a stroke to its edge
const BOX = { maxWidthRatio: 0.72, maxHeightRatio: 0.72 };

/** The strokes of a character placed on the canvas, sized as if the font had drawn it. */
function strokesOf(char) {
    const points = STROKE_PATHS[char].flat();
    const em = value => (value * REF_FONT_PX) / FONT_UNITS;
    const glyph = {
        left: -em(Math.min(...points.map(p => p[0])) - HALF_STROKE),
        right: em(Math.max(...points.map(p => p[0])) + HALF_STROKE),
        ascent: -em(Math.min(...points.map(p => p[1])) - HALF_STROKE),
        descent: em(Math.max(...points.map(p => p[1])) + HALF_STROKE)
    };
    return buildStrokes(STROKE_PATHS[char], layoutGlyph(glyph, glyph, 1, BOX));
}

/** Repeatable random numbers, so a failing test fails every time. */
function seededRandom(seed) {
    let value = seed;
    return () => {
        value = (value * 1664525 + 1013904223) % 4294967296;
        return value / 4294967296;
    };
}

/** A stroke as an unsteady hand would write it: shifted a little, with a slow wobble. */
function handwrite(path, random, wobble) {
    const shift = { x: (random() - 0.5) * wobble, y: (random() - 0.5) * wobble };
    const phase = random() * Math.PI * 2;
    return path.map((p, i) => ({
        x: p.x + shift.x + Math.sin(phase + i / 7) * wobble * 0.5,
        y: p.y + shift.y + Math.cos(phase + i / 9) * wobble * 0.5
    }));
}

module.exports = { strokesOf, seededRandom, handwrite };
