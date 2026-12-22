const test = require('node:test');
const assert = require('node:assert/strict');
const {
    isLikelyApiKey,
    buildRequestBody,
    readChunk,
    readEvents,
    finishReply,
    askGemini,
    describeApiError,
    pickFallbackModel,
    MAX_HISTORY_MESSAGES
} = require('../public/gemini.js');

test('isLikelyApiKey accepts Google API keys and rejects other text', () => {
    assert.equal(isLikelyApiKey('AIzaSyB-abcdefghijklmnopqrstuvwxyz012345'), true);
    assert.equal(isLikelyApiKey('  AIzaSyB-abcdefghijklmnopqrstuvwxyz012345  '), true);
    assert.equal(isLikelyApiKey('AQ.Ab8RN6-abcdefghijklmnopqrstuvwxyz_0123456789'), true, 'keys made since May 2026');
    assert.equal(isLikelyApiKey('sk-proj-abcdefghijklmnopqrstuvwxyz0123456789'), false, 'an OpenAI key');
    assert.equal(isLikelyApiKey('please paste your own api key in here'), false);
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

test('buildRequestBody leaves room for the model to think and still answer', () => {
    const body = buildRequestBody([{ role: 'user', text: 'hi' }]);
    assert.ok(body.generationConfig.maxOutputTokens >= 4096);
});

test('readChunk joins the text parts and leaves out the model\'s thoughts', () => {
    const parts = [{ text: 'Let me think', thought: true }, { text: 'ཀ is ' }, { text: 'ka.' }];
    assert.equal(readChunk({ candidates: [{ content: { parts } }] }).text, 'ཀ is ka.');
    assert.deepEqual(readChunk({}), { text: '', blockReason: null, finishReason: null, error: null });
});

test('readEvents keeps an unfinished line for the next packet', () => {
    const first = readEvents('data: {"a":1}\r\n\r\ndata: {"a"');
    assert.deepEqual(first.payloads, [{ a: 1 }]);
    const second = readEvents(`${first.rest}:2}\n\n`);
    assert.deepEqual(second.payloads, [{ a: 2 }]);
    assert.equal(second.rest, '');
});

test('finishReply explains blocked, empty and cut-off answers', () => {
    assert.throws(() => finishReply({ text: '', blockReason: 'SAFETY' }), /declined/i);
    assert.throws(() => finishReply({ text: ' ', finishReason: 'MAX_TOKENS' }), /no answer/i);
    assert.match(finishReply({ text: 'ཀ is', finishReason: 'MAX_TOKENS' }), /^ཀ is\n\n.*cut short/);
    assert.match(finishReply({ text: 'ཀ is', finishReason: 'SAFETY' }), /cut short/);
    assert.match(finishReply({ text: 'ཀ is', finishReason: null }), /cut short/, 'the connection closed early');
    assert.equal(finishReply({ text: ' ཀ is ka. ', finishReason: 'STOP' }), 'ཀ is ka.');
});

test('readEvents explains damaged data in plain language', () => {
    assert.throws(() => readEvents('data: {"a":\n'), /damaged.*try again/i);
});

// --- Talking to Gemini (with a stand-in for the network) -----------------------

const HISTORY = [{ role: 'user', text: 'What is ཀ?' }];
const chunkOf = (text, finishReason) => ({ candidates: [{ content: { parts: [{ text }] }, finishReason }] });

/** A streamed response cut into small packets, so Tibetan letters and lines are split mid-way. */
function streamOf(chunks, packetSize = 7) {
    const bytes = new TextEncoder().encode(chunks.map(c => `data: ${JSON.stringify(c)}\r\n\r\n`).join(''));
    const body = new ReadableStream({
        start(controller) {
            for (let i = 0; i < bytes.length; i += packetSize) controller.enqueue(bytes.slice(i, i + packetSize));
            controller.close();
        }
    });
    return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
}

/** Answer each fetch with the next reply and record what was asked. */
function fakeNetwork(t, replies) {
    const requests = [];
    t.mock.method(globalThis, 'fetch', async (url, options) => {
        requests.push({ url, options });
        return replies[requests.length - 1]();
    });
    return requests;
}

test('askGemini shows the answer as it arrives and returns the whole text', async (t) => {
    const requests = fakeNetwork(t, [() => streamOf([chunkOf('ཀ is '), chunkOf('ka (ཀ་བ).', 'STOP')])]);
    const progress = [];
    const reply = await askGemini('key', HISTORY, text => progress.push(text));
    assert.equal(reply, 'ཀ is ka (ཀ་བ).');
    assert.deepEqual(progress, ['ཀ is ', 'ཀ is ka (ཀ་བ).']);
    assert.match(requests[0].url, /:streamGenerateContent\?alt=sse$/);
    assert.equal(requests[0].options.headers['x-goog-api-key'], 'key');
    assert.doesNotMatch(requests[0].url, /key=/, 'the key must not be in the address');
});

test('askGemini also understands an answer that is not streamed', async (t) => {
    fakeNetwork(t, [() => Response.json([chunkOf('ཀ is '), chunkOf('ka.', 'STOP')])]);
    assert.equal(await askGemini('key', HISTORY), 'ཀ is ka.');
});

test('askGemini switches to another model when the usual one is gone', async (t) => {
    const models = [{ name: 'models/gemini-9.1-flash', supportedGenerationMethods: ['generateContent'] }];
    const requests = fakeNetwork(t, [
        () => Response.json({}, { status: 404 }),
        () => Response.json({ models }),
        () => streamOf([chunkOf('Hello', 'STOP')])
    ]);
    assert.equal(await askGemini('key', HISTORY), 'Hello');
    assert.match(requests[2].url, /models\/gemini-9\.1-flash:/);
});

test('askGemini reports API and network problems in plain language', async (t) => {
    fakeNetwork(t, [
        () => Response.json({ error: { code: 429 } }, { status: 429 }),
        () => { throw new TypeError('fetch failed'); },
        () => streamOf([chunkOf('ཀ'), { error: { code: 503 } }])
    ]);
    await assert.rejects(askGemini('key', HISTORY), /usage limit/);
    await assert.rejects(askGemini('key', HISTORY), /internet connection/);
    await assert.rejects(askGemini('key', HISTORY), /having trouble/);
});

test('describeApiError turns API errors into learner-friendly messages', () => {
    const invalidKey = { error: { status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } };
    assert.match(describeApiError(400, invalidKey), /key/i);
    assert.match(describeApiError(401, {}), /minute/i);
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
