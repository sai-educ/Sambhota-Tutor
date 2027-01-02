// The History page tells everything in English and in Tibetan, and credits every picture.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { languageFrom } = require('../public/history.js');

const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'history.html'), 'utf8');
const parts = [...html.matchAll(/<(\w+)([^>]*\sdata-in="(en|bo)"[^>]*)>([\s\S]*?)<\/\1>/g)]
    .map(([, tag, attributes, language, content]) => ({ tag, attributes, language, text: content.replace(/<[^>]+>/g, ' ') }));

test('the page is in English unless its address asks for Tibetan', () => {
    assert.equal(languageFrom(''), 'en');
    assert.equal(languageFrom('?lang=bo'), 'bo');
    assert.equal(languageFrom('?lang=fr'), 'en');
});

test('every English part is followed by the same part in Tibetan', () => {
    assert.ok(parts.length >= 40, `only ${parts.length} parts`);
    assert.equal(parts.length % 2, 0);
    for (let i = 0; i < parts.length; i += 2) {
        const [english, tibetan] = [parts[i], parts[i + 1]];
        assert.deepEqual([english.language, tibetan.language], ['en', 'bo'], english.text);
        assert.equal(tibetan.tag, english.tag, english.text);
        assert.match(tibetan.text, /[\u0F40-\u0FBC]/, `no Tibetan for: ${english.text}`);
    }
});

test('Tibetan parts are marked as Tibetan and hidden at first', () => {
    for (const { attributes, language, text } of parts) {
        const isTibetan = language === 'bo';
        assert.equal(/\slang="bo"/.test(attributes), isTibetan, text);
        assert.equal(/\shidden\b/.test(attributes), isTibetan, text);
    }
});

test('every picture is credited with its source and licence', () => {
    const images = [...html.matchAll(/<img[^>]*src="images\/history\/([^"]+)\.webp"/g)].map(match => match[1]);
    assert.equal(images.length, 7);
    for (const image of images) {
        const credit = html.match(new RegExp(`<li data-picture="${image}">([\\s\\S]*?)</li>`));
        assert.ok(credit, `${image} has no credit`);
        assert.match(credit[1], /href="https:\/\/commons\.wikimedia\.org\/wiki\/File:/, image);
        assert.match(credit[1], /CC0|CC BY|Public domain/, image);
    }
});
