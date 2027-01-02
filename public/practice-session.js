// Sambhota Tutor - today's practice: a short session of reviews and one new row of letters.
// A new letter goes through all three steps; a review is written straight from memory.
// Depends on review.js, picker.js, tracing.js and practice-steps.js.

function bindSession() {
    ui.today.querySelector('.start').addEventListener('click', beginSession);
    ui.today.querySelector('.stop').addEventListener('click', stopSession);
    document.addEventListener('visibilitychange', refreshSaved);
    window.addEventListener('pageshow', refreshSaved);
    window.addEventListener('storage', refreshSaved);
}

function planToday() {
    return planSession(teachingRows(), state.schedule, dayNumber(new Date()));
}

function beginSession() {
    state.session = startSession(planToday());
    showTask();
}

/** Go on to the next character. One that was forgotten at first comes back, even if Try again went well. */
function continueSession() {
    state.session = advanceSession(state.session, state.taskVerdict);
    showTask();
}

function showTask() {
    const task = currentTask(state.session);
    if (!task) {
        finishSession();
        return;
    }
    const { setName, index } = findCharacter(task.char);
    state.taskVerdict = null;
    selectCharacter(setName, index, task.isNew ? 'watch' : 'write');
}

function finishSession() {
    endSession();
    updateControls();
    const { reviews, fresh } = planToday();
    const more = reviews.length + fresh.length > 0 ? ' Come back tomorrow, or press Start to go on.' : '';
    say(`Well done! You finished this practice.${more}`, 'good');
}

function stopSession() {
    endSession();
    updateControls();
}

function endSession() {
    if (!state.session) return;
    state.session = null;
    showToday();
}

/** The card above the canvas: what is planned, or how far the session has come. */
function showToday() {
    const { session } = state;
    const set = (selector, text) => { ui.today.querySelector(selector).textContent = text; };
    const plan = planToday();
    const hasPlan = plan.reviews.length + plan.fresh.length > 0;
    ui.today.querySelector('.start').hidden = Boolean(session) || !hasPlan;
    ui.today.querySelector('.stop').hidden = !session;
    ui.today.querySelector('.session-bar').hidden = !session;
    if (session) {
        const total = session.tasks.length;
        set('.title', `Today's practice: ${session.position + 1} of ${total}`);
        set('.detail', describeTask(currentTask(session)));
        ui.today.querySelector('.session-bar span').style.transform = `scaleX(${session.position / total})`;
        return;
    }
    set('.title', hasPlan ? 'Today\'s practice' : 'All done for today');
    set('.detail', hasPlan ? describePlan(plan) : describeRest());
}

function describeTask({ isNew }) {
    if (!isNew) return 'Review: write it from memory.';
    return `New: ${hasStrokes() ? 'watch it, ' : ''}trace it, then write it from memory.`;
}

function describePlan({ reviews, fresh }) {
    // While the learner writes one of these from memory, the card must not show it.
    const isAnswer = state.step === 'write' && !state.verdict && fresh.includes(currentItem().char);
    const parts = [
        ...(reviews.length ? [`${reviews.length} to review`] : []),
        ...(fresh.length ? [`${fresh.length} new${isAnswer ? '' : `: ${fresh.join(' ')}`}`] : [])
    ];
    return `${parts.join(' · ')}${describeKnown()}`;
}

function describeRest() {
    const dues = Object.values(state.schedule).map(record => record.due);
    return `The next review is ${describeWait(Math.min(...dues), dayNumber(new Date()))}.${describeKnown()}`;
}

function describeKnown() {
    const letters = CHARACTER_SETS.consonants;
    const known = letters.filter(item => isKnown(state.schedule[item.char])).length;
    return known ? ` · You can write ${known} of ${letters.length} letters from memory` : '';
}
