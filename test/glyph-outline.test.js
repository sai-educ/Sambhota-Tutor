const test = require('node:test');
const assert = require('node:assert/strict');
const {
    traceOutlines, simplifyLoop, nestLoops, signedArea, strokeMasks, alongStroke
} = require('../public/glyph-outline.js');
const { line } = require('./helpers/shapes.js');

const SIZE = 64;
/** A picture (0..1 per pixel) that is 1 wherever `isInside` says so. */
const picture = isInside => Float32Array.from({ length: SIZE * SIZE }, (_, i) =>
    (isInside((i % SIZE + 0.5) / SIZE, (Math.floor(i / SIZE) + 0.5) / SIZE) ? 1 : 0));
const square = picture((x, y) => x > 0.25 && x < 0.75 && y > 0.25 && y < 0.75);

test('traceOutlines finds the edge of a shape, to scale', () => {
    const loops = traceOutlines(square, SIZE);
    assert.equal(loops.length, 1);
    assert.ok(Math.abs(Math.abs(signedArea(loops[0])) - 0.25) < 0.005);
    loops[0].forEach(p => assert.ok(p.x > 0.24 && p.x < 0.76 && p.y > 0.24 && p.y < 0.76));
});

test('traceOutlines uses soft edges to place the outline between pixels', () => {
    // The right-most column of the shape is only half covered, so its edge moves in by half a pixel.
    const soft = Float32Array.from(square, (v, i) => (v && i % SIZE === 47 ? 0.75 : v));
    const right = loops => Math.max(...loops[0].map(p => p.x));
    assert.ok(right(traceOutlines(soft, SIZE)) < right(traceOutlines(square, SIZE)));
});

test('a hole runs the other way round and belongs to the shape around it', () => {
    const ring = picture((x, y) => Math.hypot(x - 0.5, y - 0.5) < 0.4 && Math.hypot(x - 0.5, y - 0.5) > 0.2);
    const loops = traceOutlines(ring, SIZE);
    assert.equal(loops.length, 2);
    assert.ok(signedArea(loops[0]) * signedArea(loops[1]) < 0);
    const shapes = nestLoops(loops);
    assert.equal(shapes.length, 1);
    assert.equal(shapes[0].holes.length, 1);
    assert.ok(Math.abs(signedArea(shapes[0].outline)) > Math.abs(signedArea(shapes[0].holes[0])));
});

test('separate pieces stay separate, and specks are dropped', () => {
    const two = picture((x, y) => y > 0.3 && y < 0.7 && ((x > 0.1 && x < 0.3) || (x > 0.6 && x < 0.9)));
    two[5 * SIZE + 5] = 1;
    assert.equal(nestLoops(traceOutlines(two, SIZE)).length, 2);
});

test('simplifyLoop keeps corners and drops points on straight sides', () => {
    const [loop] = traceOutlines(square, SIZE);
    const simple = simplifyLoop(loop, 0.01);
    assert.ok(simple.length >= 4 && simple.length <= 8, `${simple.length} points`);
    assert.ok(Math.abs(Math.abs(signedArea(simple)) - 0.25) < 0.01);
});

test('strokes overlap where they meet, and together they hold all the ink', () => {
    const letter = picture((x, y) => (y > 0.2 && y < 0.3 && x > 0.1 && x < 0.9) || (x > 0.45 && x < 0.55 && y > 0.2 && y < 0.9));
    const paths = [line(0.1, 0.25, 0.9, 0.25), line(0.5, 0.25, 0.5, 0.9)];
    const widths = paths.map(path => path.map(() => 0.11));
    const [head, stem] = strokeMasks(letter, SIZE, paths, widths);
    const at = (mask, x, y) => mask[Math.floor(y * SIZE) * SIZE + Math.floor(x * SIZE)];
    assert.ok(at(head, 0.5, 0.25) === 1 && at(stem, 0.5, 0.25) === 1, 'both pens cross here');
    assert.ok(at(head, 0.5, 0.6) === 0 && at(stem, 0.5, 0.6) === 1);
    assert.ok(at(head, 0.2, 0.25) === 1 && at(stem, 0.2, 0.25) === 0);
    letter.forEach((ink, i) => assert.ok(Math.max(head[i], stem[i]) >= ink * 0.99, 'no ink is lost'));
});

test('a stroke does not swallow others where the letter is thick', () => {
    const letter = picture((x, y) => (y > 0.2 && y < 0.3 && x > 0.1 && x < 0.9) || (x > 0.4 && x < 0.6 && y > 0.2 && y < 0.9));
    const paths = [line(0.1, 0.25, 0.9, 0.25), line(0.5, 0.25, 0.5, 0.9)];
    const widths = [paths[0].map(p => (Math.abs(p.x - 0.5) < 0.1 ? 0.3 : 0.1)), paths[1].map(() => 0.21)];
    const [head] = strokeMasks(letter, SIZE, paths, widths);
    assert.equal(head[Math.floor(0.36 * SIZE) * SIZE + SIZE / 2], 0);
});

test('ink wider than the pen goes, in one piece, to the nearest stroke', () => {
    // A head line whose left end is much thicker than the rest, and a stem far to the right.
    const letter = picture((x, y) => (y > 0.2 && y < 0.3 && x > 0.1 && x < 0.9) || (x > 0.1 && x < 0.2 && y > 0.2 && y < 0.45)
        || (x > 0.7 && x < 0.8 && y > 0.2 && y < 0.9));
    const paths = [line(0.1, 0.25, 0.9, 0.25), line(0.75, 0.25, 0.75, 0.9)];
    const [head, stem] = strokeMasks(letter, SIZE, paths, paths.map(path => path.map(() => 0.1)));
    const at = (mask, x, y) => mask[Math.floor(y * SIZE) * SIZE + Math.floor(x * SIZE)];
    assert.equal(at(head, 0.15, 0.42), 1);
    assert.equal(at(stem, 0.15, 0.42), 0);
});

test('alongStroke grows from 0 where the pen starts to 1 where it lifts', () => {
    const GRID = 32;
    const along = alongStroke(line(0.1, 0.5, 0.9, 0.5), GRID);
    const at = (x, y) => along[Math.floor(y * GRID) * GRID + Math.floor(x * GRID)];
    assert.ok(at(0.05, 0.5) < 0.05);
    assert.ok(Math.abs(at(0.5, 0.4) - 0.5) < 0.05);
    assert.ok(at(0.95, 0.5) > 0.95);
});
