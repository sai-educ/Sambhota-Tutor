const test = require('node:test');
const assert = require('node:assert/strict');
const { STROKE_PATHS } = require('../public/stroke-paths.js');
const { TIBETAN_ALPHABET, TIBETAN_VOWELS } = require('../public/data.js');

const HEAD_LINE_Y = -605;
/** ཡ is the only consonant without a head line of its own: it has three separate heads. */
const NO_HEAD_LINE = ['ཡ'];

test('every consonant and every vowel combination on the practice page has strokes', () => {
    const expected = [
        ...TIBETAN_ALPHABET.map(l => l.letter),
        ...TIBETAN_VOWELS.flatMap(v => [v.withA, `ཀ${v.sign}`])
    ];
    assert.deepEqual(Object.keys(STROKE_PATHS).sort(), expected.sort());
});

test('strokes are lists of at least two points in font units', () => {
    for (const [char, strokes] of Object.entries(STROKE_PATHS)) {
        assert.ok(strokes.length >= 2, `${char} has too few strokes`);
        for (const points of strokes) {
            assert.ok(points.length >= 2, `${char} has a stroke with one point`);
            for (const [x, y] of points) {
                assert.ok(Number.isInteger(x) && x >= 0 && x <= 950, `${char}: x ${x}`);
                assert.ok(Number.isInteger(y) && y >= -1150 && y <= 500, `${char}: y ${y}`);
            }
        }
    }
});

test('letters start with the head line, written from left to right', () => {
    for (const { letter } of TIBETAN_ALPHABET.filter(l => !NO_HEAD_LINE.includes(l.letter))) {
        const [start, end] = STROKE_PATHS[letter][0];
        assert.equal(start[1], HEAD_LINE_Y, `${letter} should start on the head line`);
        assert.equal(end[1], HEAD_LINE_Y, `${letter} should keep to the head line`);
        assert.ok(end[0] > start[0], `${letter}: the head line goes from left to right`);
    }
});

test('a vowel sign is written after its letter', () => {
    for (const { withA, sign, position } of TIBETAN_VOWELS) {
        for (const char of [withA, `ཀ${sign}`]) {
            const strokes = STROKE_PATHS[char];
            const base = STROKE_PATHS[char[0]];
            assert.equal(strokes.length, base.length + 1, `${char} adds one stroke`);
            const middle = strokes[strokes.length - 1][Math.floor(strokes[strokes.length - 1].length / 2)][1];
            assert.ok(position === 'above' ? middle < HEAD_LINE_Y : middle > 0, `${char}: sign ${position}`);
        }
    }
});
