// Sambhota Tutor - Gemini client.
// Runs in the learner's browser and talks to Google directly, so the API key never
// passes through the Sambhota Tutor server. The key is kept in this browser's localStorage.

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';
// "latest" alias that Google moves to each new Flash release. If it is ever unavailable,
// askGemini lists the models this key can use and falls back to the newest stable Flash model.
const DEFAULT_MODEL = 'gemini-flash-latest';
const API_KEY_STORAGE = 'gemini_api_key';
const MODEL_STORAGE = 'gemini_model';
const MAX_HISTORY_MESSAGES = 12;
/** Give up when nothing at all has arrived for this long. */
const IDLE_TIMEOUT_MS = 45000;
/** Includes the model's own "thinking", which can use most of a small limit and leave no answer. */
const MAX_OUTPUT_TOKENS = 8192;
/**
 * Google AI Studio keys. Since 28 May 2026 new keys are "auth keys" (they start with "AQ.");
 * older ones start with "AIza". Google may change the format again, so this only rules out
 * text that cannot be a key: too short, containing spaces, or an OpenAI-style "sk-" key.
 */
const API_KEY_PATTERN = /^(?!sk-)[0-9A-Za-z._-]{30,}$/;
const STABLE_FLASH_PATTERN = /^gemini-(\d+(?:\.\d+)?)-flash(-lite)?$/;

const SYSTEM_PROMPT = [
    'You are Sambhota Tutor, a friendly and patient tutor for people learning to read and write',
    'the Tibetan script (uchen, dbu can). Learners may be children or adults and are often beginners.',
    '- Keep answers short, clear and encouraging.',
    '- Whenever you write Tibetan, use correct Unicode Tibetan script and add the Wylie',
    '  transliteration and an approximate Central (Lhasa) Tibetan pronunciation in brackets.',
    '- You can explain the 30 consonants, the 4 vowel signs, numerals, tones, prefixes,',
    '  superscripts, subscripts, spelling, simple vocabulary and the history of the script.',
    '- If you are not sure about a spelling, meaning or pronunciation, say so instead of guessing,',
    '  and suggest checking with a teacher or native speaker.',
    '- Be respectful of Tibetan culture and heritage. Stay on the topic of the Tibetan language,',
    '  script and culture.'
].join('\n');

/** True when the text could be a Google API key. Google has the final say when it is used. */
function isLikelyApiKey(key) {
    return typeof key === 'string' && API_KEY_PATTERN.test(key.trim());
}

/**
 * Build a generateContent request body from the chat history.
 * @param {ReadonlyArray<{role:'user'|'model', text:string}>} history oldest first
 */
function buildRequestBody(history) {
    let recent = history.slice(-MAX_HISTORY_MESSAGES);
    const firstUser = recent.findIndex(m => m.role === 'user');
    recent = firstUser === -1 ? [] : recent.slice(firstUser);

    return {
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: recent.map(m => ({ role: m.role, parts: [{ text: m.text }] })),
        generationConfig: { temperature: 0.4, maxOutputTokens: MAX_OUTPUT_TOKENS }
    };
}

/** Read one piece of a streamed answer. The model's private "thought" parts are left out. */
function readChunk(json) {
    const candidate = json?.candidates?.[0];
    return {
        text: (candidate?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join(''),
        blockReason: json?.promptFeedback?.blockReason || null,
        finishReason: candidate?.finishReason || null,
        error: json?.error || null
    };
}

/**
 * Split server-sent events into JSON payloads. A network packet can end in the middle of a line,
 * so the unfinished `rest` is returned to be put in front of the next packet.
 */
function readEvents(buffer) {
    const lines = buffer.split(/\r?\n/);
    const rest = lines.pop();
    const payloads = lines
        .filter(line => line.startsWith('data:'))
        .map(line => line.slice('data:'.length).trim())
        .filter(Boolean)
        .map(parsePayload);
    return { payloads, rest };
}

function parsePayload(text) {
    try {
        return JSON.parse(text);
    } catch (error) {
        throw new Error('Part of the answer arrived damaged. Please try again.');
    }
}

/** Check a finished answer: return its text, or throw an error a learner can understand. */
function finishReply({ text, blockReason, finishReason }) {
    if (blockReason) {
        throw new Error(`Gemini declined to answer this question (${blockReason}). Try asking it another way.`);
    }
    const reply = text.trim();
    if (!reply) throw new Error('Gemini returned no answer. Please try asking again.');
    // Anything but STOP, even no reason at all, means the answer ended before Gemini was done.
    return finishReason === 'STOP'
        ? reply
        : `${reply}\n\n(This answer was cut short. Ask me to continue.)`;
}

/** Turn an HTTP error from the Gemini API into a message a learner can act on. */
function describeApiError(status, json) {
    const error = (json && json.error) || {};
    const reasons = (error.details || []).map(d => d.reason);
    if (reasons.includes('API_KEY_INVALID')) {
        return 'Your API key was not accepted. Check that you copied the whole key, or create a new one in Google AI Studio.';
    }
    if (status === 401) {
        return 'Google did not accept this API key. A new key can take a minute to start working, so wait a moment and try again. If it still fails, create a new key in Google AI Studio.';
    }
    if (status === 403) {
        return 'This API key is not allowed to use the Gemini API. Create a key in Google AI Studio and try again.';
    }
    if (status === 429) {
        return 'You have reached the free usage limit for now. Wait a minute and try again.';
    }
    if (status >= 500) {
        return 'Gemini is having trouble right now. Please try again in a moment.';
    }
    return error.message ? `Gemini error: ${error.message}` : `Gemini error (HTTP ${status}).`;
}

/** From a models.list response, pick the newest stable Flash model (full models before lite). */
function pickFallbackModel(models) {
    const candidates = (models || [])
        .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map(m => String(m.name || '').replace(/^models\//, ''))
        .map(id => ({ id, match: id.match(STABLE_FLASH_PATTERN) }))
        .filter(c => c.match)
        .map(c => ({ id: c.id, version: parseFloat(c.match[1]), isLite: Boolean(c.match[2]) }))
        .sort((a, b) => (b.version - a.version) || (Number(a.isLite) - Number(b.isLite)));
    return candidates.length ? candidates[0].id : null;
}

// ---------------------------------------------------------------------------
// Browser-only: key storage and network calls
// ---------------------------------------------------------------------------

function readStorage(name) {
    try {
        return window.localStorage.getItem(name);
    } catch (error) {
        return null;   // storage blocked (e.g. private mode); the tutor will ask for a key again
    }
}

function writeStorage(name, value) {
    try {
        if (value === null) window.localStorage.removeItem(name);
        else window.localStorage.setItem(name, value);
        return true;
    } catch (error) {
        return false;
    }
}

function loadStoredApiKey() {
    return readStorage(API_KEY_STORAGE) || '';
}

/** Save a key after trimming it. Returns false if the browser refused to store it. */
function storeApiKey(key) {
    writeStorage(MODEL_STORAGE, null);
    return writeStorage(API_KEY_STORAGE, key.trim());
}

function forgetApiKey() {
    writeStorage(MODEL_STORAGE, null);
    writeStorage(API_KEY_STORAGE, null);
}

/** Cancels a request once nothing has happened for IDLE_TIMEOUT_MS. */
function createIdleTimer() {
    const controller = new AbortController();
    let timer = null;
    const stop = () => clearTimeout(timer);
    const restart = () => {
        stop();
        timer = setTimeout(() => controller.abort(), IDLE_TIMEOUT_MS);
    };
    restart();
    return { signal: controller.signal, restart, stop };
}

function describeNetworkError(error) {
    return error.name === 'AbortError'
        ? new Error('Gemini took too long to answer. Please try again.')
        : new Error('Could not reach Gemini. Check your internet connection and try again.');
}

async function geminiFetch(path, apiKey, idleTimer, options = {}) {
    try {
        return await fetch(`${GEMINI_API_BASE}/${path}`, {
            ...options,
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
            signal: idleTimer.signal
        });
    } catch (error) {
        throw describeNetworkError(error);
    }
}

async function readJson(response) {
    try {
        return await response.json();
    } catch (error) {
        return {};
    }
}

async function findWorkingModel(apiKey, idleTimer) {
    const response = await geminiFetch('models?pageSize=1000', apiKey, idleTimer, { method: 'GET' });
    if (!response.ok) throw new Error(describeApiError(response.status, await readJson(response)));
    const { models } = await readJson(response);
    return pickFallbackModel(models);
}

/** The answer's JSON pieces, one by one as they arrive. */
async function* streamPayloads(response, idleTimer) {
    const isEventStream = (response.headers.get('content-type') || '').includes('text/event-stream');
    if (!isEventStream || !response.body) {
        yield* [await readJson(response)].flat();   // the whole answer at once
        return;
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
        let packet;
        try {
            packet = await reader.read();
        } catch (error) {
            throw describeNetworkError(error);
        }
        idleTimer.restart();
        // A final newline makes sure the last line counts as finished.
        buffer += packet.done ? `${decoder.decode()}\n` : decoder.decode(packet.value, { stream: true });
        const { payloads, rest } = readEvents(buffer);
        buffer = rest;
        yield* payloads;
        if (packet.done) return;
    }
}

async function requestReply(apiKey, body, idleTimer) {
    const generate = (model) => geminiFetch(
        `models/${model}:streamGenerateContent?alt=sse`, apiKey, idleTimer, { method: 'POST', body });

    const response = await generate(readStorage(MODEL_STORAGE) || DEFAULT_MODEL);
    if (response.status !== 404) return response;

    const fallback = await findWorkingModel(apiKey, idleTimer);
    if (!fallback) throw new Error('No Gemini model is available for this API key.');
    writeStorage(MODEL_STORAGE, fallback);
    return generate(fallback);
}

/**
 * Ask Gemini for the next tutor reply.
 * @param {string} apiKey
 * @param {ReadonlyArray<{role:'user'|'model', text:string}>} history ending with the learner's question
 * @param {(textSoFar:string) => void} [onProgress] called as the answer arrives
 * @returns {Promise<string>} the complete reply text
 */
async function askGemini(apiKey, history, onProgress = () => {}) {
    const idleTimer = createIdleTimer();
    try {
        const response = await requestReply(apiKey, JSON.stringify(buildRequestBody(history)), idleTimer);
        if (!response.ok) throw new Error(describeApiError(response.status, await readJson(response)));

        let reply = { text: '', blockReason: null, finishReason: null };
        for await (const payload of streamPayloads(response, idleTimer)) {
            const chunk = readChunk(payload);
            if (chunk.error) throw new Error(describeApiError(chunk.error.code, payload));
            reply = {
                text: reply.text + chunk.text,
                blockReason: chunk.blockReason || reply.blockReason,
                finishReason: chunk.finishReason || reply.finishReason
            };
            if (chunk.text) onProgress(reply.text);
        }
        return finishReply(reply);
    } finally {
        idleTimer.stop();
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        MAX_HISTORY_MESSAGES,
        isLikelyApiKey,
        buildRequestBody,
        readChunk,
        readEvents,
        finishReply,
        askGemini,
        describeApiError,
        pickFallbackModel
    };
}
