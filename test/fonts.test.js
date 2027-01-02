const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { APP_TIBETAN, APP_LATIN, fontStylesheets, loadAnnouncedFont } = require('../public/fonts.js');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const readPublic = name => fs.readFileSync(path.join(PUBLIC_DIR, name), 'utf8');
const pages = fs.readdirSync(PUBLIC_DIR).filter(name => name.endsWith('.html'));

test('the font request covers every Tibetan character used in the app', () => {
    const sources = ['', '3d'].flatMap(folder => fs.readdirSync(path.join(PUBLIC_DIR, folder)).map(name => path.join(folder, name)))
        .filter(name => /\.(html|js|css)$/.test(name) && name !== 'fonts.js');
    const requested = new Set(APP_TIBETAN);
    for (const name of sources) {
        // The Tibetan half of the History page loads the complete font once it is shown.
        const shownFirst = readPublic(name).replace(/<(\w+)[^>]*\sdata-in="bo"[^>]*>[\s\S]*?<\/\1>/g, '');
        const missing = [...new Set(shownFirst.match(/[\u0F00-\u0FFF]/g) || [])].filter(c => !requested.has(c));
        assert.deepEqual(missing, [], `${name} uses characters missing from APP_TIBETAN in fonts.js`);
    }
});

test('the logo letters are part of the font request', () => {
    for (const letter of 'Sambhota') assert.ok(APP_LATIN.includes(letter), `"${letter}" is missing`);
});

test('every page loads fonts through fonts.js, before the stylesheet', () => {
    for (const page of pages) {
        const html = readPublic(page);
        const script = html.indexOf('src="fonts.js"');
        assert.ok(script !== -1, `${page} does not load fonts.js`);
        assert.ok(script < html.indexOf('href="style.css"'), `${page} should load fonts.js before style.css`);
    }
    assert.doesNotMatch(readPublic('style.css'), /@import/);
});

test('only the AI tutor, which can show any Tibetan text, asks for complete fonts', () => {
    const full = pages.filter(page => readPublic(page).includes('data-tibetan="full"'));
    assert.deepEqual(full, ['tutor.html']);
    assert.ok(fontStylesheets(false).filter(url => url.includes('Tibetan')).every(url => url.includes('&text=')));
    assert.ok(fontStylesheets(true).every(url => !url.includes('&text=')));
});

test('a font that Safari does not find at first is asked for again', async () => {
    const answers = [[], [], ['bold Tibetan']];
    const pauses = [];
    const faces = await loadAnnouncedFont(async () => answers.shift(), async ms => { pauses.push(ms); });
    assert.deepEqual(faces, ['bold Tibetan']);
    assert.equal(pauses.length, 2);
});

test('a font that never appears is given up after a few seconds', async () => {
    let waited = 0;
    const faces = await loadAnnouncedFont(async () => [], async ms => { waited += ms; });
    assert.deepEqual(faces, []);
    assert.ok(waited >= 1000 && waited <= 5000, `waited ${waited} ms`);
});
