// Sambhota Tutor - Tracing practice
//
// The guide is the real letter drawn from the Tibetan font, so every consonant, vowel
// combination and numeral has the correct shape. The learner traces over it; ink turns
// green on the letter and red outside it, and "Check" scores coverage and accuracy.
// Depends on data.js and trace-core.js.

const TRACE_FONT = '"Noto Serif Tibetan", "Jomolhari", "Kailasa", "Microsoft Himalaya", serif';
const TRACE_WEIGHT = 700;          // bold strokes are easier to trace with a finger
const REFERENCE_GLYPH = 'ཀ';
const LETTER_LAYOUT = { headRatio: 0.3, bodyRatio: 0.42, maxWidthRatio: 0.8 };
const NUMBER_LAYOUT = { headRatio: 0.2, bodyRatio: 0.6, maxWidthRatio: 0.8 };
const INK_WIDTH_RATIO = 0.03;        // learner's pen width, relative to canvas size
const TOLERANCE_RATIO = 0.035;       // how far outside the letter still counts as "on" it
const COVER_RADIUS_RATIO = 0.03;     // how much of the letter one pass of ink covers
const COLORS = {
    onLetter: '#16A34A',
    offLetter: '#DC2626',
    guideFill: 'rgba(139, 69, 19, 0.18)',
    guideOutline: 'rgba(139, 69, 19, 0.55)',
    guideLine: '#E2D3C5'
};

const CHARACTER_SETS = buildCharacterSets();

const state = {
    setName: 'consonants',
    index: 0,
    strokes: [],          // each stroke is an array of points normalised to 0..1
    activeStroke: null,
    showGuide: true,
    revealed: false,      // glyph shown after Check while the guide is hidden
    size: 0,
    layout: null,
    glyphMask: null,      // 1 where the letter has ink
    nearMask: null        // 1 on the letter or within the tolerance around it
};

let guideCanvas, traceCanvas, guideCtx, traceCtx;

document.addEventListener('DOMContentLoaded', () => {
    guideCanvas = document.getElementById('guideCanvas');
    traceCanvas = document.getElementById('traceCanvas');
    if (!guideCanvas || !traceCanvas) return;
    guideCtx = guideCanvas.getContext('2d');
    traceCtx = traceCanvas.getContext('2d');

    buildSelector();
    bindControls();
    bindPointerEvents();

    const initial = findCharacterFromUrl() || { setName: 'consonants', index: 0 };
    selectCharacter(initial.setName, initial.index);

    new ResizeObserver(() => resizeCanvases()).observe(document.getElementById('canvasWrapper'));
    // Re-measure once the web font has loaded, so the guide uses the real Tibetan glyphs.
    document.fonts.load(`${TRACE_WEIGHT} ${REF_FONT_PX}px ${TRACE_FONT}`, 'ཀཨ༠')
        .catch(() => null)
        .then(() => resizeCanvases());
});

// ---------------------------------------------------------------------------
// Character sets
// ---------------------------------------------------------------------------

function buildCharacterSets() {
    const consonants = TIBETAN_ALPHABET.map((l, i) => ({
        char: l.letter,
        label: l.wylie,
        info: `${l.wylie} · ${l.tone} tone · consonant ${i + 1} of ${TIBETAN_ALPHABET.length}`
    }));
    const vowels = TIBETAN_VOWELS.flatMap(v => [
        { char: v.withA, label: v.wylie, info: `${v.wylie} · ${v.name} (vowel sign ${v.position} the letter)` },
        { char: `ཀ${v.sign}`, label: `k${v.wylie}`, info: `k${v.wylie} · ka with ${v.name}` }
    ]);
    const numbers = TIBETAN_NUMBERS.map(n => ({
        char: n.numeral,
        label: String(n.value),
        info: `${n.value} · ${n.word} (${n.wylie}), say "${n.phonetic}"`
    }));
    return { consonants, vowels, numbers };
}

function currentItem() {
    return CHARACTER_SETS[state.setName][state.index];
}

function findCharacterFromUrl() {
    const wanted = new URLSearchParams(window.location.search).get('char');
    if (!wanted) return null;
    for (const [setName, items] of Object.entries(CHARACTER_SETS)) {
        const index = items.findIndex(item => item.char === wanted);
        if (index !== -1) return { setName, index };
    }
    return null;
}

// ---------------------------------------------------------------------------
// Selector, navigation and controls
// ---------------------------------------------------------------------------

function buildSelector() {
    Object.entries(CHARACTER_SETS).forEach(([setName, items]) => {
        const grid = document.getElementById(`${setName}-grid`);
        items.forEach((item, index) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'char-btn';
            btn.textContent = item.char;
            btn.lang = 'bo';
            btn.dataset.index = String(index);
            btn.setAttribute('aria-label', `Trace ${item.label}`);
            btn.addEventListener('click', () => selectCharacter(setName, index));
            grid.appendChild(btn);
        });
    });

    document.querySelectorAll('.selector-tab').forEach(tab => {
        tab.addEventListener('click', () => selectCharacter(tab.dataset.type, 0));
    });
}

function bindControls() {
    document.getElementById('prevChar').addEventListener('click', () => navigate(-1));
    document.getElementById('nextChar').addEventListener('click', () => navigate(1));
    document.getElementById('undoBtn').addEventListener('click', undoStroke);
    document.getElementById('clearBtn').addEventListener('click', clearTrace);
    document.getElementById('guideToggle').addEventListener('click', toggleGuide);
    document.getElementById('checkBtn').addEventListener('click', checkTrace);
}

function selectCharacter(setName, index) {
    state.setName = setName;
    state.index = index;

    document.querySelectorAll('.selector-tab').forEach(tab => {
        const isActive = tab.dataset.type === setName;
        tab.classList.toggle('active', isActive);
        tab.setAttribute('aria-selected', String(isActive));
    });
    Object.keys(CHARACTER_SETS).forEach(name => {
        const grid = document.getElementById(`${name}-grid`);
        grid.hidden = name !== setName;
        grid.querySelectorAll('.char-btn').forEach(btn => {
            btn.classList.toggle('active', name === setName && Number(btn.dataset.index) === index);
        });
    });
    keepActiveButtonVisible();

    const item = currentItem();
    document.getElementById('currentChar').textContent = item.char;
    document.getElementById('currentCharInfo').textContent = item.info;
    updateNavigation();
    clearTrace();
    computeGlyphGeometry();
    drawGuide();
}

/** Scroll the picker (not the page) so the selected character is visible. */
function keepActiveButtonVisible() {
    const picker = document.querySelector('.character-selector');
    const active = picker && picker.querySelector('.char-btn.active');
    if (!active) return;
    const box = picker.getBoundingClientRect();
    const btn = active.getBoundingClientRect();
    const margin = 8;
    if (btn.top < box.top) picker.scrollTop -= box.top - btn.top + margin;
    else if (btn.bottom > box.bottom) picker.scrollTop += btn.bottom - box.bottom + margin;
}

function updateNavigation() {
    const items = CHARACTER_SETS[state.setName];
    const prev = items[state.index - 1];
    const next = items[state.index + 1];
    document.getElementById('prevChar').disabled = !prev;
    document.getElementById('nextChar').disabled = !next;
    document.getElementById('prevCharDisplay').textContent = prev ? prev.char : '';
    document.getElementById('nextCharDisplay').textContent = next ? next.char : '';
}

function navigate(direction) {
    const items = CHARACTER_SETS[state.setName];
    const index = state.index + direction;
    if (index >= 0 && index < items.length) selectCharacter(state.setName, index);
}

function undoStroke() {
    state.strokes = state.strokes.slice(0, -1);
    setResult(null);
    redrawInk();
}

function clearTrace() {
    state.strokes = [];
    state.activeStroke = null;
    state.revealed = false;
    setResult(null);
    redrawInk();
    drawGuide();
}

function toggleGuide() {
    state.showGuide = !state.showGuide;
    state.revealed = false;
    const btn = document.getElementById('guideToggle');
    btn.setAttribute('aria-pressed', String(state.showGuide));
    btn.querySelector('.label').textContent = state.showGuide ? 'Hide letter' : 'Show letter';
    drawGuide();
}

// ---------------------------------------------------------------------------
// Canvas sizing and glyph geometry
// ---------------------------------------------------------------------------

function resizeCanvases() {
    const wrapper = document.getElementById('canvasWrapper');
    const size = Math.floor(Math.min(wrapper.clientWidth, wrapper.clientHeight));
    if (!size) return;
    const dpr = window.devicePixelRatio || 1;

    [guideCanvas, traceCanvas].forEach(canvas => {
        canvas.width = Math.round(size * dpr);
        canvas.height = Math.round(size * dpr);
        canvas.style.width = `${size}px`;
        canvas.style.height = `${size}px`;
        canvas.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
    });

    state.size = size;
    computeGlyphGeometry();
    drawGuide();
    redrawInk();
}

function measure(ctx, text) {
    ctx.font = `${TRACE_WEIGHT} ${REF_FONT_PX}px ${TRACE_FONT}`;
    const m = ctx.measureText(text);
    return {
        left: m.actualBoundingBoxLeft,
        right: m.actualBoundingBoxRight,
        ascent: m.actualBoundingBoxAscent,
        descent: m.actualBoundingBoxDescent
    };
}

/** Lay out the current glyph and build pixel masks used for feedback and scoring. */
function computeGlyphGeometry() {
    const { size } = state;
    if (!size) return;
    const char = currentItem().char;
    const isNumber = state.setName === 'numbers';

    const scratch = document.createElement('canvas').getContext('2d');
    const glyphMetrics = measure(scratch, char);
    const referenceMetrics = isNumber ? glyphMetrics : measure(scratch, REFERENCE_GLYPH);
    state.layout = layoutGlyph(glyphMetrics, referenceMetrics, size, isNumber ? NUMBER_LAYOUT : LETTER_LAYOUT);

    state.glyphMask = rasterizeGlyph(char, 0);
    state.nearMask = rasterizeGlyph(char, size * TOLERANCE_RATIO);
}

/** Draw the glyph (optionally grown by `grow` px) off-screen and return a 0/1 mask. */
function rasterizeGlyph(char, grow) {
    const { size, layout } = state;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.font = `${TRACE_WEIGHT} ${layout.fontPx}px ${TRACE_FONT}`;
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#000';
    ctx.fillText(char, layout.x, layout.y);
    if (grow > 0) {
        ctx.strokeStyle = '#000';
        ctx.lineWidth = grow * 2;
        ctx.lineJoin = 'round';
        ctx.strokeText(char, layout.x, layout.y);
    }
    const { data } = ctx.getImageData(0, 0, size, size);
    const mask = new Uint8Array(size * size);
    for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4 + 3] > 96 ? 1 : 0;
    return mask;
}

function maskAt(mask, x, y) {
    const { size } = state;
    const px = Math.round(x);
    const py = Math.round(y);
    if (!mask || px < 0 || py < 0 || px >= size || py >= size) return 0;
    return mask[py * size + px];
}

// ---------------------------------------------------------------------------
// Drawing the guide
// ---------------------------------------------------------------------------

function drawGuide() {
    const { size, layout } = state;
    if (!guideCtx || !size || !layout) return;
    guideCtx.clearRect(0, 0, size, size);

    // Head line and base line, as on Tibetan handwriting practice sheets.
    guideCtx.save();
    guideCtx.strokeStyle = COLORS.guideLine;
    guideCtx.lineWidth = 1;
    guideCtx.setLineDash([6, 6]);
    [layout.headY, layout.baseY].forEach(y => {
        guideCtx.beginPath();
        guideCtx.moveTo(size * 0.05, y);
        guideCtx.lineTo(size * 0.95, y);
        guideCtx.stroke();
    });
    guideCtx.restore();

    if (!state.showGuide && !state.revealed) return;

    const char = currentItem().char;
    guideCtx.save();
    guideCtx.font = `${TRACE_WEIGHT} ${layout.fontPx}px ${TRACE_FONT}`;
    guideCtx.textBaseline = 'alphabetic';
    guideCtx.fillStyle = COLORS.guideFill;
    guideCtx.fillText(char, layout.x, layout.y);
    guideCtx.strokeStyle = COLORS.guideOutline;
    guideCtx.lineWidth = 1.5;
    guideCtx.setLineDash([5, 4]);
    guideCtx.strokeText(char, layout.x, layout.y);
    guideCtx.restore();
}

// ---------------------------------------------------------------------------
// Learner's ink
// ---------------------------------------------------------------------------

function bindPointerEvents() {
    traceCanvas.addEventListener('pointerdown', (e) => {
        if (!e.isPrimary || e.button > 0) return;
        e.preventDefault();
        traceCanvas.setPointerCapture(e.pointerId);
        state.activeStroke = [toNormalized(e)];
        state.strokes = [...state.strokes, state.activeStroke];
        setResult(null);
        document.getElementById('canvasWrapper').classList.add('touch-active');
        redrawInk();
    });

    traceCanvas.addEventListener('pointermove', (e) => {
        if (!state.activeStroke || !e.isPrimary) return;
        e.preventDefault();
        const coalesced = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
        const events = coalesced.length ? coalesced : [e];
        const from = state.activeStroke[state.activeStroke.length - 1];
        events.forEach(ev => state.activeStroke.push(toNormalized(ev)));
        drawSegments([from, ...state.activeStroke.slice(-events.length)]);
    });

    const endStroke = () => {
        state.activeStroke = null;
        document.getElementById('canvasWrapper').classList.remove('touch-active');
    };
    traceCanvas.addEventListener('pointerup', endStroke);
    traceCanvas.addEventListener('pointercancel', endStroke);
}

function toNormalized(e) {
    const rect = traceCanvas.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height };
}

function redrawInk() {
    const { size } = state;
    if (!traceCtx || !size) return;
    traceCtx.clearRect(0, 0, size, size);
    state.strokes.forEach(stroke => {
        if (stroke.length === 1) drawSegments([stroke[0], stroke[0]]);
        else drawSegments(stroke);
    });
}

/** Draw a polyline, colouring each piece by whether it lies on the letter. */
function drawSegments(points) {
    const { size } = state;
    traceCtx.lineWidth = Math.max(5, size * INK_WIDTH_RATIO);
    traceCtx.lineCap = 'round';
    traceCtx.lineJoin = 'round';
    for (let i = 1; i < points.length; i++) {
        const a = points[i - 1];
        const b = points[i];
        const onLetter = maskAt(state.nearMask, b.x * size, b.y * size) === 1;
        traceCtx.strokeStyle = onLetter ? COLORS.onLetter : COLORS.offLetter;
        traceCtx.beginPath();
        traceCtx.moveTo(a.x * size, a.y * size);
        traceCtx.lineTo(b.x * size, b.y * size);
        traceCtx.stroke();
    }
}

// ---------------------------------------------------------------------------
// Checking
// ---------------------------------------------------------------------------

function checkTrace() {
    const result = scoreTrace(measureTrace());
    if (!state.showGuide && result.rating !== 'empty') {
        state.revealed = true;   // show the real letter so the learner can compare
        drawGuide();
    }
    setResult(result);
}

/** Count how much of the letter the ink covers and how much ink stays on the letter. */
function measureTrace() {
    const { size } = state;
    const samples = sampleInk();
    const inkSamplesOnGlyph = samples.filter(p => maskAt(state.nearMask, p.x, p.y) === 1).length;

    const ink = document.createElement('canvas');
    ink.width = size;
    ink.height = size;
    const ctx = ink.getContext('2d', { willReadFrequently: true });
    ctx.strokeStyle = '#000';
    ctx.lineWidth = size * COVER_RADIUS_RATIO * 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    state.strokes.forEach(stroke => {
        ctx.beginPath();
        ctx.moveTo(stroke[0].x * size, stroke[0].y * size);
        stroke.forEach(p => ctx.lineTo(p.x * size, p.y * size));
        ctx.stroke();
    });
    const { data } = ctx.getImageData(0, 0, size, size);

    let glyphPixels = 0;
    let coveredGlyphPixels = 0;
    state.glyphMask.forEach((isGlyph, i) => {
        if (!isGlyph) return;
        glyphPixels += 1;
        if (data[i * 4 + 3] > 0) coveredGlyphPixels += 1;
    });

    return { glyphPixels, coveredGlyphPixels, inkSamples: samples.length, inkSamplesOnGlyph };
}

/** Points along every stroke, one every SAMPLE_SPACING_PX of stroke length, in canvas pixels. */
function sampleInk() {
    const { size } = state;
    const strokesInPixels = state.strokes.map(stroke => stroke.map(p => ({ x: p.x * size, y: p.y * size })));
    return sampleStrokes(strokesInPixels, SAMPLE_SPACING_PX);
}

function setResult(result) {
    const panel = document.getElementById('traceResult');
    if (!result) {
        panel.hidden = true;
        return;
    }
    panel.hidden = false;
    panel.className = `trace-result rating-${result.rating}`;
    panel.querySelector('.stars').textContent = '★'.repeat(result.stars) + '☆'.repeat(3 - result.stars);
    panel.querySelector('.message').textContent = feedbackFor(result);
    panel.querySelector('.stats').textContent = result.rating === 'empty'
        ? ''
        : `Letter covered: ${Math.round(result.coverage * 100)}% · On the letter: ${Math.round(result.accuracy * 100)}%`;
}
