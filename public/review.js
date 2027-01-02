// Sambhota Tutor - decides what to practise today, and remembers it in this browser only.
//
// Writing a letter from memory just before it would be forgotten is what makes it last. So each
// letter comes back after 1 day, then 3, 7, 16 and 35, and sooner again if it was forgotten.
// New letters arrive a row at a time, as in the traditional ka-kha chart.
//
// Everything except loadSchedule and saveSchedule is a pure function, tested in Node.
// A schedule is { character: { level, due } }, where `due` is a day number from dayNumber.

const REVIEW_STORAGE = 'review_schedule';

/** Days until the next review, for each time in a row a letter was remembered. */
const REVIEW_DAYS = [1, 3, 7, 16, 35];

/** The most reviews in one session, so that a long break does not end in a mountain of them. */
const MAX_REVIEWS = 12;

/** A forgotten letter returns at the end of the session, at most this many times. */
const MAX_REPEATS = 2;

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** Days since 1970 in the learner's own time zone, so a new day starts at their midnight. */
function dayNumber(date) {
    return Math.floor((date.getTime() - date.getTimezoneOffset() * MINUTE_MS) / DAY_MS);
}

function isValidRecord(record) {
    return Boolean(record) && Number.isInteger(record.level) && Number.isInteger(record.due)
        && record.level >= 0 && record.level <= REVIEW_DAYS.length;
}

/** Read a saved schedule, dropping anything malformed. */
function parseSchedule(text) {
    let saved;
    try {
        saved = JSON.parse(text);
    } catch (error) {
        return {};   // damaged data; start fresh rather than break the page
    }
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
    return Object.fromEntries(Object.entries(saved)
        .filter(([, record]) => isValidRecord(record))
        .map(([char, { level, due }]) => [char, { level, due }]));
}

/**
 * The schedule after writing a character from memory. Writing it only after a look at the letter
 * shows that it was forgotten if its review is due, and says nothing if it is not.
 */
function withReview(schedule, char, isRemembered, today, { hadHelp = false } = {}) {
    const record = schedule[char] || { level: 0, due: today };
    if (hadHelp && record.due > today) return schedule;
    if (!isRemembered) {
        return { ...schedule, [char]: { level: Math.floor(record.level / 2), due: today } };
    }
    if (record.due > today) return schedule;   // extra practice; the review still comes as planned
    const level = Math.min(record.level + 1, REVIEW_DAYS.length);
    return { ...schedule, [char]: { level, due: today + REVIEW_DAYS[level - 1] } };
}

/** Whether the learner has written this character from memory. */
function isKnown(record) {
    return Boolean(record) && record.level > 0;
}

/**
 * What to practise today: letters due for review, and the next row that is not learned yet.
 * @param {string[][]} rows characters in teaching order
 */
function planSession(rows, schedule, today) {
    const reviews = rows.flat()
        .filter(char => schedule[char] && schedule[char].due <= today)
        .sort((a, b) => schedule[a].due - schedule[b].due)
        .slice(0, MAX_REVIEWS);
    const nextRow = rows.find(row => row.some(char => !schedule[char])) || [];
    return { reviews, fresh: nextRow.filter(char => !schedule[char]) };
}

function startSession({ reviews, fresh }) {
    const task = (char, isNew) => ({ char, isNew, repeats: 0 });
    return { tasks: [...reviews.map(c => task(c, false)), ...fresh.map(c => task(c, true))], position: 0 };
}

/** The character to practise now, or null when the session is over. */
function currentTask(session) {
    return session.tasks[session.position] || null;
}

/** Go to the next character. A forgotten one comes back at the end. */
function advanceSession(session, isRemembered) {
    const { char, repeats } = currentTask(session);
    const isRepeated = !isRemembered && repeats < MAX_REPEATS;
    return {
        tasks: isRepeated ? [...session.tasks, { char, isNew: false, repeats: repeats + 1 }] : session.tasks,
        position: session.position + 1
    };
}

/** When a review is due, in words. */
function describeWait(due, today) {
    const days = due - today;
    if (days <= 0) return 'today';
    return days === 1 ? 'tomorrow' : `in ${days} days`;
}

function loadSchedule() {
    try {
        return parseSchedule(window.localStorage.getItem(REVIEW_STORAGE));
    } catch (error) {
        return {};   // storage blocked (e.g. private mode); practice works without it
    }
}

/** Returns false if the browser refused to save. */
function saveSchedule(schedule) {
    try {
        window.localStorage.setItem(REVIEW_STORAGE, JSON.stringify(schedule));
        return true;
    } catch (error) {
        return false;
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        REVIEW_DAYS, dayNumber, parseSchedule, withReview, isKnown, planSession, startSession,
        currentTask, advanceSession, describeWait
    };
}
