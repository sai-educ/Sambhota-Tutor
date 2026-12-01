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
const REQUEST_TIMEOUT_MS = 30000;
const API_KEY_PATTERN = /^AIza[0-9A-Za-z_-]{20,}$/;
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

/** True when the text looks like a Google API key (they start with "AIza"). */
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
        generationConfig: { temperature: 0.4, maxOutputTokens: 1024 }
    };
}

/** Pull the answer text out of a generateContent response, or throw a readable error. */
function extractReplyText(json) {
    const blockReason = json && json.promptFeedback && json.promptFeedback.blockReason;
    if (blockReason) {
        throw new Error(`Gemini declined to answer this question (${blockReason}). Try asking it another way.`);
    }
    const parts = (json && json.candidates && json.candidates[0] && json.candidates[0].content &&
        json.candidates[0].content.parts) || [];
    const text = parts.map(p => p.text || '').join('').trim();
    if (!text) throw new Error('Gemini returned no answer. Please try asking again.');
    return text;
}

/** Turn an HTTP error from the Gemini API into a message a learner can act on. */
function describeApiError(status, json) {
    const error = (json && json.error) || {};
    const reasons = (error.details || []).map(d => d.reason);
    if (reasons.includes('API_KEY_INVALID')) {
        return 'Your API key was not accepted. Check that you copied the whole key, or create a new one in Google AI Studio.';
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

async function geminiFetch(path, apiKey, options = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
        return await fetch(`${GEMINI_API_BASE}/${path}`, {
            ...options,
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
            signal: controller.signal
        });
    } catch (error) {
        if (error.name === 'AbortError') throw new Error('Gemini took too long to answer. Please try again.');
        throw new Error('Could not reach Gemini. Check your internet connection and try again.');
    } finally {
        clearTimeout(timer);
    }
}

async function readJson(response) {
    try {
        return await response.json();
    } catch (error) {
        return {};
    }
}

async function findWorkingModel(apiKey) {
    const response = await geminiFetch('models?pageSize=1000', apiKey, { method: 'GET' });
    if (!response.ok) throw new Error(describeApiError(response.status, await readJson(response)));
    const { models } = await readJson(response);
    return pickFallbackModel(models);
}

/**
 * Ask Gemini for the next tutor reply.
 * @param {string} apiKey
 * @param {ReadonlyArray<{role:'user'|'model', text:string}>} history ending with the learner's question
 * @returns {Promise<string>} the reply text
 */
async function askGemini(apiKey, history) {
    const body = JSON.stringify(buildRequestBody(history));
    const generate = (model) => geminiFetch(`models/${model}:generateContent`, apiKey, { method: 'POST', body });

    const model = readStorage(MODEL_STORAGE) || DEFAULT_MODEL;
    let response = await generate(model);

    if (response.status === 404) {
        const fallback = await findWorkingModel(apiKey);
        if (!fallback) throw new Error('No Gemini model is available for this API key.');
        writeStorage(MODEL_STORAGE, fallback);
        response = await generate(fallback);
    }

    const json = await readJson(response);
    if (!response.ok) throw new Error(describeApiError(response.status, json));
    return extractReplyText(json);
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        MAX_HISTORY_MESSAGES,
        isLikelyApiKey,
        buildRequestBody,
        extractReplyText,
        describeApiError,
        pickFallbackModel
    };
}
