const test = require('node:test');
const assert = require('node:assert/strict');
const {
    isLikelyApiKey,
    buildRequestBody,
    extractReplyText,
    describeApiError,
    pickFallbackModel,
    MAX_HISTORY_MESSAGES
} = require('../public/gemini.js');

test('isLikelyApiKey accepts Google API keys and rejects other text', () => {
    assert.equal(isLikelyApiKey('AIzaSyB-abcdefghijklmnopqrstuvwxyz012345'), true);
    assert.equal(isLikelyApiKey('  AIzaSyB-abcdefghijklmnopqrstuvwxyz012345  '), true);
    assert.equal(isLikelyApiKey('sk-proj-123'), false);
    assert.equal(isLikelyApiKey('AIza'), false);
    assert.equal(isLikelyApiKey(''), false);
    assert.equal(isLikelyApiKey(null), false);
});

test('buildRequestBody sends the system prompt and the conversation with Gemini roles', () => {
    const body = buildRequestBody([
        { role: 'user', text: 'What is ཀ?' },
        { role: 'model', text: 'It is ka.' },
        { role: 'user', text: 'And ཁ?' }
    ]);
    assert.match(body.systemInstruction.parts[0].text, /Tibetan/);
    assert.deepEqual(body.contents.map(c => c.role), ['user', 'model', 'user']);
    assert.equal(body.contents[2].parts[0].text, 'And ཁ?');
    assert.ok(body.generationConfig.maxOutputTokens > 0);
});

test('buildRequestBody keeps only recent history and always starts with the learner', () => {
    const history = [];
    for (let i = 0; i < MAX_HISTORY_MESSAGES + 5; i++) {
        history.push({ role: i % 2 === 0 ? 'user' : 'model', text: `m${i}` });
    }
    const body = buildRequestBody(history);
    assert.ok(body.contents.length <= MAX_HISTORY_MESSAGES);
    assert.equal(body.contents[0].role, 'user');
    assert.equal(body.contents.at(-1).parts[0].text, history.at(-1).text);
});

test('buildRequestBody does not change the history passed in', () => {
    const history = Object.freeze([Object.freeze({ role: 'user', text: 'hi' })]);
    assert.doesNotThrow(() => buildRequestBody(history));
});

test('extractReplyText joins the text parts of the first candidate', () => {
    const json = { candidates: [{ content: { parts: [{ text: 'ཀ is ' }, { text: 'ka.' }] } }] };
    assert.equal(extractReplyText(json), 'ཀ is ka.');
});

test('extractReplyText explains a blocked question and an empty answer', () => {
    assert.throws(() => extractReplyText({ promptFeedback: { blockReason: 'SAFETY' } }), /declined/i);
    assert.throws(() => extractReplyText({ candidates: [] }), /no answer/i);
});

test('describeApiError turns API errors into learner-friendly messages', () => {
    const invalidKey = { error: { status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } };
    assert.match(describeApiError(400, invalidKey), /key/i);
    assert.match(describeApiError(429, {}), /limit/i);
    assert.match(describeApiError(503, {}), /try again/i);
    assert.match(describeApiError(400, { error: { message: 'Something odd' } }), /Something odd/);
});

test('pickFallbackModel picks the newest stable Flash model that can generate content', () => {
    const models = [
        { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-3.6-flash', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-3.6-flash-lite', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-9-flash-preview', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-9.0-flash-tts', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] }
    ];
    assert.equal(pickFallbackModel(models), 'gemini-3.6-flash');
    assert.equal(pickFallbackModel([]), null);
    assert.equal(pickFallbackModel(undefined), null);
});
