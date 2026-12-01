// Builds the Sambhota Tutor working paper with headless Google Chrome.
//
//   1. Captures figure screenshots from the running app (npm start, http://localhost:3000).
//   2. Exports the visual abstract and the architecture diagram as high-resolution PNGs
//      (used by the LaTeX/LNCS version of the paper).
//   3. Prints paper.html to PDF after all web fonts (including Noto Serif Tibetan) have loaded.
//
// Usage (from the repository root, with the app running):
//   node paper/working-paper/build.mjs            # figures + PDF
//   node paper/working-paper/build.mjs --pdf-only # skip app screenshots
//
// Environment: CHROME_PATH (default: macOS Google Chrome), APP_URL (default http://localhost:3000).

import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const APP_URL = process.env.APP_URL || 'http://localhost:3000';
const DEBUG_PORT = 9333;
const PAPER_HTML = path.join(HERE, 'paper.html');
const OUTPUT_PDF = path.join(HERE, 'Sambhota-Tutor-Working-Paper.pdf');
const VISUAL_ABSTRACT_PNG = path.join(HERE, 'visual-abstract.png');
const ARCHITECTURE_PNG = path.join(HERE, 'figures', 'architecture.png');
const FIGURES = path.join(HERE, 'figures');
const STARTUP_TIMEOUT_MS = 15000;
const SETTLE_MS = 400;
const NO_MOTION_CSS = '*{animation:none!important;transition:none!important}';

const PAGE_LOAD_TIMEOUT_MS = 30000;

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

function withTimeout(promise, ms, message) {
    let timer;
    const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), ms);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// ---------------------------------------------------------------------------
// Minimal Chrome DevTools Protocol client (Node 22 has a global WebSocket)
// ---------------------------------------------------------------------------

async function waitForChrome() {
    const deadline = Date.now() + STARTUP_TIMEOUT_MS;
    while (Date.now() < deadline) {
        try {
            const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/version`);
            if (res.ok) return;
        } catch {
            // not up yet
        }
        await sleep(200);
    }
    throw new Error('Chrome did not start its DevTools endpoint in time.');
}

async function openPage() {
    const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/new?about:blank`, { method: 'PUT' });
    if (!res.ok) throw new Error(`Could not open a Chrome tab (HTTP ${res.status}).`);
    const { webSocketDebuggerUrl } = await res.json();

    const ws = new WebSocket(webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
        ws.onopen = resolve;
        ws.onerror = () => reject(new Error('Could not connect to Chrome.'));
    });

    let nextId = 0;
    const pending = new Map();
    const waiters = [];
    ws.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.id && pending.has(msg.id)) {
            const { resolve, reject } = pending.get(msg.id);
            pending.delete(msg.id);
            if (msg.error) reject(new Error(`${msg.error.message}`));
            else resolve(msg.result);
            return;
        }
        waiters.filter(w => w.method === msg.method).forEach(w => {
            waiters.splice(waiters.indexOf(w), 1);
            w.resolve(msg.params);
        });
    };

    const send = (method, params = {}) => new Promise((resolve, reject) => {
        nextId += 1;
        pending.set(nextId, { resolve, reject });
        ws.send(JSON.stringify({ id: nextId, method, params }));
    });
    const once = (method) => new Promise(resolve => waiters.push({ method, resolve }));

    async function evaluate(expression) {
        const { result, exceptionDetails } = await send('Runtime.evaluate', {
            expression, awaitPromise: true, returnByValue: true
        });
        if (exceptionDetails) {
            throw new Error(`Page script failed: ${exceptionDetails.exception?.description || exceptionDetails.text}`);
        }
        return result.value;
    }

    await send('Page.enable');
    await send('Runtime.enable');

    async function load(url, { width = 1200, height = 900, scale = 2 } = {}) {
        await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
        const loaded = once('Page.loadEventFired');
        await send('Page.navigate', { url });
        await withTimeout(loaded, PAGE_LOAD_TIMEOUT_MS, `Timed out loading ${url}`);
        await evaluate(`(() => { const s = document.createElement('style'); s.textContent = ${JSON.stringify(NO_MOTION_CSS)}; document.head.appendChild(s); })()`);
        await evaluate('document.fonts.ready.then(() => true)');
        await sleep(SETTLE_MS);
    }

    /** Screenshot the union of the elements matched by `selectors`, plus padding. */
    async function screenshot(selectors, file, { padding = 12, maxHeight = Infinity } = {}) {
        const rect = await evaluate(`(() => {
            const rects = ${JSON.stringify(selectors)}.map(s => {
                const el = document.querySelector(s);
                if (!el) throw new Error('Missing element ' + s);
                return el.getBoundingClientRect();
            });
            const left = Math.min(...rects.map(r => r.left)), top = Math.min(...rects.map(r => r.top));
            const right = Math.max(...rects.map(r => r.right)), bottom = Math.max(...rects.map(r => r.bottom));
            return { x: left + scrollX, y: top + scrollY, width: right - left, height: bottom - top };
        })()`);
        const clip = {
            x: Math.max(rect.x - padding, 0),
            y: Math.max(rect.y - padding, 0),
            width: rect.width + padding * 2,
            height: Math.min(rect.height + padding * 2, maxHeight),
            scale: 1
        };
        const { data } = await send('Page.captureScreenshot', { format: 'png', clip, captureBeyondViewport: true });
        await writeFile(file, Buffer.from(data, 'base64'));
        console.log(`  wrote ${path.relative(process.cwd(), file)}`);
    }

    return { send, evaluate, load, screenshot, close: () => ws.close() };
}

// ---------------------------------------------------------------------------
// Figures from the running app
// ---------------------------------------------------------------------------

async function captureAppFigures(page) {
    try {
        await fetch(APP_URL);
    } catch {
        throw new Error(`The app is not running at ${APP_URL}. Start it with "npm start" or pass --pdf-only.`);
    }

    // Figure: the Learn chart (first rows of the ka-kha chart).
    await page.load(`${APP_URL}/learn.html`, { width: 1100, height: 900 });
    const chartHeight = await page.evaluate(`(() => {
        const cards = document.querySelectorAll('.letter-card');
        const top = document.querySelector('#alphabet .learn-note').getBoundingClientRect().top;
        return cards[11].getBoundingClientRect().bottom - top;
    })()`);
    await page.screenshot(['#alphabet .learn-note', '#alphabet-grid'], path.join(FIGURES, 'learn-chart.png'),
        { padding: 16, maxHeight: chartHeight + 32 });

    // Figure: letter detail page for ཛ (example word with a prefix note).
    await page.load(`${APP_URL}/alphabet.html?letter=19`, { width: 1000, height: 1400 });
    await page.screenshot(['.letter-detail'], path.join(FIGURES, 'letter-detail.png'), { padding: 4 });

    // Figure: tracing practice with live feedback and a score.
    await page.load(`${APP_URL}/practice.html?char=%E0%BD%80`, { width: 1200, height: 1500 });
    const feedback = await page.evaluate(SIMULATE_TRACE);
    console.log(`  tracing feedback: ${feedback}`);
    await page.screenshot(['.canvas-header', '#canvasWrapper', '#traceResult'], path.join(FIGURES, 'tracing.png'), { padding: 12 });
}

// Draws a learner-like trace: along the middle of each stroke of the letter, stopping partway
// down so the attempt rates "good" (two stars), plus one stray stroke outside the letter.
const SIMULATE_TRACE = `(() => {
    const S = state.size, mask = state.glyphMask, L = state.layout;
    const runsAt = (y) => {
        const runs = [];
        let start = -1;
        for (let x = 0; x <= S; x++) {
            const on = x < S && mask[y * S + x];
            if (on && start < 0) start = x;
            if (!on && start >= 0) { runs.push([start, x - 1]); start = -1; }
        }
        return runs;
    };
    const centreLines = (cutoffY) => {
        const strokes = [];
        let lastWideY = -100;
        for (let y = 0; y <= cutoffY; y += 3) {
            let addedWide = false;
            for (const [a, b] of runsAt(y)) {
                if (b - a < S * 0.05) {
                    const x = (a + b) / 2 / S;
                    strokes.push([{ x, y: y / S }, { x, y: (y + 3) / S }]);
                } else if (y - lastWideY >= 12) {
                    strokes.push([{ x: a / S, y: y / S }, { x: b / S, y: y / S }]);
                    addedWide = true;
                }
            }
            if (addedWide) lastWideY = y;
        }
        return strokes;
    };
    const stray = [];
    for (let i = 0; i <= 12; i++) stray.push({ x: 0.70 + i * 0.012, y: 0.60 + Math.sin(i / 2) * 0.02 });

    for (let f = 0.95; f >= 0.3; f -= 0.05) {
        state.strokes = [...centreLines(L.headY + (L.baseY - L.headY) * f), stray];
        if (scoreTrace(measureTrace()).rating === 'good') break;
    }
    redrawInk();
    checkTrace();
    return document.querySelector('#traceResult .message').textContent;
})()`;

// ---------------------------------------------------------------------------
// Paper: visual abstract PNG and PDF
// ---------------------------------------------------------------------------

const FOOTER = `<div style="width:100%;font-family:'STIX Two Text',serif;font-size:8px;color:#666;
    padding:0 0.9in;display:flex;justify-content:space-between;">
    <span>Sambhota Tutor &middot; Working Paper</span><span class="pageNumber"></span></div>`;

async function buildPaper(page) {
    await page.load(pathToFileURL(PAPER_HTML).href, { width: 1100, height: 1400, scale: 3 });
    await page.screenshot(['#visual-abstract svg'], VISUAL_ABSTRACT_PNG, { padding: 0 });
    await page.screenshot(['#architecture svg'], ARCHITECTURE_PNG, { padding: 0 });

    await page.load(pathToFileURL(PAPER_HTML).href, { width: 816, height: 1056, scale: 1 });
    const missing = await page.evaluate(`[...document.images].filter(img => !img.complete || !img.naturalWidth).map(img => img.src)`);
    if (missing.length) throw new Error(`Images failed to load: ${missing.join(', ')}`);

    const { data } = await page.send('Page.printToPDF', {
        printBackground: true,
        preferCSSPageSize: true,
        displayHeaderFooter: true,
        headerTemplate: '<span></span>',
        footerTemplate: FOOTER,
        generateDocumentOutline: true,
        generateTaggedPDF: true
    });
    await writeFile(OUTPUT_PDF, Buffer.from(data, 'base64'));
    console.log(`  wrote ${path.relative(process.cwd(), OUTPUT_PDF)}`);
}

// ---------------------------------------------------------------------------

async function main() {
    const pdfOnly = process.argv.includes('--pdf-only');
    const profile = await mkdtemp(path.join(tmpdir(), 'sambhota-chrome-'));
    const chrome = spawn(CHROME, [
        '--headless=new', `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${profile}`,
        '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars', 'about:blank'
    ], { stdio: 'ignore' });

    try {
        await waitForChrome();
        const page = await openPage();
        if (!pdfOnly) {
            console.log('Capturing figures from the app...');
            await captureAppFigures(page);
        }
        console.log('Building the paper...');
        await buildPaper(page);
        page.close();
    } finally {
        chrome.kill();
        await rm(profile, { recursive: true, force: true }).catch(() => {});
    }
}

main().catch(error => {
    console.error(`Build failed: ${error.message}`);
    process.exitCode = 1;
});
