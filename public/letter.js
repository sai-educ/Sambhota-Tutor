// Sambhota Tutor - Letter detail page (alphabet.html?letter=N)

document.addEventListener('DOMContentLoaded', () => {
    showLetter(readLetterOrder());
    ['prev-letter', 'next-letter'].forEach(id => {
        document.getElementById(id).addEventListener('click', followLetterLink);
    });
    document.addEventListener('keydown', followArrowKey);
    window.addEventListener('popstate', () => showLetter(readLetterOrder()));
});

function showLetter(order) {
    const letter = getLetterByOrder(order);
    if (!letter) return;
    renderLetter(letter);
    renderVowelCombinations(letter);
    renderProgress(order);
    renderNavigation(order);
    document.dispatchEvent(new CustomEvent('letterchange'));
}

/** Go to another letter without reloading the page. The address and Back button still work. */
function openLetter(order) {
    if (!getLetterByOrder(order)) return;
    history.pushState(null, '', `alphabet.html?letter=${order}`);
    showLetter(order);
}

function followLetterLink(e) {
    // Leave "open in new tab" and similar to the browser.
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    const direction = e.currentTarget.id === 'next-letter' ? 1 : -1;
    openLetter(readLetterOrder() + direction);
}

function followArrowKey(e) {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    if (e.key === 'ArrowLeft') openLetter(readLetterOrder() - 1);
    else if (e.key === 'ArrowRight') openLetter(readLetterOrder() + 1);
}

/** Read ?letter=N and clamp it to a valid letter number (1-30). */
function readLetterOrder() {
    const raw = parseInt(new URLSearchParams(window.location.search).get('letter'), 10);
    if (Number.isNaN(raw)) return 1;
    return Math.min(Math.max(raw, 1), TIBETAN_ALPHABET.length);
}

function setText(id, text) {
    document.getElementById(id).textContent = text;
}

function renderLetter(letter) {
    const { example } = letter;
    setText('main-letter', letter.letter);
    setText('romanization', letter.wylie);
    setText('sound', capitalize(letter.sound));
    setText('example-tibetan', example.tibetan);
    setText('example-meta', `${example.wylie} · say "${example.phonetic}" · ${example.meaning}`);

    const tone = document.getElementById('tone');
    tone.textContent = `${letter.tone} tone`;
    tone.className = `tone-tag tone-${letter.tone}`;

    const note = document.getElementById('example-note');
    note.hidden = !example.note;
    note.textContent = example.note || '';

    const practiceLink = document.getElementById('practice-link');
    practiceLink.href = `practice.html?char=${encodeURIComponent(letter.letter)}`;
    practiceLink.textContent = `Practice writing ${letter.letter}`;

    document.title = `${letter.letter} (${letter.wylie}) - Sambhota Tutor`;
}

function renderVowelCombinations(letter) {
    const container = document.getElementById('vowel-combinations');
    const consonantSound = letter.wylie.replace(/a$/, '');

    container.replaceChildren(...TIBETAN_VOWELS.map(vowel => {
        const combo = document.createElement('div');
        combo.className = 'vowel-combo';

        const glyph = document.createElement('span');
        glyph.className = 'tibetan';
        glyph.lang = 'bo';
        glyph.textContent = letter.letter + vowel.sign;

        const wylie = document.createElement('div');
        wylie.className = 'wylie';
        wylie.textContent = consonantSound + vowel.wylie;

        combo.append(glyph, wylie);
        return combo;
    }));
}

function renderProgress(order) {
    const total = TIBETAN_ALPHABET.length;
    document.getElementById('progress-bar').style.width = `${(order / total) * 100}%`;
    setText('progress-text', `Letter ${order} of ${total}`);
}

function renderNavigation(order) {
    setNavLink('prev-letter', 'prev-letter-display', getLetterByOrder(order - 1));
    setNavLink('next-letter', 'next-letter-display', getLetterByOrder(order + 1));
}

function setNavLink(linkId, displayId, target) {
    const link = document.getElementById(linkId);
    link.classList.toggle('disabled', !target);
    link.setAttribute('aria-disabled', String(!target));
    link.href = target ? `alphabet.html?letter=${target.order}` : '#';
    setText(displayId, target ? target.letter : '');
}

function capitalize(text) {
    return text.charAt(0).toUpperCase() + text.slice(1);
}
