const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../server.js');

let server;
let baseUrl;

test.before(async () => {
    server = app.listen(0);
    await new Promise(resolve => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(() => server.close());

test('serves the home page with security headers', async () => {
    const res = await fetch(`${baseUrl}/`);
    assert.equal(res.status, 200);
    assert.match(await res.text(), /Sambhota Tutor/);
    const csp = res.headers.get('content-security-policy');
    assert.match(csp, /script-src 'self'/);
    assert.match(csp, /connect-src 'self' https:\/\/generativelanguage\.googleapis\.com/);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-powered-by'), null);
});

test('serves pages without the .html extension', async () => {
    const res = await fetch(`${baseUrl}/practice`);
    assert.equal(res.status, 200);
    assert.match(await res.text(), /Practice Tracing/);
});

test('no longer accepts API keys on a server endpoint', async () => {
    const res = await fetch(`${baseUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'hi', apiKey: 'AIzaTEST' })
    });
    assert.equal(res.status, 404);
});

test('the Vercel deployment sends the same security headers as the Node server', async () => {
    const vercel = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'vercel.json'), 'utf8'));
    const headerRoute = (vercel.routes || []).find(route => route.headers && route.continue);
    assert.ok(headerRoute, 'vercel.json needs a catch-all route that adds headers and continues');
    assert.equal(headerRoute.src, '/(.*)');
    assert.equal(vercel.routes[0], headerRoute, 'the header route must come first so it applies to every file');

    const res = await fetch(`${baseUrl}/`);
    const expected = ['content-security-policy', 'x-content-type-options', 'referrer-policy', 'permissions-policy'];
    const configured = Object.fromEntries(Object.entries(headerRoute.headers).map(([k, v]) => [k.toLowerCase(), v]));
    expected.forEach(name => assert.equal(configured[name], res.headers.get(name), `${name} differs`));
});

test('public/vercel.json (used when Vercel serves the public/ folder) sends the same security headers', async () => {
    const fs = require('node:fs');
    const configPath = require('node:path').join(__dirname, '..', 'public', 'vercel.json');
    assert.ok(fs.existsSync(configPath), 'public/vercel.json is missing');
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const rule = (config.headers || []).find(entry => entry.source === '/(.*)');
    assert.ok(rule, 'public/vercel.json needs a headers rule for every path');
    const configured = Object.fromEntries(rule.headers.map(({ key, value }) => [key.toLowerCase(), value]));

    const res = await fetch(`${baseUrl}/`);
    ['content-security-policy', 'x-content-type-options', 'referrer-policy', 'permissions-policy']
        .forEach(name => assert.equal(configured[name], res.headers.get(name), `${name} differs`));
});
