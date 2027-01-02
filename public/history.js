// Sambhota Tutor - the History page: shows it in English or in Tibetan. Depends on fonts.js.
//
// Both languages are in history.html, side by side: each data-in="en" part is followed by the same
// part with data-in="bo". The choice is kept in the address, so a link can open either language.

const PAGE_LANGUAGES = ['en', 'bo'];

/** The language an address asks for (history.html?lang=bo), or English. */
function languageFrom(search) {
    const wanted = new URLSearchParams(search).get('lang');
    return PAGE_LANGUAGES.includes(wanted) ? wanted : PAGE_LANGUAGES[0];
}

function showLanguage(language) {
    document.querySelectorAll('[data-in]').forEach(part => { part.hidden = part.dataset.in !== language; });
    document.querySelectorAll('[data-language]').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.language === language));
    });
    if (language === 'bo') loadAllTibetan();
}

let hasAllTibetan = false;

/** Other pages need a few dozen Tibetan characters; the Tibetan text needs the complete font. */
function loadAllTibetan() {
    if (hasAllTibetan) return;
    hasAllTibetan = true;
    loadFonts(true);
}

function chooseLanguage(language) {
    const address = new URL(window.location.href);
    if (language === PAGE_LANGUAGES[0]) address.searchParams.delete('lang');
    else address.searchParams.set('lang', language);
    window.history.replaceState(null, '', address);
    showLanguage(language);
}

if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', () => {
        document.querySelectorAll('[data-language]').forEach(button => {
            button.addEventListener('click', () => chooseLanguage(button.dataset.language));
        });
        showLanguage(languageFrom(window.location.search));
    });
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { languageFrom };
}
