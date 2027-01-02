// Sambhota Tutor - Settings page. Depends on gemini.js.

const FEEDBACK_MS = 3000;
const EYE_OPEN = '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle>';
const EYE_CLOSED = '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line>';

let feedbackTimer = null;

document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('api-key').value = loadStoredApiKey();
    document.getElementById('toggle-key-btn').addEventListener('click', toggleKeyVisibility);
    document.getElementById('save-key-btn').addEventListener('click', saveKey);
    document.getElementById('remove-key-btn').addEventListener('click', removeKey);
    document.getElementById('clear-data-btn').addEventListener('click', clearAllData);
});

// Going back to this page can bring it back as it was, with a key that has been changed since.
window.addEventListener('pageshow', e => {
    if (e.persisted) document.getElementById('api-key').value = loadStoredApiKey();
});

function showFeedback(kind, text) {
    const feedback = document.getElementById('api-feedback');
    const span = document.createElement('span');
    span.className = kind;
    span.textContent = text;
    feedback.replaceChildren(span);
    clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => feedback.replaceChildren(), FEEDBACK_MS);
}

function toggleKeyVisibility() {
    const input = document.getElementById('api-key');
    const isHidden = input.type === 'password';
    input.type = isHidden ? 'text' : 'password';
    document.getElementById('eye-icon').innerHTML = isHidden ? EYE_CLOSED : EYE_OPEN;
}

function saveKey() {
    const key = document.getElementById('api-key').value.trim();
    if (!key) {
        showFeedback('error', 'Please enter an API key.');
        return;
    }
    if (!isLikelyApiKey(key)) {
        showFeedback('error', 'That does not look like a Gemini API key. Copy the whole key, without spaces.');
        return;
    }
    if (!storeApiKey(key)) {
        showFeedback('error', 'Your browser would not let us save the key (private browsing?).');
        return;
    }
    showFeedback('success', 'API key saved.');
}

function removeKey() {
    if (!window.confirm('Remove your API key from this browser?')) return;
    forgetApiKey();
    document.getElementById('api-key').value = '';
    showFeedback('success', 'API key removed.');
}

function clearAllData() {
    if (!window.confirm('This removes your API key and everything else Sambhota Tutor saved in this browser. Continue?')) return;
    try {
        window.localStorage.clear();
    } catch (error) {
        showFeedback('error', 'Your browser would not let us clear saved data.');
        return;
    }
    document.getElementById('api-key').value = '';
    showFeedback('success', 'All saved data cleared.');
}
