// Sambhota Tutor - Learn page (alphabet chart, vowels, numbers)

document.addEventListener('DOMContentLoaded', () => {
    initTabs();
    renderAlphabet();
    renderVowels();
    renderNumbers();
});

/** Create an element with an optional class and text content. */
function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function toneTag(tone) {
    return el('span', `tone-tag tone-${tone}`, `${tone} tone`);
}

function initTabs() {
    const buttons = document.querySelectorAll('.tab-btn');
    const panels = document.querySelectorAll('.tab-content');

    const show = (tabId) => {
        buttons.forEach(btn => {
            const isActive = btn.dataset.tab === tabId;
            btn.classList.toggle('active', isActive);
            btn.setAttribute('aria-selected', String(isActive));
        });
        panels.forEach(panel => panel.classList.toggle('active', panel.id === tabId));
    };

    buttons.forEach(btn => btn.addEventListener('click', () => {
        show(btn.dataset.tab);
        history.replaceState(null, '', `#${btn.dataset.tab}`);
    }));

    const fromHash = window.location.hash.slice(1);
    if ([...buttons].some(btn => btn.dataset.tab === fromHash)) show(fromHash);
}

function renderAlphabet() {
    const grid = document.getElementById('alphabet-grid');
    if (!grid || typeof TIBETAN_ALPHABET === 'undefined') return;

    TIBETAN_ALPHABET.forEach(item => {
        const card = el('a', 'letter-card');
        card.href = `alphabet.html?letter=${item.order}`;
        card.setAttribute('aria-label', `${item.wylie}, ${item.tone} tone`);
        card.append(
            el('span', 'tibetan', item.letter),
            el('span', 'romanization', item.wylie),
            toneTag(item.tone)
        );
        grid.appendChild(card);
    });
}

function renderVowels() {
    const grid = document.getElementById('vowels-grid');
    if (!grid || typeof TIBETAN_VOWELS === 'undefined') return;

    TIBETAN_VOWELS.forEach(vowel => {
        const card = el('div', 'vowel-card');
        const name = el('div', 'vowel-name');
        name.append(el('span', 'tibetan-inline', vowel.nameTibetan), ` (${vowel.name})`);

        card.append(
            el('span', 'tibetan-vowel', `${vowel.withA} · ཀ${vowel.sign}`),
            el('div', 'romanization', `${vowel.wylie} · k${vowel.wylie}`),
            name,
            el('div', 'description', `Written ${vowel.position} the letter. Sounds like ${vowel.sound}.`)
        );
        grid.appendChild(card);
    });
}

function renderNumbers() {
    const grid = document.getElementById('numbers-grid');
    if (!grid || typeof TIBETAN_NUMBERS === 'undefined') return;

    TIBETAN_NUMBERS.forEach(num => {
        const card = el('div', 'number-card');
        card.append(
            el('span', 'tibetan-number', num.numeral),
            el('div', 'value', `${num.value} · ${num.english}`),
            el('div', 'tibetan-word', num.word),
            el('div', 'wylie', num.wylie),
            el('div', 'pronunciation', `say "${num.phonetic}"`)
        );
        grid.appendChild(card);
    });
}
