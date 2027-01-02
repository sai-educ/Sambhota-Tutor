// Sambhota Tutor - the characters on the practice page, and the panel for choosing one.
// Depends on data.js, review.js and tracing.js.

const CHARACTER_SETS = buildCharacterSets();
const NUMBERS_PER_ROW = 4;

function buildCharacterSets() {
    const consonants = TIBETAN_ALPHABET.map((l, i) => ({
        char: l.letter,
        label: l.wylie,
        info: `${l.wylie} · ${l.tone} tone · consonant ${i + 1} of ${TIBETAN_ALPHABET.length}`,
        prompt: `Write “${l.wylie}”`,
        sound: l.sound,
        word: l.example
    }));
    const vowels = TIBETAN_VOWELS.flatMap(v => [
        { char: v.withA, label: v.wylie, vowelPosition: v.position, prompt: `Write “${v.wylie}”`, sound: v.sound,
            info: `${v.wylie} · ${v.name} (vowel sign ${v.position} the letter)` },
        { char: `ཀ${v.sign}`, label: `k${v.wylie}`, vowelPosition: v.position, prompt: `Write “k${v.wylie}”`,
            sound: v.sound, info: `k${v.wylie} · ka with ${v.name}` }
    ]);
    const numbers = TIBETAN_NUMBERS.map(n => ({
        char: n.numeral,
        label: String(n.value),
        isNumber: true,
        info: `${n.value} · ${n.english}`,
        prompt: `Write the numeral ${n.value}`,
        sound: `said "${n.phonetic}"`,
        word: { tibetan: n.word, wylie: n.wylie, phonetic: n.phonetic, meaning: n.english }
    }));
    return { consonants, vowels, numbers };
}

/** The order in which practice introduces characters, in small rows. */
function teachingRows() {
    const numerals = TIBETAN_NUMBERS.map(n => n.numeral);
    return [
        ...getAlphabetRows().map(row => row.map(l => l.letter)),
        TIBETAN_VOWELS.map(v => v.withA),
        TIBETAN_VOWELS.map(v => `ཀ${v.sign}`),
        ...numerals.map((_, i) => i).filter(i => i % NUMBERS_PER_ROW === 0)
            .map(i => numerals.slice(i, i + NUMBERS_PER_ROW))
    ];
}

/** Where a character is in the sets, or null. */
function findCharacter(char) {
    for (const [setName, items] of Object.entries(CHARACTER_SETS)) {
        const index = items.findIndex(item => item.char === char);
        if (index !== -1) return { setName, index };
    }
    return null;
}

function buildPicker() {
    Object.entries(CHARACTER_SETS).forEach(([setName, items]) => {
        const buttons = items.map((item, index) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'char-btn';
            btn.textContent = item.char;
            btn.lang = 'bo';
            btn.addEventListener('click', () => chooseCharacter(setName, index));
            return btn;
        });
        document.getElementById(`${setName}-grid`).replaceChildren(...buttons);
        items.forEach(showStanding);
    });
    document.querySelectorAll('.selector-tab').forEach(tab => {
        tab.addEventListener('click', () => chooseCharacter(tab.dataset.type, 0));
    });
}

function characterButton(setName, index) {
    return document.getElementById(`${setName}-grid`).children[index];
}

/** Show on a character's button how well the learner knows it. */
function showStanding(item) {
    const { setName, index } = findCharacter(item.char);
    const btn = characterButton(setName, index);
    const stars = state.progress[item.char] || 0;
    const known = isKnown(state.schedule[item.char]);
    btn.dataset.stars = String(stars);
    btn.dataset.known = String(known);
    btn.setAttribute('aria-label', [
        `Practice ${item.label}`,
        ...(stars ? [`best ${stars} of 3 stars`] : []),
        ...(known ? ['written from memory'] : [])
    ].join(', '));
}

/** Mark the current character in the panel. */
function showSelection() {
    const selected = characterButton(state.setName, state.index);
    document.querySelectorAll('.char-btn').forEach(btn => {
        btn.classList.toggle('active', btn === selected);
        btn.setAttribute('aria-pressed', String(btn === selected));
    });
    document.querySelectorAll('.selector-tab').forEach(tab => {
        const isActive = tab.dataset.type === state.setName;
        tab.classList.toggle('active', isActive);
        tab.setAttribute('aria-selected', String(isActive));
    });
    Object.keys(CHARACTER_SETS).forEach(name => {
        document.getElementById(`${name}-grid`).hidden = name !== state.setName;
    });
    keepSelectionVisible();
}

/** Scroll the panel (not the page) so the selected character is visible. */
function keepSelectionVisible() {
    const box = ui.picker.getBoundingClientRect();
    const btn = characterButton(state.setName, state.index).getBoundingClientRect();
    const margin = 8;
    if (btn.top < box.top) ui.picker.scrollTop -= box.top - btn.top + margin;
    else if (btn.bottom > box.bottom) ui.picker.scrollTop += btn.bottom - box.bottom + margin;
}
