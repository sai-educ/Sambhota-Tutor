// Sambhota Tutor - loads the web fonts without holding up the page.
//
// The complete Noto Serif Tibetan file is over 700 KB, but the app's own pages use only a few
// dozen Tibetan characters, so they ask Google Fonts for just those (about 130 KB). The AI tutor
// page can show any Tibetan text, so it loads complete fonts: <script data-tibetan="full">.
//
// Added a new Tibetan character to a page or to data.js? Add it to APP_TIBETAN as well.
// `npm test` fails if one is missing.

const FONT_API = 'https://fonts.googleapis.com/css2';
const APP_TIBETAN = '་།༠༡༢༣༤༥༦༧༨༩ཀཁགངཅཆཇཉཊཏཐདནཔཕབམཙཚཛཝཞཟའཡརལཤསཧཨིེོུྐྒྔྟྡྦྱྲླྷ';
/** Latin letters drawn in the Tibetan font: the "Sambhota" logo, "AI" and "API". */
const APP_LATIN = ' ·AIPSabhmot';
const TIBETAN_WEIGHTS = [400, 700];

/** How often, and how many times, to ask for a font that is not found yet. */
const FONT_RETRY_MS = 50;
const FONT_ATTEMPTS = 60;

/** Google Fonts stylesheets for a page. One weight per request keeps each font file small. */
function fontStylesheets(needsAnyTibetan) {
    const url = (family, text) => `${FONT_API}?family=${family}&display=swap${text ? `&text=${encodeURIComponent(text)}` : ''}`;
    const text = needsAnyTibetan ? '' : APP_LATIN + APP_TIBETAN;
    return [
        ...TIBETAN_WEIGHTS.map(weight => url(`Noto+Serif+Tibetan:wght@${weight}`, text)),
        url('Inter:wght@400..700'),
        ...(needsAnyTibetan ? [url('Jomolhari')] : [])
    ];
}

/** Add a stylesheet. Resolves to whether it arrived; the page works either way. */
function addStylesheet(href) {
    return new Promise(resolve => {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = href;
        link.onload = () => resolve(true);
        link.onerror = () => resolve(false);   // offline or blocked: the device's own Tibetan font is used
        document.head.appendChild(link);
    });
}

/** Ask for every stylesheet. Resolves to whether any Tibetan one, which come first, has arrived. */
function loadFonts(needsAnyTibetan) {
    const sheets = fontStylesheets(needsAnyTibetan).map(addStylesheet);
    return Promise.all(sheets.slice(0, TIBETAN_WEIGHTS.length)).then(arrived => arrived.some(Boolean));
}

/**
 * Load a font from a stylesheet that has just arrived. For a moment after that, Safari can still
 * answer that there is no such font, so ask again until it is found.
 * @param {() => Promise<FontFace[]>} load
 * @param {(ms:number) => Promise<void>} pause
 */
async function loadAnnouncedFont(load, pause = ms => new Promise(resolve => setTimeout(resolve, ms))) {
    for (let attempt = 0; attempt < FONT_ATTEMPTS; attempt++) {
        const faces = await load();
        if (faces.length > 0) return faces;
        await pause(FONT_RETRY_MS);
    }
    return [];
}

if (typeof document !== 'undefined') {
    const needsAnyTibetan = document.currentScript.dataset.tibetan === 'full';
    /** Resolves when the bold Tibetan font used for tracing is ready to draw (or unavailable). */
    window.tibetanFontReady = loadFonts(needsAnyTibetan)
        .then(hasArrived => (hasArrived
            ? loadAnnouncedFont(() => document.fonts.load('700 100px "Noto Serif Tibetan"', APP_TIBETAN))
            : []))
        .catch(() => []);
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { APP_TIBETAN, APP_LATIN, fontStylesheets, loadAnnouncedFont };
}
