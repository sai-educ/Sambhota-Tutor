// Sambhota Tutor - Practice page: the canvas, the learner's ink and the current character.
//
// The guide is the real letter drawn from the Tibetan font, so every shape is correct. A character
// is practised in three steps (practice-steps.js): watch it being written, trace it stroke by
// stroke, then write it from memory. Numerals have no stroke data yet, so they are traced freely:
// ink turns green on the numeral and red outside it, and Check scores it.
//
// Three canvases are stacked: the guide, the finished ink, and the tip of the current stroke.
// Only the tip is redrawn while the pen moves, so drawing stays fast however much ink there is.
//
// Depends on every other script of the practice page; see practice.html for the order.

const FONT_TIMEOUT_MS = 2500;
const PEN_PRIORITY_MS = 1000;      // ignore the palm for this long after a stylus was used
const MAX_PIXEL_RATIO = 3;
const INK_COLORS = {
    onLetter: '#248A3D',
    offLetter: '#E3132B',
    plain: '#1D1D1F'
};

const state = {
    isReady: false,       // false until there is a font to draw letters with
    isFontWaiting: false, // the web font arrived while the learner was writing
    setName: 'consonants',
    index: 0,
    step: 'watch',        // 'watch', 'trace' or 'write'
    strokes: [],          // each stroke is an array of { x, y, width }, as fractions of the canvas
    active: null,         // the stroke being drawn: { points, pointerId, pointerType, painted }
    covered: null,        // which parts of the letter the ink has covered so far
    coveredCount: 0,
    guide: null,          // stroke-by-stroke tracing: progress from stroke-guide.js
    earlierGuides: [],    // for Undo
    written: [],          // strokes on screen while the letter is being shown
    isPeeking: false,     // the hidden letter is on screen for a moment
    hasSeenLetter: false, // so what follows is not really from memory
    review: null,         // what Check found, while it is on screen
    result: null,         // stars for the current step, once it is finished
    verdict: null,        // the first Check from memory in this attempt: { isRemembered, hadHelp }
    progress: {},
    schedule: {},
    session: null,        // today's practice, while it is running
    taskVerdict: null,    // whether the session's current character was remembered at first try
    canSave: true,        // false once the browser refused to save, so what is in memory counts
    size: 0
};

let guideCtx, traceCtx, tipCtx, ui;
let canvasRect = null;
let frameRequest = 0;
let isPreparing = false;
let lastPenTime = -Infinity;
let inkFade = null;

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
        currentCharSound: byId('currentCharSound'),
        steps: document.querySelectorAll('.step-tab'),
        coach: byId('coach'),
        replay: byId('replayBtn'),
        undo: byId('undoBtn'),
        clear: byId('clearBtn'),
        hint: byId('hintBtn'),
        check: byId('checkBtn'),
        forward: byId('forwardBtn'),
        meter: byId('coverageMeter'),
        meterBar: byId('coverageBar'),
        stats: byId('traceStats'),
        legend: byId('inkLegend'),
        missedLegend: byId('missedLegend'),
        word: byId('wordCard'),
        prev: byId('prevChar'),
        next: byId('nextChar'),
        prevDisplay: byId('prevCharDisplay'),
        nextDisplay: byId('nextCharDisplay'),
        today: byId('todayCard'),
        picker: document.querySelector('.character-selector')
    };
    guideCtx = ui.guide.getContext('2d');
    traceCtx = ui.trace.getContext('2d');
    tipCtx = ui.tip.getContext('2d');
    state.progress = loadProgress();
    state.schedule = loadSchedule();

    buildPicker();
    bindControls();
    bindSession();
    bindPointerEvents();

    const wanted = findCharacter(new URLSearchParams(window.location.search).get('char'));
    const initial = wanted || { setName: 'consonants', index: 0 };
    selectCharacter(initial.setName, initial.index);

    new ResizeObserver(resizeCanvases).observe(ui.wrapper);
    startWhenFontIsReady();
});

/**
 * Letters are measured from the web font, so wait for it before showing one. If it is slow,
 * start with the device's own Tibetan font and switch when the web font arrives, but never
 * under the learner's hands: then the next step uses it.
 */
function startWhenFontIsReady() {
    const start = () => {
        useArrivedFont();
        state.isReady = true;
        startStep(state.step);
    };
    const timer = setTimeout(start, FONT_TIMEOUT_MS);
    tibetanFontReady.then(() => {
        clearTimeout(timer);
        const isBusy = state.active || state.strokes.length > 0 || state.result;
        if (state.isReady && isBusy) state.isFontWaiting = true;
        else start();
    });
}

/** Measure every letter again. */
function useArrivedFont() {
    glyphCache.clear();
    state.isFontWaiting = false;
}

// ---------------------------------------------------------------------------
// The current character
// ---------------------------------------------------------------------------

function currentItem() {
    return CHARACTER_SETS[state.setName][state.index];
}

function currentGlyph() {
    return glyphFor(currentItem());
}

/** The learner picked a character, so today's session gives way. */
function chooseCharacter(setName, index) {
    endSession();
    selectCharacter(setName, index);
}

function selectCharacter(setName, index, step = state.step) {
    state.setName = setName;
    state.index = index;
    showSelection();
    updateNavigation();
    startStep(step);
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
    const index = state.index + direction;
    if (index >= 0 && index < CHARACTER_SETS[state.setName].length) chooseCharacter(state.setName, index);
}

/**
 * Work out letters in quiet moments, so that Next is instant. Writing from memory is compared
 * with every similar character, so then those are prepared as well, one per quiet moment.
 */
function prepareOtherCharacters() {
    if (isPreparing || state.active || !state.isReady) return;
    const next = CHARACTER_SETS[state.setName][state.index + 1];
    const wanted = [...(next ? [next] : []), ...(practiceMode() === 'memory' ? similarItems() : [])];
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
    const { size } = state;
    if (!size || !state.isReady) return;
    guideCtx.clearRect(0, 0, size, size);
    const drawFor = { watch: drawDemonstration, guided: drawGuidedLetter, free: drawWholeLetter, memory: drawHiddenLetter };
    drawFor[practiceMode()]();
    drawGuideLines(guideCtx, currentGlyph().layout, size);
}

function drawWholeLetter() {
    const { size, review } = state;
    const { layout, model } = currentGlyph();
    // After writing from memory, bring the letter to where the learner wrote it.
    const fit = review ? review.fit : IDENTITY_FIT;
    guideCtx.save();
    guideCtx.scale(1 / fit.scale, 1 / fit.scale);
    guideCtx.translate(-fit.dx * size, -fit.dy * size);
    drawLetter(guideCtx, currentItem().char, layout, size);
    if (review) drawMissedParts(guideCtx, model, review.covered, size);
    guideCtx.restore();
}

function drawHiddenLetter() {
    if (state.review || state.isPeeking) drawWholeLetter();
}

function drawDemonstration() {
    const { size, written } = state;
    const glyph = currentGlyph();
    const { char } = currentItem();
    drawLetter(guideCtx, char, glyph.layout, size);
    if (isDemonstrationOver()) {
        fillLetter(guideCtx, char, glyph.layout, size, STROKE_COLORS.ink);
        drawStrokeNumbers(guideCtx, glyph.paths, size);
        return;
    }
    drawWrittenStrokes(guideCtx, char, glyph, written, size);
    const current = written[written.length - 1];
    if (current) drawBadge(guideCtx, glyph.paths[current.index][0], current.index + 1, size);
}

function drawGuidedLetter() {
    const { size, guide } = state;
    const glyph = currentGlyph();
    const { char } = currentItem();
    if (isFinished(guide)) {
        fillLetter(guideCtx, char, glyph.layout, size, STROKE_COLORS.ink);
        return;
    }
    const next = nextStroke(guide);
    const written = guide.done.map((_, index) => ({ index, share: 1 })).filter(({ index }) => guide.done[index]);
    const started = guide.partial > 0 ? [{ index: next, share: guide.partial / pathLength(glyph.paths[next]) }] : [];
    drawLetter(guideCtx, char, glyph.layout, size);
    drawWrittenStrokes(guideCtx, char, glyph, [...written, ...started], size);
    drawNextStroke(guideCtx, glyph.paths[next], guide.partial, next + 1, size);
}

// ---------------------------------------------------------------------------
// Learner's ink
// ---------------------------------------------------------------------------

function bindPointerEvents() {
    // Without this, a long press or quick taps on an iPad start selecting text in the middle of writing.
    ui.trace.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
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
    // A stylus always counts, even if the hand holding it touched the screen first.
    const isExtraFinger = !e.isPrimary && e.pointerType !== 'pen';
    if (!state.isReady || isExtraFinger || e.button > 0 || isPalm(e)) return;
    if (state.active) {
        if (e.pointerType !== 'pen') return;
        discardStroke();          // the palm touched first; the stylus takes over
    }
    e.preventDefault();
    ui.trace.setPointerCapture(e.pointerId);
    prepareForInk();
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

/** Forget the stroke being drawn, and whatever it covered. */
function discardStroke() {
    state.active = null;
    ui.wrapper.classList.remove('touch-active');
    if (practiceMode() === 'guided') redrawInk();
    else refreshStep();
}

function endStroke(e) {
    if (!state.active || e.pointerId !== state.active.pointerId) return;
    if (e.type === 'pointercancel') {   // the device decided that this was a palm or a gesture
        discardStroke();
        return;
    }
    const { points } = state.active;
    cancelAnimationFrame(frameRequest);
    frameRequest = 0;
    paintNewInk();
    for (let i = state.active.painted; i < points.length; i++) paintPiece(traceCtx, points, i);
    tipCtx.clearRect(0, 0, state.size, state.size);
    state.active = null;
    ui.wrapper.classList.remove('touch-active');
    if (practiceMode() === 'guided') {
        judgeStroke(points);
    } else {
        state.strokes = [...state.strokes, points];
        showMeter();
    }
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
    if (practiceMode() !== 'free') return;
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
        if (practiceMode() === 'free') showMeter();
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

function paintPiece(ctx, points, i, color = inkColor(points[i])) {
    paintSegment(ctx, inkSegment(points, i), color, state.size);
}

/**
 * Green on the letter, red off it, when tracing freely or looking at a result. Otherwise plain:
 * guided strokes are judged when the pen lifts, and writing from memory must give nothing away.
 */
function inkColor(point) {
    if (practiceMode() !== 'free' && !state.review) return INK_COLORS.plain;
    const { x, y } = applyFit(state.review ? state.review.fit : IDENTITY_FIT, point);
    return isOnLetter(currentGlyph().model, x, y) ? INK_COLORS.onLetter : INK_COLORS.offLetter;
}

function redrawInk() {
    const { size } = state;
    if (!size) return;
    removeFadingInk();
    traceCtx.clearRect(0, 0, size, size);
    tipCtx.clearRect(0, 0, size, size);
    const strokes = state.active ? [...state.strokes, state.active.points] : state.strokes;
    strokes.forEach(points => points.forEach((_, i) => paintPiece(traceCtx, points, i)));
}

/** Let the ink fade away: quickly when perfect ink takes its place, slower after a mistake. */
function fadeInk(durationMs) {
    removeFadingInk();
    inkFade = ui.trace.animate([{ opacity: 1 }, { opacity: 0 }], { duration: durationMs, easing: 'ease-in', fill: 'forwards' });
    inkFade.onfinish = removeFadingInk;
}

function removeFadingInk() {
    if (!inkFade) return;
    inkFade.cancel();
    inkFade = null;
    traceCtx.clearRect(0, 0, state.size, state.size);
}
