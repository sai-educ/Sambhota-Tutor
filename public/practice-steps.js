// Sambhota Tutor - the three steps of practising a character: watch, trace, write from memory.
//
// Help fades from step to step. First the letter is written for the learner, then they write it
// with an arrow to follow, and at last without any help, which is what makes it stick.
// Depends on stroke-guide.js, stroke-view.js, tracing.js and practice-check.js.

const PEEK_MS = 1500;
const ACCEPTED_FADE_MS = 220;
const REJECTED_FADE_MS = 700;

let stopPlaying = () => {};
let peekTimer = null;

/** What the canvas is for right now: 'watch', 'guided', 'free' (no stroke data) or 'memory'. */
function practiceMode() {
    if (state.step === 'write') return 'memory';
    if (!hasStrokes()) return 'free';
    return state.step === 'watch' ? 'watch' : 'guided';
}

/** Whether we can show how the current character is written. Unknown until the font is ready. */
function hasStrokes() {
    if (!state.isReady) return Boolean(STROKE_PATHS[currentItem().char]);
    return Boolean(currentGlyph().paths);
}

function bindControls() {
    ui.steps.forEach(tab => tab.addEventListener('click', () => {
        if (tab.dataset.step === state.step) restartStep();
        else startStep(tab.dataset.step);
    }));
    ui.prev.addEventListener('click', () => navigate(-1));
    ui.next.addEventListener('click', () => navigate(1));
    ui.replay.addEventListener('click', () => startStep('watch'));
    ui.undo.addEventListener('click', undoStroke);
    ui.clear.addEventListener('click', restartStep);
    ui.hint.addEventListener('click', giveHint);
    ui.check.addEventListener('click', checkWriting);
    ui.forward.addEventListener('click', goForward);
    document.addEventListener('keydown', handleShortcut);
}

function handleShortcut(e) {
    const isUndo = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z';
    if (isUndo) {
        e.preventDefault();
        undoStroke();
        return;
    }
    // Arrow keys belong to the tabs when one is focused, and must not end today's practice by accident.
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || state.session) return;
    if (e.target.closest('[role="tablist"]')) return;
    if (e.key === 'ArrowLeft') navigate(-1);
    else if (e.key === 'ArrowRight') navigate(1);
}

/** Begin a step of the current character with an empty canvas. */
function startStep(step) {
    if (state.isFontWaiting) useArrivedFont();
    stopHelp();
    Object.assign(state, {
        step, strokes: [], active: null, written: [], earlierGuides: [], guide: null,
        isPeeking: false, hasSeenLetter: false, verdict: null
    });
    ui.wrapper.classList.remove('touch-active');
    showHeader();
    refreshStep();
    if (practiceMode() === 'watch') demonstrate();
    prepareOtherCharacters();
}

/** Start the same step again. Clearing the canvas after a peek does not undo the peek. */
function restartStep() {
    const isSameAttempt = state.step === 'write' && !state.result;
    const hasSeenLetter = isSameAttempt && state.hasSeenLetter;
    startStep(state.step);
    state.hasSeenLetter = hasSeenLetter;
}

/** Drop any result on screen, then work out and redraw everything from the strokes. */
function refreshStep() {
    state.review = null;
    state.result = null;
    if (!state.isReady) {
        updateControls();
        return;
    }
    const { model, paths } = currentGlyph();
    const { covered, coverage } = assessTrace(model, state.strokes);
    state.covered = covered;
    state.coveredCount = Math.round(coverage * covered.length);
    if (paths && !state.guide) state.guide = startGuide(paths);
    updateControls();
    showMeter();
    showInstruction();
    drawGuide();
    redrawInk();
}

function stopHelp() {
    stopPlaying();
    stopPlaying = () => {};
    clearTimeout(peekTimer);
    if (state.isPeeking) hidePeek();
    if (state.size) tipCtx.clearRect(0, 0, state.size, state.size);
}

/** Called when the pen touches the canvas: clear whatever is in the way. */
function prepareForInk() {
    const mode = practiceMode();
    removeFadingInk();
    stopHelp();
    if (mode === 'watch') {
        startStep('trace');       // drawing along means they want to trace
    } else if (state.result && mode !== 'guided') {
        refreshStep();            // keep writing after Check
    }
}

// ---------------------------------------------------------------------------
// Words and buttons
// ---------------------------------------------------------------------------

/** What the character is. While writing from memory it asks for the letter without showing it. */
function showHeader() {
    const item = currentItem();
    const isHidden = state.step === 'write';
    ui.currentChar.textContent = isHidden ? '?' : item.char;
    ui.currentCharInfo.textContent = isHidden ? item.prompt : item.info;
    ui.currentCharSound.textContent = item.sound;
    ui.picker.classList.toggle('is-hiding', isHidden);
    showWord(!isHidden);
    showToday();
}

/** The letter at work in a word. Hidden while it would give the answer away. */
function showWord(isShown) {
    const { word } = currentItem();
    ui.word.hidden = !isShown || !word;
    if (ui.word.hidden) return;
    ui.word.querySelector('.tibetan').textContent = word.tibetan;
    ui.word.querySelector('.meaning').textContent = `${word.phonetic} · ${word.meaning}`;
    ui.word.querySelector('.note').textContent = word.note || '';
}

/** Speak to the learner in the line above the canvas. */
function say(text, tone = 'plain', stars = null) {
    ui.coach.className = `coach tone-${tone}`;
    ui.coach.querySelector('.stars').textContent = stars === null ? '' : '★'.repeat(stars) + '☆'.repeat(3 - stars);
    ui.coach.querySelector('.text').textContent = text;
}

function showInstruction() {
    const mode = practiceMode();
    if (mode === 'watch') say('Watch how the letter is written.');
    else if (mode === 'guided') say(strokeMessage({ verdict: null, guide: state.guide, strokes: currentGlyph().paths }));
    else if (mode === 'free') say(`Trace over the ${currentItem().isNumber ? 'numeral' : 'letter'}, then press Check.`);
    else say('Write it from memory, nice and large, then press Check.');
}

/** Show only the buttons that make sense now, with one clear way forward. */
function updateControls() {
    const mode = practiceMode();
    const isDone = Boolean(state.result);
    const canCheck = mode === 'free' || mode === 'memory';
    const focused = document.activeElement;
    ui.steps.forEach(tab => {
        const isActive = tab.dataset.step === (mode === 'free' ? 'trace' : state.step);
        tab.classList.toggle('active', isActive);
        tab.setAttribute('aria-pressed', String(isActive));
        if (tab.dataset.step === 'watch') tab.disabled = !hasStrokes();
    });
    ui.replay.hidden = mode !== 'watch';
    ui.undo.hidden = mode === 'watch' || isDone;
    ui.clear.hidden = mode === 'watch';
    ui.clear.querySelector('.label').textContent = isDone ? 'Try again' : 'Clear';
    ui.hint.hidden = isDone || !(mode === 'guided' || mode === 'memory');
    ui.hint.querySelector('.label').textContent = mode === 'memory' ? 'Peek' : 'Show me';
    ui.check.hidden = !canCheck || isDone;
    ui.forward.hidden = !(mode === 'watch' || isDone);
    ui.forward.querySelector('.label').textContent = forwardStep().label;
    ui.legend.hidden = !(mode === 'free' || state.review);
    ui.missedLegend.hidden = !(state.review && state.review.missedPart);
    ui.stats.textContent = state.review ? describeStats(state.review) : '';
    if (focused && focused.hidden) keepFocus();
}

/** When the button just pressed disappears, keyboard users continue from the one that replaces it. */
function keepFocus() {
    const next = [ui.forward, ui.check, ui.hint, ui.clear].find(button => !button.hidden);
    if (next) next.focus({ preventScroll: true });
}

/** Where the main button leads. */
function forwardStep() {
    const nextItem = CHARACTER_SETS[state.setName][state.index + 1];
    const mode = practiceMode();
    if (mode === 'watch') return { label: 'Trace it', go: () => startStep('trace') };
    if (mode !== 'memory') return { label: 'Write from memory', go: () => startStep('write') };
    if (state.session) return { label: 'Continue', go: continueSession };
    if (state.result && state.result.stars < 2) return { label: 'Trace it again', go: () => startStep('trace') };
    if (!nextItem) return { label: 'Write it again', go: () => startStep('write') };
    return { label: 'Next letter', go: () => goToNextCharacter(nextItem) };
}

function goForward() {
    forwardStep().go();
}

/** A new letter starts with watching; one the learner knows goes straight to memory. */
function goToNextCharacter(item) {
    const step = isKnown(state.schedule[item.char]) ? 'write' : 'watch';
    selectCharacter(state.setName, state.index + 1, step);
}

/** Strokes written so far, or how much of a numeral is covered. Hidden where it would give hints. */
function showMeter() {
    const mode = practiceMode();
    const share = mode === 'guided'
        ? state.guide.done.filter(Boolean).length / state.guide.done.length
        : state.coveredCount / Math.max(state.covered.length, 1);
    ui.meter.classList.toggle('is-off', mode === 'watch' || mode === 'memory');
    ui.meterBar.style.transform = `scaleX(${share})`;
    ui.meter.setAttribute('aria-valuenow', String(Math.round(share * 100)));
}

// ---------------------------------------------------------------------------
// Watch
// ---------------------------------------------------------------------------

function demonstrate() {
    if (!state.isReady) return;
    const { paths } = currentGlyph();
    const finish = () => {
        state.written = paths.map((_, index) => ({ index, share: 1 }));
        drawGuide();
        say(`${paths.length} strokes, in this order. Now try it yourself.`);
    };
    if (prefersStillness()) {
        finish();
        return;
    }
    stopPlaying = playStrokes(paths, paths.map((_, i) => i), written => {
        state.written = written;
        drawGuide();
    }, finish);
}

function prefersStillness() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function isDemonstrationOver() {
    const { written } = state;
    return written.length === currentGlyph().paths.length && written.every(({ share }) => share === 1);
}

// ---------------------------------------------------------------------------
// Trace, stroke by stroke
// ---------------------------------------------------------------------------

/** Check a stroke as soon as the pen lifts. Good ink turns into perfect ink; the rest fades. */
function judgeStroke(points) {
    const { paths } = currentGlyph();
    const before = state.guide;
    const { guide, verdict } = applyStroke(before, paths, points);
    if (verdict === 'tooShort' || verdict === 'extra') {
        fadeInk(ACCEPTED_FADE_MS);
        return;
    }
    const isAccepted = verdict !== 'off' && verdict !== 'backwards';
    state.guide = guide;
    if (isAccepted) state.earlierGuides = [...state.earlierGuides, before];
    else points.forEach((_, i) => paintPiece(traceCtx, points, i, INK_COLORS.offLetter));
    fadeInk(isAccepted ? ACCEPTED_FADE_MS : REJECTED_FADE_MS);
    drawGuide();
    showMeter();
    if (isFinished(guide)) {
        finishGuidedTracing();
        return;
    }
    say(strokeMessage({ verdict, guide, strokes: paths }), isAccepted ? 'plain' : 'retry');
    if (guide.misses >= MISSES_BEFORE_HINT) showNextStroke();
}

function finishGuidedTracing() {
    const stars = guideStars(state.guide);
    state.result = { stars };
    rememberStars(currentItem(), stars);
    updateControls();
    const praise = stars === 3 ? 'Every stroke right the first time.' : 'You wrote the whole letter.';
    say(`${praise} Now try it from memory.`, 'good', stars);
}

/** Write the next stroke for the learner, faintly, on top of the letter. */
function showNextStroke() {
    const glyph = currentGlyph();
    const { char } = currentItem();
    stopHelp();
    const clearTip = () => tipCtx.clearRect(0, 0, state.size, state.size);
    const drawTip = written => {
        clearTip();
        tipCtx.save();
        tipCtx.globalAlpha = 0.55;
        drawWrittenStrokes(tipCtx, char, glyph, written, state.size, STROKE_COLORS.guide);
        tipCtx.restore();
    };
    const index = nextStroke(state.guide);
    if (prefersStillness()) {
        drawTip([{ index, share: 1 }]);
        const timer = setTimeout(clearTip, PEEK_MS);
        stopPlaying = () => clearTimeout(timer);
        return;
    }
    stopPlaying = playStrokes(glyph.paths, [index], drawTip, clearTip);
}

function undoStroke() {
    if (state.active || state.result || practiceMode() === 'watch') return;
    if (practiceMode() === 'guided') {
        const previous = state.earlierGuides[state.earlierGuides.length - 1];
        if (!previous) return;
        state.earlierGuides = state.earlierGuides.slice(0, -1);
        state.guide = { ...previous, totalMisses: state.guide.totalMisses };
    } else {
        state.strokes = state.strokes.slice(0, -1);
    }
    stopHelp();
    refreshStep();
}

// ---------------------------------------------------------------------------
// Hints
// ---------------------------------------------------------------------------

function giveHint() {
    if (!state.isReady || state.active) return;
    if (practiceMode() === 'guided') {
        showNextStroke();
        return;
    }
    stopHelp();
    state.isPeeking = true;
    state.hasSeenLetter = true;
    drawGuide();
    peekTimer = setTimeout(hidePeek, PEEK_MS);
}

function hidePeek() {
    state.isPeeking = false;
    drawGuide();
}
