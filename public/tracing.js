// Sambhota Tutor - Practice page (the writing engine's screen side).
//
// The guide is the real letter drawn from the Tibetan font, so every consonant, vowel
// combination and numeral has the correct shape. With the letter showing, ink turns green on it
// and red outside it. With the letter hidden, the learner writes from memory in plain ink, and
// Check lays the real letter over their writing.
//
// Three canvases are stacked: the guide, the finished ink, and the tip of the current stroke.
// Only the tip is redrawn while the pen moves, so drawing stays fast however much ink there is.
//
// Depends on fonts.js, data.js, glyph-geometry.js, shape-match.js, trace-core.js, ink.js,
// letter-shapes.js and progress.js.

const FONT_TIMEOUT_MS = 2500;
const PEN_PRIORITY_MS = 1000;      // ignore the palm for this long after a stylus was used
const MAX_PIXEL_RATIO = 3;
const INK_COLORS = {
    onLetter: '#16A34A',
    offLetter: '#DC2626',
    fromMemory: '#5D2E0C'
};

const CHARACTER_SETS = buildCharacterSets();

const state = {
    isReady: false,       // false until there is a font to draw letters with
    setName: 'consonants',
    index: 0,
    strokes: [],          // each stroke is an array of { x, y, width }, as fractions of the canvas
    active: null,         // the stroke being drawn: { points, pointerId, pointerType, painted }
    covered: null,        // which parts of the letter the ink has covered so far
    coveredCount: 0,
    showGuide: true,
    review: null,         // what Check found, while it is on screen
    progress: {},
    size: 0
};

let guideCtx, traceCtx, tipCtx, ui;
let canvasRect = null;
let frameRequest = 0;
let isPreparing = false;
let lastPenTime = -Infinity;

document.addEventListener('DOMContentLoaded', () => {
    const byId = id => document.getElementById(id);
    if (!byId('traceCanvas')) return;
    ui = {
        wrapper: byId('canvasWrapper'),
        guide: byId('guideCanvas'),
        trace: byId('traceCanvas'),
        tip: byId('tipCanvas'),
        currentChar: byId('currentChar'),
        currentCharInfo: byId('currentCharInfo'),
        prev: byId('prevChar'),
        next: byId('nextChar'),
        prevDisplay: byId('prevCharDisplay'),
        nextDisplay: byId('nextCharDisplay'),
        undo: byId('undoBtn'),
        clear: byId('clearBtn'),
        guideToggle: byId('guideToggle'),
        check: byId('checkBtn'),
        meter: byId('coverageMeter'),
        meterBar: byId('coverageBar'),
        result: byId('traceResult'),
        missedLegend: byId('missedLegend'),
        picker: document.querySelector('.character-selector')
    };
    guideCtx = ui.guide.getContext('2d');
    traceCtx = ui.trace.getContext('2d');
    tipCtx = ui.tip.getContext('2d');
    state.progress = loadProgress();

    buildSelector();
    bindControls();
    bindPointerEvents();

    const initial = findCharacterFromUrl() || { setName: 'consonants', index: 0 };
    selectCharacter(initial.setName, initial.index);

    new ResizeObserver(resizeCanvases).observe(ui.wrapper);
    startWhenFontIsReady();
});

/**
 * Letters are measured from the web font, so wait for it before showing one. If it is slow,
 * start with the device's own Tibetan font and switch when the web font arrives.
 */
function startWhenFontIsReady() {
    const start = () => {
        glyphCache.clear();
        state.isReady = true;
        refreshTrace();
        prepareOtherCharacters();
    };
    const timer = setTimeout(start, FONT_TIMEOUT_MS);
    tibetanFontReady.then(() => {
        clearTimeout(timer);
        start();
    });
}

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
        { char: v.withA, label: v.wylie, vowelPosition: v.position,
            info: `${v.wylie} · ${v.name} (vowel sign ${v.position} the letter)` },
        { char: `ཀ${v.sign}`, label: `k${v.wylie}`, vowelPosition: v.position,
            info: `k${v.wylie} · ka with ${v.name}` }
    ]);
    const numbers = TIBETAN_NUMBERS.map(n => ({
        char: n.numeral,
        label: String(n.value),
        isNumber: true,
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
        const buttons = items.map((item, index) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'char-btn';
            btn.textContent = item.char;
            btn.lang = 'bo';
            btn.addEventListener('click', () => selectCharacter(setName, index));
            showStars(btn, item);
            return btn;
        });
        document.getElementById(`${setName}-grid`).replaceChildren(...buttons);
    });

    document.querySelectorAll('.selector-tab').forEach(tab => {
        tab.addEventListener('click', () => selectCharacter(tab.dataset.type, 0));
    });
}

function characterButton(setName, index) {
    return document.getElementById(`${setName}-grid`).children[index];
}

/** Show the best result so far on a character's button. */
function showStars(btn, item) {
    const stars = state.progress[item.char] || 0;
    btn.dataset.stars = String(stars);
    btn.setAttribute('aria-label', `Trace ${item.label}${stars ? `, best ${stars} of 3 stars` : ''}`);
}

function bindControls() {
    ui.prev.addEventListener('click', () => navigate(-1));
    ui.next.addEventListener('click', () => navigate(1));
    ui.undo.addEventListener('click', undoStroke);
    ui.clear.addEventListener('click', clearTrace);
    ui.guideToggle.addEventListener('click', toggleGuide);
    ui.check.addEventListener('click', checkTrace);
    document.addEventListener('keydown', handleShortcut);
}

function handleShortcut(e) {
    const isUndo = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z';
    if (isUndo) {
        e.preventDefault();
        undoStroke();
        return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    if (e.key === 'ArrowLeft') navigate(-1);
    else if (e.key === 'ArrowRight') navigate(1);
}

function selectCharacter(setName, index) {
    characterButton(state.setName, state.index).classList.remove('active');
    state.setName = setName;
    state.index = index;
    characterButton(setName, index).classList.add('active');

    document.querySelectorAll('.selector-tab').forEach(tab => {
        const isActive = tab.dataset.type === setName;
        tab.classList.toggle('active', isActive);
        tab.setAttribute('aria-selected', String(isActive));
    });
    Object.keys(CHARACTER_SETS).forEach(name => {
        document.getElementById(`${name}-grid`).hidden = name !== setName;
    });
    keepActiveButtonVisible();

    const item = currentItem();
    ui.currentChar.textContent = item.char;
    ui.currentCharInfo.textContent = item.info;
    updateNavigation();
    startCharacter();
}

/** Scroll the picker (not the page) so the selected character is visible. */
function keepActiveButtonVisible() {
    const box = ui.picker.getBoundingClientRect();
    const btn = characterButton(state.setName, state.index).getBoundingClientRect();
    const margin = 8;
    if (btn.top < box.top) ui.picker.scrollTop -= box.top - btn.top + margin;
    else if (btn.bottom > box.bottom) ui.picker.scrollTop += btn.bottom - box.bottom + margin;
}

function updateNavigation() {
    const items = CHARACTER_SETS[state.setName];
    const prev = items[state.index - 1];
    const next = items[state.index + 1];
    ui.prev.disabled = !prev;
    ui.next.disabled = !next;
    ui.prevDisplay.textContent = prev ? prev.char : '';
    ui.nextDisplay.textContent = next ? next.char : '';
}

function navigate(direction) {
    const items = CHARACTER_SETS[state.setName];
    const index = state.index + direction;
    if (index >= 0 && index < items.length) selectCharacter(state.setName, index);
}

/** Begin the current character with an empty canvas. */
function startCharacter() {
    clearTrace();
    prepareOtherCharacters();
}

function clearTrace() {
    state.strokes = [];
    state.active = null;
    ui.wrapper.classList.remove('touch-active');
    refreshTrace();
}

function undoStroke() {
    if (state.active) return;
    state.strokes = state.strokes.slice(0, -1);
    refreshTrace();
}

function toggleGuide() {
    state.showGuide = !state.showGuide;
    ui.guideToggle.setAttribute('aria-pressed', String(state.showGuide));
    ui.guideToggle.querySelector('.label').textContent = state.showGuide ? 'Hide letter' : 'Show letter';
    refreshTrace();
    prepareOtherCharacters();
}

/** Finished strokes, and the one being drawn if there is one. */
function allStrokes() {
    return state.active ? [...state.strokes, state.active.points] : state.strokes;
}

/** Drop any result on screen, then recount and redraw everything from the strokes. */
function refreshTrace() {
    state.review = null;
    if (!state.isReady) return;
    const { covered, coverage } = assessTrace(currentGlyph().model, allStrokes());
    state.covered = covered;
    state.coveredCount = Math.round(coverage * covered.length);
    showResult(null);
    showCoverage();
    drawGuide();
    redrawInk();
}

// ---------------------------------------------------------------------------
// Letter shapes
// ---------------------------------------------------------------------------

function currentGlyph() {
    return glyphFor(currentItem());
}

/**
 * Work out letters in quiet moments, so that Next is instant. Writing from memory is compared
 * with every similar character, so then those are prepared as well, one per quiet moment.
 */
function prepareOtherCharacters() {
    if (isPreparing || state.active || !state.isReady) return;
    const next = CHARACTER_SETS[state.setName][state.index + 1];
    const wanted = [...(next ? [next] : []), ...(state.showGuide ? [] : similarItems())];
    const missing = wanted.find(item => !glyphCache.has(item.char));
    if (!missing) return;
    isPreparing = true;
    const whenIdle = window.requestIdleCallback || (callback => setTimeout(callback, 50));
    whenIdle(() => {
        isPreparing = false;
        if (state.active) return;   // never compete with the pen; endStroke picks this up again
        glyphFor(missing);
        prepareOtherCharacters();
    });
}

// ---------------------------------------------------------------------------
// Drawing the guide
// ---------------------------------------------------------------------------

function resizeCanvases() {
    const size = Math.floor(Math.min(ui.wrapper.clientWidth, ui.wrapper.clientHeight));
    canvasRect = null;
    if (!size) return;
    const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    const pixels = Math.round(size * ratio);
    if (size === state.size && ui.trace.width === pixels) return;

    [guideCtx, traceCtx, tipCtx].forEach(ctx => {
        ctx.canvas.width = pixels;
        ctx.canvas.height = pixels;
        ctx.canvas.style.width = `${size}px`;
        ctx.canvas.style.height = `${size}px`;
        ctx.setTransform(pixels / size, 0, 0, pixels / size, 0, 0);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
    });
    state.size = size;
    drawGuide();
    redrawInk();
}

function drawGuide() {
    const { size, review } = state;
    if (!size || !state.isReady) return;
    const { layout, model } = currentGlyph();
    guideCtx.clearRect(0, 0, size, size);
    if (state.showGuide || review) {
        // After writing from memory, bring the letter to where the learner wrote it.
        const fit = review ? review.fit : IDENTITY_FIT;
        guideCtx.save();
        guideCtx.scale(1 / fit.scale, 1 / fit.scale);
        guideCtx.translate(-fit.dx * size, -fit.dy * size);
        drawLetter(guideCtx, currentItem().char, layout, size);
        if (review) drawMissedParts(guideCtx, model, review.covered, size);
        guideCtx.restore();
    }
    drawGuideLines(guideCtx, layout, size);
}

// ---------------------------------------------------------------------------
// Learner's ink
// ---------------------------------------------------------------------------

function bindPointerEvents() {
    ui.trace.addEventListener('pointerdown', beginStroke);
    ui.trace.addEventListener('pointermove', continueStroke);
    ui.trace.addEventListener('pointerup', endStroke);
    ui.trace.addEventListener('pointercancel', endStroke);
    const forgetPosition = () => { canvasRect = null; };
    window.addEventListener('scroll', forgetPosition, { passive: true });
    window.addEventListener('resize', forgetPosition);
}

/** A hand resting on the screen while writing with a stylus must not leave ink. */
function isPalm(e) {
    return e.pointerType === 'touch' && e.timeStamp - lastPenTime < PEN_PRIORITY_MS;
}

function beginStroke(e) {
    if (e.pointerType === 'pen') lastPenTime = e.timeStamp;
    if (!state.isReady || !e.isPrimary || e.button > 0 || isPalm(e)) return;
    if (state.active) {
        if (e.pointerType !== 'pen') return;
        state.active = null;      // the palm touched first; the stylus takes over
        refreshTrace();
    }
    e.preventDefault();
    ui.trace.setPointerCapture(e.pointerId);
    if (!ui.result.hidden) refreshTrace();   // keep writing after Check
    canvasRect = null;   // text above the canvas may have wrapped and moved it since the last stroke
    state.active = { points: [], pointerId: e.pointerId, pointerType: e.pointerType, painted: 0 };
    addInk(e);
    ui.wrapper.classList.add('touch-active');
    requestFrame();
}

function continueStroke(e) {
    if (e.pointerType === 'pen') lastPenTime = e.timeStamp;
    if (!state.active || e.pointerId !== state.active.pointerId) return;
    e.preventDefault();
    const moves = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
    (moves.length ? moves : [e]).forEach(addInk);
    requestFrame();
}

function endStroke(e) {
    if (!state.active || e.pointerId !== state.active.pointerId) return;
    const { points } = state.active;
    cancelAnimationFrame(frameRequest);
    frameRequest = 0;
    paintNewInk();
    for (let i = state.active.painted; i < points.length; i++) paintPiece(traceCtx, points, i);
    tipCtx.clearRect(0, 0, state.size, state.size);
    state.strokes = [...state.strokes, points];
    state.active = null;
    showCoverage();
    ui.wrapper.classList.remove('touch-active');
    prepareOtherCharacters();
}

function addInk(e) {
    if (!canvasRect) canvasRect = ui.trace.getBoundingClientRect();
    const { points } = state.active;
    const previous = points[points.length - 1];
    const point = nextInkPoint(previous, {
        x: (e.clientX - canvasRect.left) / canvasRect.width,
        y: (e.clientY - canvasRect.top) / canvasRect.height,
        pressure: e.pressure,
        pointerType: e.pointerType
    }, currentGlyph().pen);
    if (!point) return;
    points.push(point);
    if (!state.showGuide) return;
    const { model } = currentGlyph();
    sampleStrokes([previous ? [previous, point] : [point]], SAMPLE_SPACING).forEach(sample => {
        state.coveredCount += markCovered(model, state.covered, sample.x, sample.y);
    });
}

/** Draw at most once per screen refresh, however many pointer events arrive. */
function requestFrame() {
    if (frameRequest) return;
    frameRequest = requestAnimationFrame(() => {
        frameRequest = 0;
        if (!state.active) return;
        paintNewInk();
        showCoverage();
    });
}

/** Add settled curve pieces to the ink, and redraw only the still-changing tip of the stroke. */
function paintNewInk() {
    const { active, size } = state;
    const tip = active.points.length - 1;
    for (; active.painted < tip; active.painted++) paintPiece(traceCtx, active.points, active.painted);
    tipCtx.clearRect(0, 0, size, size);
    paintPiece(tipCtx, active.points, tip);
}

function paintPiece(ctx, points, i) {
    paintSegment(ctx, inkSegment(points, i), inkColor(points[i]), state.size);
}

/** Green on the letter, red off it. While writing from memory the colour gives nothing away. */
function inkColor(point) {
    if (!state.showGuide && !state.review) return INK_COLORS.fromMemory;
    const { x, y } = applyFit(state.review ? state.review.fit : IDENTITY_FIT, point);
    return isOnLetter(currentGlyph().model, x, y) ? INK_COLORS.onLetter : INK_COLORS.offLetter;
}

function redrawInk() {
    const { size } = state;
    if (!size) return;
    traceCtx.clearRect(0, 0, size, size);
    tipCtx.clearRect(0, 0, size, size);
    allStrokes().forEach(points => points.forEach((_, i) => paintPiece(traceCtx, points, i)));
}

// ---------------------------------------------------------------------------
// Checking
// ---------------------------------------------------------------------------

function checkTrace() {
    if (!state.isReady || state.active) return;
    const result = state.showGuide ? reviewTracing() : reviewMemory();
    if (result.rating === 'empty') {
        showResult(result);
        return;
    }
    state.review = result;
    drawGuide();
    redrawInk();
    showResult(result);
    rememberResult(currentItem(), result.stars);
}

/** Compare ink with the letter on screen. */
function reviewTracing() {
    return describeAssessment(assessTrace(currentGlyph().model, state.strokes));
}

/** Compare writing with the hidden letter, and make sure it is not some other character. */
function reviewMemory() {
    const { model } = currentGlyph();
    const samples = sampleStrokes(state.strokes, SAMPLE_SPACING);
    if (samples.length === 0) return describeAssessment(assessTrace(model, []), { isFromMemory: true });
    const { fit, gap } = matchShape(samples, model);
    const others = similarItems().map(item => ({ item, model: glyphFor(item).model }));
    const lookalike = findBetterMatch(samples, gap, others);
    return describeAssessment(assessTrace(model, state.strokes, fit), { isFromMemory: true, lookalike });
}

function describeAssessment(assessment, { isFromMemory = false, lookalike = null } = {}) {
    const item = currentItem();
    const { model, layout } = currentGlyph();
    const lines = item.isNumber ? {} : { headY: layout.headY, baseY: layout.baseY, vowelPosition: item.vowelPosition };
    return {
        ...assessment,
        ...scoreTrace({ ...assessment, isOtherCharacter: Boolean(lookalike) }),
        missedPart: describeMissedPart(model, assessment.covered, lines),
        isFromMemory,
        lookalike
    };
}

/** Characters a learner could mix up with the current one: numerals with numerals, letters with letters. */
function similarItems() {
    const current = currentItem();
    const { consonants, vowels, numbers } = CHARACTER_SETS;
    return (current.isNumber ? numbers : [...consonants, ...vowels]).filter(item => item !== current);
}

function rememberResult(item, stars) {
    // Read again first: another tab or Clear All Data may have changed it since this page opened.
    const saved = loadProgress();
    const updated = withResult(saved, item.char, stars);
    if (updated !== saved) saveProgress(updated);
    // If the browser refuses to save, stars still show until the page closes.
    state.progress = withResult(state.progress, item.char, stars);
    showStars(characterButton(state.setName, state.index), item);
}

/** The live meter. Hidden while writing from memory, where it would give hints. */
function showCoverage() {
    ui.meter.classList.toggle('is-off', !state.showGuide);
    const share = state.covered && state.covered.length ? state.coveredCount / state.covered.length : 0;
    ui.meterBar.style.transform = `scaleX(${share})`;
    ui.meter.setAttribute('aria-valuenow', String(Math.round(share * 100)));
}

function showResult(result) {
    const panel = ui.result;
    panel.hidden = !result;
    ui.missedLegend.hidden = !(result && result.missedPart);
    if (!result) return;
    panel.className = `trace-result rating-${result.rating}`;
    panel.querySelector('.stars').textContent = '★'.repeat(result.stars) + '☆'.repeat(3 - result.stars);
    panel.querySelector('.feedback').textContent = feedbackFor(result);
    const verb = result.isFromMemory ? 'written' : 'covered';
    panel.querySelector('.stats').textContent = result.rating === 'empty'
        ? ''
        : `Letter ${verb}: ${Math.round(result.coverage * 100)}% · On the letter: ${Math.round(result.accuracy * 100)}%`;
}
