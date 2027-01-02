// Sambhota Tutor - the home page: choose a letter, watch it being written in 3D, and take it apart.

import { canDraw3d } from './stage.js';

const byId = id => document.getElementById(id);
const FIRST_LETTER = TIBETAN_ALPHABET[0];

/** The letters to choose from, as a row of buttons. */
function buildStrip(onChoose) {
    const buttons = TIBETAN_ALPHABET.map(item => {
        const button = document.createElement('button');
        button.type = 'button';
        button.lang = 'bo';
        button.textContent = item.letter;
        button.setAttribute('aria-label', `${item.letter}, ${item.wylie}`);
        button.addEventListener('click', () => onChoose(item));
        return button;
    });
    byId('letter-strip').append(...buttons);
    return buttons;
}

function describeLetter(item) {
    byId('letter-name').textContent = item.wylie;
    byId('letter-sound').textContent = item.sound;
    const practice = byId('hero-practice');
    practice.href = `practice.html?char=${encodeURIComponent(item.letter)}`;
    practice.querySelector('.tibetan-inline').textContent = item.letter;
    document.querySelector('#letter-stage .stage-fallback').textContent = item.letter;
}

/** The page already describes the first letter, so it is correct even if this is never called. */
function describeInside({ char, strokes, checkPoints, coverage }) {
    document.querySelectorAll('.inside-letter').forEach(node => { node.textContent = char; });
    byId('inside-strokes').textContent = strokes;
    byId('inside-points').textContent = checkPoints;
    byId('inside-coverage').textContent = Math.round(coverage * 100);
}

/** Show the step that is in the middle of the window. On small screens, below the letter. */
function followSteps(steps, onStep) {
    const isNarrow = window.matchMedia('(max-width: 820px)');
    const select = step => {
        steps.forEach(other => other.classList.toggle('is-current', other === step));
        onStep(step.dataset.view);
    };
    const watch = () => new IntersectionObserver(entries => {
        const entry = entries.find(({ isIntersecting }) => isIntersecting);
        if (entry) select(entry.target);
    }, { rootMargin: isNarrow.matches ? '-68% 0px -31% 0px' : '-50% 0px -49% 0px' });
    let observer = null;
    const restart = () => {
        observer?.disconnect();
        observer = watch();
        steps.forEach(step => observer.observe(step));
    };
    isNarrow.addEventListener('change', restart);
    restart();
    select(steps[0]);
}

/** Build the letter that is taken apart only once the reader comes close to it. */
function whenNear(section, { show, view }) {
    let waiting = null;
    let isNear = false;
    const showWaiting = () => {
        if (!isNear || !waiting) return;
        show(waiting);
        waiting = null;
    };
    new IntersectionObserver(([entry]) => {
        isNear = entry.isIntersecting;
        showWaiting();
    }, { rootMargin: '50% 0px' }).observe(section);
    return { view, show: char => { waiting = char; showWaiting(); } };
}

/** The days on which a letter comes back, placed to scale. */
function drawDays() {
    const days = [1, 3, 7, 16, 35];
    const last = days[days.length - 1];
    byId('days').append(...days.map(day => {
        const mark = document.createElement('span');
        mark.textContent = day;
        mark.style.setProperty('--at', `${3 + (Math.sqrt(day) / Math.sqrt(last)) * 92}%`);
        return mark;
    }));
}

async function start() {
    drawDays();
    let writer = null;
    let inside = null;
    const buttons = buildStrip(item => choose(item));
    const choose = item => {
        buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(TIBETAN_ALPHABET[i] === item)));
        describeLetter(item);
        if (!writer) return;
        const { hasOrder } = writer.show(item.letter);
        byId('stage-replay').hidden = !hasOrder;
        byId('inside').classList.toggle('is-plain', !hasOrder);
        inside.show(hasOrder ? item.letter : FIRST_LETTER.letter);
    };
    choose(FIRST_LETTER);
    if (!canDraw3d()) return;

    // The strokes were drawn for the web font, so wait for it. fonts.js never rejects.
    const [{ createWriter }, { createInside }] = await Promise.all([
        import('./writer.js'), import('./inside.js'), window.tibetanFontReady
    ]);
    const note = byId('stage-note');
    writer = createWriter(byId('letter-stage'), {
        onStroke: (stroke, count) => {
            const total = count ? `${count} strokes` : '';
            note.textContent = stroke ? `Stroke ${stroke} of ${count}` : total;
        }
    });
    inside = whenNear(byId('inside'), createInside(byId('inside-stage'), describeInside));
    byId('inside-hint').hidden = false;
    byId('stage-replay').addEventListener('click', writer.replay);
    const current = buttons.findIndex(button => button.getAttribute('aria-pressed') === 'true');
    choose(TIBETAN_ALPHABET[current]);
    followSteps([...byId('inside-steps').children], inside.view);
}

start();
