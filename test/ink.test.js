const test = require('node:test');
const assert = require('node:assert/strict');
const {
    MIN_POINT_DISTANCE, NIB_CONTRAST, INK_WIDTH_RANGE,
    inkWidthFor, nibFactor, pressureFactor, nextInkPoint, inkSegment
} = require('../public/ink.js');

const PEN = { baseWidth: 0.04, contrast: NIB_CONTRAST };

test('the pen writes wide horizontal strokes and narrow vertical ones', () => {
    assert.equal(nibFactor(1, 0, NIB_CONTRAST), 1);
    assert.equal(nibFactor(0, -1, NIB_CONTRAST), NIB_CONTRAST);
    const diagonal = nibFactor(1, 1, NIB_CONTRAST);
    assert.ok(diagonal > NIB_CONTRAST && diagonal < 1);
    assert.equal(nibFactor(0, 1, 1), 1, 'a round pen has no contrast');
});

test('only a stylus changes the ink with pressure', () => {
    assert.equal(pressureFactor('mouse', 0.5), 1);
    assert.equal(pressureFactor('touch', 1), 1);
    assert.equal(pressureFactor('pen', 0), 1);
    assert.ok(pressureFactor('pen', 0.1) < 1);
    assert.ok(pressureFactor('pen', 0.9) > 1);
});

test('ink is wider for characters with thicker strokes, within limits', () => {
    assert.ok(inkWidthFor(0.06) > inkWidthFor(0.028));
    assert.equal(inkWidthFor(0), INK_WIDTH_RANGE.min);
    assert.equal(inkWidthFor(1), INK_WIDTH_RANGE.max);
});

test('nextInkPoint skips hand jitter and keeps real movement', () => {
    const first = nextInkPoint(undefined, { x: 0.5, y: 0.5 }, PEN);
    assert.equal(first.width, PEN.baseWidth);
    assert.equal(nextInkPoint(first, { x: 0.5 + MIN_POINT_DISTANCE / 2, y: 0.5 }, PEN), null);
    assert.ok(nextInkPoint(first, { x: 0.52, y: 0.5 }, PEN));
});

test('ink width changes gradually when the pen turns', () => {
    let point = nextInkPoint(undefined, { x: 0.2, y: 0.2 }, PEN);
    const widths = [];
    for (let i = 1; i <= 30; i++) {
        point = nextInkPoint(point, { x: 0.2, y: 0.2 + i * 0.01 }, PEN);
        widths.push(point.width);
    }
    assert.ok(widths[0] > PEN.baseWidth * 0.9, 'no sudden jump');
    assert.ok(Math.abs(widths.at(-1) - PEN.baseWidth * NIB_CONTRAST) < 0.001, 'settles at the vertical width');
});

test('curve pieces join end to end and reach both ends of the stroke', () => {
    const points = [[0, 0], [0.1, 0.05], [0.2, 0], [0.3, 0.1]].map(([x, y]) => ({ x, y, width: 0.03 }));
    const pieces = points.map((_, i) => inkSegment(points, i));
    assert.deepEqual([pieces[0].from.x, pieces[0].from.y], [0, 0]);
    assert.deepEqual([pieces.at(-1).to.x, pieces.at(-1).to.y], [0.3, 0.1]);
    for (let i = 1; i < pieces.length; i++) assert.deepEqual(pieces[i].from, pieces[i - 1].to);
});
