// Sambhota Tutor - scores free tracing and writing from memory, and remembers the results.
// Depends on trace-core.js, shape-match.js, progress.js, review.js, picker.js and tracing.js.

/** Stars that count as having remembered a letter. */
const REMEMBERED_STARS = 2;

/** Looking at the letter first is fine, but it is not full marks. */
const MAX_STARS_AFTER_LOOKING = 2;

function checkWriting() {
    if (!state.isReady || state.active || state.result) return;
    stopHelp();
    const isFromMemory = practiceMode() === 'memory';
    const result = isFromMemory ? reviewMemory() : reviewTracing();
    if (result.rating === 'empty') {
        say(feedbackFor(result), 'retry');
        return;
    }
    // Only the first Check of an attempt shows what the learner remembered: after it the letter is
    // on screen, so adding to the writing and checking again must not change the verdict.
    const earlier = state.verdict;
    const hadHelp = isFromMemory && (earlier ? earlier.hadHelp : state.hasSeenLetter);
    const stars = hadHelp ? Math.min(result.stars, MAX_STARS_AFTER_LOOKING) : result.stars;
    const isRemembered = earlier ? earlier.isRemembered : isFromMemory && !hadHelp && stars >= REMEMBERED_STARS;
    state.review = result;
    state.result = { stars };
    rememberStars(currentItem(), stars);
    if (isFromMemory && !earlier) {
        state.verdict = { isRemembered, hadHelp };
        if (state.taskVerdict === null) state.taskVerdict = isRemembered;
        rememberReview(currentItem(), state.verdict);
    }
    state.hasSeenLetter = true;      // the letter is on screen now
    showAnswer();
    drawGuide();
    redrawInk();
    updateControls();
    say(describeResult(result, { isRemembered, hadHelp }), stars >= REMEMBERED_STARS ? 'good' : 'retry', stars);
}

/** Show the letter again in every place that hid it. */
function showAnswer() {
    ui.currentChar.textContent = currentItem().char;
    ui.picker.classList.remove('is-hiding');
    showWord(true);
    showToday();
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
    const inkLength = samples.length * SAMPLE_SPACING * fit.scale;
    const isUnlike = !hasShapeOf({ gap, inkLength, letterLength: model.length });
    return describeAssessment(assessTrace(model, state.strokes, fit), { isFromMemory: true, lookalike, isUnlike });
}

function describeAssessment(assessment, { isFromMemory = false, lookalike = null, isUnlike = false } = {}) {
    const item = currentItem();
    const { model, layout } = currentGlyph();
    const lines = item.isNumber ? {} : { headY: layout.headY, baseY: layout.baseY, vowelPosition: item.vowelPosition };
    return {
        ...assessment,
        ...scoreTrace({ ...assessment, isOtherShape: Boolean(lookalike) || isUnlike }),
        missedPart: describeMissedPart(model, assessment.covered, lines),
        isFromMemory,
        lookalike,
        isUnlike
    };
}

/** Characters a learner could mix up with the current one: numerals with numerals, letters with letters. */
function similarItems() {
    const current = currentItem();
    const { consonants, vowels, numbers } = CHARACTER_SETS;
    return (current.isNumber ? numbers : [...consonants, ...vowels]).filter(item => item !== current);
}

/** Feedback, and for writing from memory when the letter comes back. */
function describeResult(result, { isRemembered, hadHelp }) {
    const feedback = feedbackFor(result);
    if (hadHelp && result.stars >= REMEMBERED_STARS) return 'Good work! You had a look at the letter, so try once more without.';
    if (!isRemembered || state.session) return feedback;
    const record = state.schedule[currentItem().char];
    if (!record) return feedback;      // all data was cleared in another tab
    return `${feedback} It comes back for review ${describeWait(record.due, dayNumber(new Date()))}.`;
}

function describeStats(result) {
    const verb = result.isFromMemory ? 'written' : 'covered';
    return `Letter ${verb}: ${Math.round(result.coverage * 100)}% · On the letter: ${Math.round(result.accuracy * 100)}%`;
}

/** Keep the best stars for a character. */
function rememberStars(item, stars) {
    // Read again first: another tab or Clear All Data may have changed it since this page opened.
    const saved = loadProgress();
    const updated = withResult(saved, item.char, stars);
    if (updated !== saved) state.canSave = saveProgress(updated);
    // If the browser refuses to save, stars still show until the page closes.
    state.progress = withResult(state.progress, item.char, stars);
    showStanding(item);
}

/** Plan when a character comes back. */
function rememberReview(item, { isRemembered, hadHelp }) {
    const today = dayNumber(new Date());
    // As with stars: build on what is saved now, and keep working if nothing can be saved.
    state.canSave = saveSchedule(withReview(loadSchedule(), item.char, isRemembered, today, { hadHelp }));
    state.schedule = withReview(state.schedule, item.char, isRemembered, today, { hadHelp });
    showStanding(item);
}

/** Catch up with a new day, another tab or Clear All Data when the learner comes back to the page. */
function refreshSaved() {
    if (document.visibilityState !== 'visible') return;
    if (state.canSave) {
        state.progress = loadProgress();
        state.schedule = loadSchedule();
        Object.values(CHARACTER_SETS).flat().forEach(showStanding);
    }
    showToday();
}
