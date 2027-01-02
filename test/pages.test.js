// Checks that hold for every page: its files exist, and its structure works without a mouse or eyes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const pages = fs.readdirSync(PUBLIC_DIR).filter(name => name.endsWith('.html'));
const read = name => fs.readFileSync(path.join(PUBLIC_DIR, name), 'utf8');
const all = (html, pattern) => [...html.matchAll(pattern)].map(match => match[1]);

test('every local file a page refers to exists', () => {
    for (const page of pages) {
        const links = all(read(page), /(?:src|href)="([^"]+)"/g).filter(link => !/^(https?:|data:|#)/.test(link));
        for (const link of links) {
            const file = link.split(/[?#]/)[0];
            assert.ok(fs.existsSync(path.join(PUBLIC_DIR, file)), `${page} refers to ${link}, which does not exist`);
        }
    }
});

test('scripts on the same page do not use the same global name', () => {
    for (const page of pages) {
        const scripts = all(read(page), /<script src="([^":]+)"/g);
        const names = scripts.flatMap(script => all(read(script), /^(?:async )?(?:function|const|let|class) (\w+)/gm));
        const repeated = names.filter((name, i) => names.indexOf(name) !== i);
        assert.ok(names.length > 0, `${page} loads no scripts`);
        assert.deepEqual(repeated, [], page);
    }
});

test('modules import only files that exist', () => {
    const folder = path.join(PUBLIC_DIR, '3d');
    for (const name of fs.readdirSync(folder)) {
        const code = fs.readFileSync(path.join(folder, name), 'utf8');
        for (const target of all(code, /(?:from|import\()\s*'([^']+)'/g)) {
            assert.ok(fs.existsSync(path.join(folder, target)), `3d/${name} imports ${target}`);
        }
    }
});

test('every page has one title heading, a skip link and the same menu', () => {
    const links = html => all(html.match(/<ul class="nav-links">[\s\S]*?<\/ul>/)[0], /href="([^"]+)"/g);
    for (const page of pages) {
        const html = read(page);
        assert.equal(all(html, /<(h1)\b/g).length, 1, `${page} needs exactly one h1`);
        assert.match(html, /class="skip-link"/, page);
        assert.match(html, /<main id="main"/, page);
        assert.deepEqual(links(html), links(read('index.html')), page);
    }
});

test('pages keep styles in stylesheets and scripts in files', () => {
    for (const page of pages) {
        assert.doesNotMatch(read(page), /\sstyle="/, `${page} has an inline style`);
        assert.doesNotMatch(read(page), /<script(?![^>]*\ssrc=)/, `${page} has an inline script, which the security policy blocks`);
    }
});

test('images are WebP files with a description and their true size', () => {
    const images = pages.flatMap(page => read(page).match(/<img[^>]*>/g) || []);
    assert.equal(images.length, 9);
    for (const image of images) {
        const attribute = name => (image.match(new RegExp(`${name}="([^"]*)"`)) || [])[1];
        assert.ok(attribute('alt'), image);
        const file = fs.readFileSync(path.join(PUBLIC_DIR, attribute('src')));
        assert.equal(file.toString('latin1', 8, 12), 'WEBP', image);
        const [width, height] = [file.readUInt16LE(26) & 0x3fff, file.readUInt16LE(28) & 0x3fff];
        assert.equal(Number(attribute('width')), width, image);
        assert.equal(Number(attribute('height')), height, image);
    }
});

test('the About page names both makers and explains what an OER is', () => {
    const html = read('about.html');
    const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    assert.match(text, /Sai Gattupalli, Ph\.D\. Culturally-responsive Learning Technology/);
    for (const portrait of html.match(/<img[^>]*>/g)) assert.match(portrait, /width="(\d+)" height="\1"/, 'portraits are square');
    assert.match(text, /Rinchen Khar Doctoral Candidate, Early Childhood Education/);
    assert.match(html, /<a href="https:\/\/www\.library\.umass\.edu\/open-educational-resources\/" target="_blank"/);
});
