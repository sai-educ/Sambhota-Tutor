// Sambhota Tutor - the page of a letter: shows it in 3D in place of the printed letter.
// letter.js fills in the page and announces every letter with a "letterchange" event.

import { canDraw3d } from './stage.js';

const byId = id => document.getElementById(id);

async function start() {
    if (!canDraw3d()) return;
    const [{ createWriter }] = await Promise.all([import('./writer.js'), window.tibetanFontReady]);
    const note = byId('stage-note');
    const replay = byId('stage-replay');
    const writer = createWriter(byId('letter-stage'), {
        onStroke: (stroke, count) => {
            const total = count ? `${count} strokes. ` : '';
            note.textContent = stroke ? `Stroke ${stroke} of ${count}` : `${total}Drag to turn.`;
        }
    });
    const show = () => { replay.hidden = !writer.show(byId('main-letter').textContent).hasOrder; };
    replay.addEventListener('click', writer.replay);
    document.addEventListener('letterchange', show);
    show();
}

start();
