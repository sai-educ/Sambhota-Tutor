const test = require('node:test');
const assert = require('node:assert/strict');
const { parseProgress, withResult } = require('../public/progress.js');

test('withResult keeps the best score and does not change the old progress', () => {
    const before = Object.freeze({ ཀ: 2 });
    assert.deepEqual(withResult(before, 'ཀ', 3), { ཀ: 3 });
    assert.deepEqual(withResult(before, 'ཀ', 1), { ཀ: 2 });
    assert.deepEqual(withResult(before, 'ཁ', 1), { ཀ: 2, ཁ: 1 });
    assert.deepEqual(withResult(before, 'ཁ', 0), { ཀ: 2 });
    assert.deepEqual(before, { ཀ: 2 });
});

test('parseProgress reads saved stars and ignores damaged data', () => {
    assert.deepEqual(parseProgress('{"ཀ":3,"ཁ":1}'), { ཀ: 3, ཁ: 1 });
    assert.deepEqual(parseProgress('{"ཀ":9,"ཁ":"2","ག":2}'), { ག: 2 });
    for (const bad of [null, '', 'not json', '[]', '5', 'null']) assert.deepEqual(parseProgress(bad), {});
});
