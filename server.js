// Sambhota Tutor - static file server.
// The AI tutor calls Google's Gemini API straight from the learner's browser, so this server
// only serves the files in public/ and never sees API keys or questions.
require('dotenv').config();
const express = require('express');
const path = require('path');

const DEFAULT_PORT = 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

const CONTENT_SECURITY_POLICY = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    'font-src https://fonts.gstatic.com',
    "img-src 'self' data:",
    "connect-src 'self' https://generativelanguage.googleapis.com",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'"
].join('; ');

const SECURITY_HEADERS = {
    'Content-Security-Policy': CONTENT_SECURITY_POLICY,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
};

const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
    res.set(SECURITY_HEADERS);
    next();
});
app.use(express.static(PUBLIC_DIR, { extensions: ['html'] }));
app.use((req, res) => res.status(404).type('text').send('Page not found'));

if (require.main === module) {
    const port = Number(process.env.PORT) || DEFAULT_PORT;
    app.listen(port, () => {
        console.log(`Sambhota Tutor is running at http://localhost:${port}`);
    });
}

module.exports = app;
