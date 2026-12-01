// Integrity checks for the Tibetan letter data shown to learners.
// Run with: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { TIBETAN_ALPHABET, TIBETAN_VOWELS, TIBETAN_NUMBERS } = require('../public/data.js');

// The 30 consonants in traditional (ka-kha) order.
const TRADITIONAL_ORDER = 'ཀཁགངཅཆཇཉཏཐདནཔཕབམཙཚཛཝཞཟའཡརལཤསཧཨ';
// Letters pronounced with a high tone in Central (Lhasa) Tibetan; the rest are low.
const HIGH_TONE = new Set([...'ཀཁཅཆཏཐཔཕཙཚཤསཧཨ']);
const TIBETAN_BLOCK = /^[ༀ-࿿]+$/;

test('has the 30 consonants in traditional order', () => {
    assert.equal(TIBETAN_ALPHABET.length, 30);
    assert.equal(TIBETAN_ALPHABET.map(l => l.letter).join(''), TRADITIONAL_ORDER);
    TIBETAN_ALPHABET.forEach((l, i) => assert.equal(l.order, i + 1));
});

test('each consonant is a single Tibetan base-letter code point', () => {
    for (const { letter } of TIBETAN_ALPHABET) {
        const codePoints = [...letter];
        assert.equal(codePoints.length, 1, `${letter} should be one code point`);
        const cp = letter.codePointAt(0);
        assert.ok(cp >= 0x0F40 && cp <= 0x0F6C, `${letter} is outside the consonant range`);
    }
});

test('tone matches the traditional high/low classes', () => {
    for (const l of TIBETAN_ALPHABET) {
        const expected = HIGH_TONE.has(l.letter) ? 'high' : 'low';
        assert.equal(l.tone, expected, `${l.letter} (${l.wylie}) should be ${expected} tone`);
    }
});

test('every consonant has Wylie and a sound hint', () => {
    for (const l of TIBETAN_ALPHABET) {
        assert.ok(l.wylie, `${l.letter} is missing wylie`);
        assert.ok(l.sound, `${l.letter} is missing sound hint`);
    }
});

test('every example word actually contains its letter', () => {
    for (const l of TIBETAN_ALPHABET) {
        const ex = l.example;
        assert.ok(ex.tibetan.includes(l.letter), `${l.letter}: example ${ex.tibetan} does not contain the letter`);
        assert.match(ex.tibetan, TIBETAN_BLOCK, `${l.letter}: example has non-Tibetan characters`);
        assert.ok(ex.wylie && ex.phonetic && ex.meaning, `${l.letter}: example is incomplete`);
    }
});

test('an example that does not start with its letter explains the root letter', () => {
    for (const l of TIBETAN_ALPHABET) {
        if (!l.example.tibetan.startsWith(l.letter)) {
            assert.ok(l.example.note, `${l.letter}: ${l.example.tibetan} needs a note about the prefix`);
        }
    }
});

test('example Wylie contains the letter Wylie', () => {
    for (const l of TIBETAN_ALPHABET) {
        const consonant = l.wylie.replace(/a$/, '');
        assert.ok(l.example.wylie.includes(consonant), `${l.letter}: ${l.example.wylie} lacks "${consonant}"`);
    }
});

test('has the four vowel signs as single combining marks', () => {
    const expected = ['ི', 'ུ', 'ེ', 'ོ'];
    assert.deepEqual(TIBETAN_VOWELS.map(v => v.sign), expected);
    assert.deepEqual(TIBETAN_VOWELS.map(v => v.wylie), ['i', 'u', 'e', 'o']);
    assert.deepEqual(TIBETAN_VOWELS.map(v => v.nameTibetan), ['གི་གུ', 'ཞབས་ཀྱུ', 'འགྲེང་བུ', 'ན་རོ']);
    for (const v of TIBETAN_VOWELS) {
        assert.ok(['above', 'below'].includes(v.position));
        assert.equal(v.withA, 'ཨ' + v.sign);
    }
});

test('numerals map to the correct Tibetan digit code points', () => {
    assert.equal(TIBETAN_NUMBERS.length, 11);
    TIBETAN_NUMBERS.forEach((n, i) => {
        assert.equal(n.value, i);
        const expected = String(n.value)
            .split('')
            .map(d => String.fromCodePoint(0x0F20 + Number(d)))
            .join('');
        assert.equal(n.numeral, expected, `numeral for ${n.value}`);
        assert.match(n.word, TIBETAN_BLOCK);
        assert.ok(n.wylie && n.phonetic && n.english);
    });
});
