// Sambhota Tutor - AI tutor chat page. Depends on gemini.js.

let chatHistory = [];   // [{ role: 'user' | 'model', text }], replaced (never mutated) on each turn
let isSending = false;

document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('save-key-btn').addEventListener('click', saveKey);
    document.getElementById('api-key-input').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') saveKey();
    });
    document.getElementById('clear-chat-btn').addEventListener('click', clearChat);
    document.getElementById('remove-key-btn').addEventListener('click', removeKey);
    document.getElementById('send-btn').addEventListener('click', () => sendMessage());
    document.getElementById('chat-input').addEventListener('keydown', (e) => {
        // Ignore Enter while an input method (e.g. a Tibetan keyboard) is composing text.
        if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) {
            e.preventDefault();
            sendMessage();
        }
    });
    document.querySelectorAll('.example-btn').forEach(btn => {
        btn.addEventListener('click', () => askExample(btn.dataset.question));
    });
    refreshKeyStatus();
});

function refreshKeyStatus() {
    const hasKey = isLikelyApiKey(loadStoredApiKey());
    const keyInput = document.getElementById('api-key-input');

    document.getElementById('status-configured').hidden = !hasKey;
    document.getElementById('status-missing').hidden = hasKey;
    document.getElementById('chat-disabled-notice').hidden = hasKey;
    document.getElementById('chat-input').disabled = !hasKey;
    document.getElementById('send-btn').disabled = !hasKey;
    document.getElementById('save-key-btn').disabled = hasKey;
    keyInput.disabled = hasKey;
    keyInput.value = hasKey ? '••••••••••••••••' : '';
}

function showKeyFeedback(kind, text) {
    const feedback = document.getElementById('api-key-feedback');
    feedback.replaceChildren();
    if (!text) return;
    const span = document.createElement('span');
    span.className = kind;
    span.textContent = text;
    feedback.appendChild(span);
}

function saveKey() {
    const key = document.getElementById('api-key-input').value.trim();
    if (!key) {
        showKeyFeedback('error', 'Please paste your API key first.');
        return;
    }
    if (!isLikelyApiKey(key)) {
        showKeyFeedback('error', 'That does not look like a Gemini API key. It should start with "AIza".');
        return;
    }
    if (!storeApiKey(key)) {
        showKeyFeedback('error', 'Your browser would not let us save the key (private browsing?).');
        return;
    }
    showKeyFeedback('success', 'API key saved. You can start chatting below.');
    refreshKeyStatus();
    document.getElementById('chat-input').focus();
}

function removeKey() {
    forgetApiKey();
    showKeyFeedback('success', 'API key removed from this browser.');
    refreshKeyStatus();
}

async function sendMessage(text) {
    const input = document.getElementById('chat-input');
    const question = (text !== undefined ? text : input.value).trim();
    const apiKey = loadStoredApiKey();
    if (!question || isSending || !isLikelyApiKey(apiKey)) return;

    isSending = true;
    input.value = '';
    setSendingState(true);
    appendMessage('user', question);
    const loading = appendMessage('assistant', 'Thinking', { loading: true });

    const pending = [...chatHistory, { role: 'user', text: question }];
    try {
        const reply = await askGemini(apiKey, pending);
        chatHistory = [...pending, { role: 'model', text: reply }];
        loading.remove();
        appendMessage('assistant', reply, { formatted: true });
    } catch (error) {
        loading.remove();
        appendMessage('assistant', error.message, { isError: true });
    } finally {
        isSending = false;
        setSendingState(false);
        input.focus();
    }
}

function setSendingState(sending) {
    document.getElementById('send-btn').disabled = sending;
    document.getElementById('chat-messages').setAttribute('aria-busy', String(sending));
}

function askExample(question) {
    if (!isLikelyApiKey(loadStoredApiKey())) {
        showKeyFeedback('error', 'Add your free API key above to ask questions.');
        document.getElementById('api-key-input').focus();
        return;
    }
    sendMessage(question);
}

function clearChat() {
    chatHistory = [];
    const messages = document.getElementById('chat-messages');
    const welcome = document.getElementById('welcome-message').cloneNode(true);
    messages.replaceChildren(welcome);
}

/** Add a chat bubble. Text is always escaped before any formatting is applied. */
function appendMessage(role, text, { formatted = false, isError = false, loading = false } = {}) {
    const messages = document.getElementById('chat-messages');
    const wrapper = document.createElement('div');
    wrapper.className = `message ${role}`;
    const content = document.createElement('div');
    content.className = 'message-content' + (isError ? ' error' : '') + (loading ? ' loading-dots' : '');
    if (formatted) content.innerHTML = formatResponse(text);
    else content.textContent = text;
    wrapper.appendChild(content);
    messages.appendChild(wrapper);
    messages.scrollTop = messages.scrollHeight;
    return wrapper;
}

function escapeHtml(text) {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/** Light Markdown (bold, italics, bullets, line breaks) applied to already-escaped text. */
function formatResponse(text) {
    return escapeHtml(text)
        .replace(/^\s*[-*]\s+/gm, '• ')
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
        .replace(/\n/g, '<br>');
}
