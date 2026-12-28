// Sambhota Tutor - remembers the best stars for each character, in this browser only.

const PROGRESS_STORAGE = 'trace_progress';
const MAX_STARS = 3;

/** Read saved progress text into { character: stars }, dropping anything malformed. */
function parseProgress(text) {
    let saved;
    try {
        saved = JSON.parse(text);
    } catch (error) {
        return {};   // damaged data; start fresh rather than break the page
    }
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {};
    return Object.fromEntries(Object.entries(saved)
        .filter(([, stars]) => Number.isInteger(stars) && stars >= 1 && stars <= MAX_STARS));
}

/** Progress with a new result added. A lower score never replaces a better one. */
function withResult(progress, char, stars) {
    if (stars <= (progress[char] || 0)) return progress;
    return { ...progress, [char]: stars };
}

function loadProgress() {
    try {
        return parseProgress(window.localStorage.getItem(PROGRESS_STORAGE));
    } catch (error) {
        return {};   // storage blocked (e.g. private mode); practice works without it
    }
}

/** Returns false if the browser refused to save. */
function saveProgress(progress) {
    try {
        window.localStorage.setItem(PROGRESS_STORAGE, JSON.stringify(progress));
        return true;
    } catch (error) {
        return false;
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { parseProgress, withResult };
}
