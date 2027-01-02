const test = require('node:test');
const assert = require('node:assert/strict');
const {
    REVIEW_DAYS, dayNumber, parseSchedule, withReview, isKnown, planSession, startSession,
    currentTask, advanceSession, describeWait
} = require('../public/review.js');

const TODAY = 20000;
const ROWS = [['ཀ', 'ཁ', 'ག', 'ང'], ['ཅ', 'ཆ', 'ཇ', 'ཉ']];

test('dayNumber changes at local midnight', () => {
    const lateEvening = dayNumber(new Date(2027, 0, 2, 23, 59));
    assert.equal(dayNumber(new Date(2027, 0, 2, 0, 1)), lateEvening);
    assert.equal(dayNumber(new Date(2027, 0, 3, 0, 1)), lateEvening + 1);
});

test('remembering a letter moves its next review further away each time', () => {
    let schedule = {};
    let today = TODAY;
    for (const days of [...REVIEW_DAYS, REVIEW_DAYS[REVIEW_DAYS.length - 1]]) {
        schedule = withReview(schedule, 'ཀ', true, today);
        assert.equal(schedule.ཀ.due, today + days);
        today = schedule.ཀ.due;
    }
});

test('writing a letter again before it is due does not push the review away', () => {
    const once = withReview({}, 'ཀ', true, TODAY);
    assert.deepEqual(withReview(once, 'ཀ', true, TODAY), once);
});

test('forgetting brings a letter back today without losing all progress', () => {
    const before = Object.freeze({ ཀ: Object.freeze({ level: 4, due: TODAY }) });
    const after = withReview(before, 'ཀ', false, TODAY);
    assert.deepEqual(after.ཀ, { level: 2, due: TODAY });
    assert.deepEqual(before.ཀ, { level: 4, due: TODAY });
    assert.equal(isKnown(withReview({}, 'ཀ', false, TODAY).ཀ), false);
    assert.equal(isKnown(withReview({}, 'ཀ', true, TODAY).ཀ), true);
    assert.equal(isKnown(undefined), false);
});

test('looking at a letter counts as not remembered only when its review is due', () => {
    const schedule = { ཀ: { level: 5, due: 130 }, ཁ: { level: 2, due: 100 } };
    assert.equal(withReview(schedule, 'ཀ', false, 100, { hadHelp: true }), schedule, 'not due yet: the plan stands');
    assert.deepEqual(withReview(schedule, 'ཁ', false, 100, { hadHelp: true }).ཁ, { level: 1, due: 100 });
    assert.deepEqual(withReview({}, 'ག', false, 100, { hadHelp: true }).ག, { level: 0, due: 100 });
    assert.deepEqual(withReview(schedule, 'ཀ', false, 100).ཀ, { level: 2, due: 100 }, 'really forgotten');
});

test('a first session teaches the first row of the alphabet', () => {
    assert.deepEqual(planSession(ROWS, {}, TODAY), { reviews: [], fresh: ROWS[0] });
});

test('a session finishes a started row before the next one', () => {
    const schedule = { ཀ: { level: 1, due: TODAY + 1 }, ཁ: { level: 1, due: TODAY + 1 } };
    assert.deepEqual(planSession(ROWS, schedule, TODAY).fresh, ['ག', 'ང']);
});

test('letters due for review come back, the longest overdue first', () => {
    const schedule = {
        ཀ: { level: 2, due: TODAY }, ཁ: { level: 1, due: TODAY - 3 },
        ག: { level: 1, due: TODAY + 1 }, ང: { level: 1, due: TODAY - 1 }
    };
    const plan = planSession(ROWS, schedule, TODAY);
    assert.deepEqual(plan.reviews, ['ཁ', 'ང', 'ཀ']);
    assert.deepEqual(plan.fresh, ROWS[1]);
});

test('with everything learned and nothing due there is nothing to do', () => {
    const schedule = Object.fromEntries(ROWS.flat().map(char => [char, { level: 1, due: TODAY + 1 }]));
    assert.deepEqual(planSession(ROWS, schedule, TODAY), { reviews: [], fresh: [] });
});

test('a session reviews first, then teaches, and repeats what was forgotten at the end', () => {
    let session = startSession({ reviews: ['ཀ'], fresh: ['ཁ'] });
    assert.deepEqual(currentTask(session), { char: 'ཀ', isNew: false, repeats: 0 });
    session = advanceSession(session, false);
    assert.deepEqual(currentTask(session), { char: 'ཁ', isNew: true, repeats: 0 });
    session = advanceSession(session, true);
    assert.deepEqual(currentTask(session), { char: 'ཀ', isNew: false, repeats: 1 });
    session = advanceSession(session, true);
    assert.equal(currentTask(session), null);
});

test('a hard letter does not keep a session going forever', () => {
    let session = startSession({ reviews: ['ཀ'], fresh: [] });
    let rounds = 0;
    while (currentTask(session)) {
        session = advanceSession(session, false);
        rounds += 1;
        assert.ok(rounds < 10);
    }
    assert.equal(rounds, 3);
});

test('describeWait speaks in days', () => {
    assert.equal(describeWait(TODAY + 1, TODAY), 'tomorrow');
    assert.equal(describeWait(TODAY + 7, TODAY), 'in 7 days');
    assert.equal(describeWait(TODAY, TODAY), 'today');
});

test('parseSchedule ignores damaged data', () => {
    assert.deepEqual(parseSchedule('{"ཀ":{"level":1,"due":20000}}'), { ཀ: { level: 1, due: 20000 } });
    const damaged = '{"ཀ":{"level":99,"due":1},"ཁ":{"level":1},"ག":3,"ང":null,"ཅ":{"level":-1,"due":5}}';
    assert.deepEqual(parseSchedule(damaged), {});
    for (const bad of [null, '', 'not json', '[]', '5', 'null']) assert.deepEqual(parseSchedule(bad), {});
});
