// Sambhota Tutor - the stage for a 3D letter: camera, studio light, and turning it by hand.
//
// It draws only when something changes and only while it is on screen, so a page with a letter
// on it costs nothing once the letter has come to rest.

import {
    BackSide, BoxGeometry, CanvasTexture, Color, DirectionalLight, Group, Mesh, MeshBasicMaterial,
    NeutralToneMapping, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, WebGLRenderer
} from '../vendor/three.min.js';

const FIELD_OF_VIEW = 26;
const MAX_PIXEL_RATIO = 2;
const CAMERA_HEIGHT = 0.16;
const TURN_PER_PIXEL = 0.009;
const TURN_PER_KEY = 0.18;
const MAX_TILT = 0.7;
const SWAY = { turn: 0.16, tilt: 0.08 };    // how far the letter leans towards the mouse
const FOLLOW_SPEED = 7;                     // higher settles sooner
const SETTLED = 0.0004;
const MAX_STEP_S = 0.05;
const FLOOR = -0.47;

/** Whether this browser can draw in 3D at all. */
export function canDraw3d() {
    try {
        return Boolean(document.createElement('canvas').getContext('webgl2'));
    } catch {
        return false;
    }
}

export const prefersStillness = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Move `value` towards `target`, smoothly and equally fast at every frame rate; or at once for
 * people who prefer no motion.
 */
export function glide(value, target, seconds, speed = FOLLOW_SPEED) {
    if (prefersStillness()) return target;
    const next = target + (value - target) * Math.exp(-speed * seconds);
    return Math.abs(next - target) < SETTLED ? target : next;
}

/**
 * @param {HTMLElement} host the element to fill. What it already holds stays visible until the
 *        first picture is ready, and comes back if 3D drawing fails.
 * @param {{view:{width:number, height:number}, home:{turn:number, tilt:number}}} options
 *        `view` is how much of the scene must fit: a letter's own canvas is 1 wide and 1 high
 * @returns the stage. Add things to `model`, call `invalidate` after changing them, and use
 *          `onTick` for movement: it gets the seconds since the last picture, and returns true
 *          while it wants another one
 */
export function createStage(host, { view, home }) {
    const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    renderer.toneMapping = NeutralToneMapping;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    const scene = new Scene();
    scene.environment = studioLight(renderer);
    const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 0.1, 20);
    const keyLight = new DirectionalLight(0xffffff, 1.6);
    keyLight.position.set(-1.5, 2.5, 3);
    const turntable = new Group();
    const model = new Group();
    turntable.add(model);
    scene.add(keyLight, turntable, floorShadow());

    const pose = { ...home };
    const target = { ...home };
    const sway = { turn: 0, tilt: 0 };
    const tickers = [];
    let isVisible = false;
    let request = 0;
    let lastTime = 0;

    const invalidate = () => {
        if (!request && isVisible) request = requestAnimationFrame(draw);
    };
    const settlePose = seconds => {
        const turn = target.turn + sway.turn;
        const tilt = target.tilt + sway.tilt;
        pose.turn = glide(pose.turn, turn, seconds);
        pose.tilt = glide(pose.tilt, tilt, seconds);
        turntable.rotation.y = pose.turn;
        model.rotation.x = pose.tilt;
        return pose.turn !== turn || pose.tilt !== tilt;
    };
    const draw = now => {
        const seconds = Math.min((now - lastTime) / 1000, MAX_STEP_S);
        lastTime = now;
        request = 0;
        if (renderer.getContext().isContextLost()) return;      // the printed letter is showing
        const isMoving = [settlePose, ...tickers].map(tick => tick(seconds)).some(Boolean);
        renderer.render(scene, camera);
        host.classList.add('is-ready');
        if (isMoving) invalidate();
    };
    const fit = () => {
        const { clientWidth, clientHeight } = host;
        if (!clientWidth || !clientHeight) return;
        renderer.setSize(clientWidth, clientHeight);
        camera.aspect = clientWidth / clientHeight;
        const height = Math.max(view.height, view.width / camera.aspect);
        const distance = height / (2 * Math.tan((FIELD_OF_VIEW * Math.PI) / 360));
        camera.position.set(0, CAMERA_HEIGHT * distance, distance);
        camera.lookAt(0, -0.02, 0);
        camera.updateProjectionMatrix();
        invalidate();
    };

    const canvas = renderer.domElement;
    canvas.addEventListener('webglcontextlost', () => host.classList.remove('is-ready'));
    canvas.addEventListener('webglcontextrestored', () => {
        scene.environment = studioLight(renderer);      // it was drawn on the graphics card, so it is gone
        invalidate();
    });
    host.append(canvas);
    bindTurning(canvas, { target, sway, home, invalidate });
    new ResizeObserver(fit).observe(host);
    new IntersectionObserver(([entry]) => {
        isVisible = entry.isIntersecting;
        invalidate();
    }).observe(host);

    return {
        canvas,
        model,
        invalidate,
        onTick: tick => tickers.push(tick),
        /** Turn to a pose; the letter glides there. */
        turnTo: ({ turn, tilt }) => {
            Object.assign(target, { turn, tilt });
            invalidate();
        }
    };
}

/** Drag, arrow keys, and a slight lean towards the mouse. A finger can still scroll the page. */
function bindTurning(canvas, { target, sway, home, invalidate }) {
    let drag = null;
    const limitTilt = tilt => Math.min(Math.max(tilt, -MAX_TILT), MAX_TILT);
    canvas.tabIndex = 0;
    canvas.addEventListener('pointerdown', e => {
        if (e.button !== 0) return;
        drag = { x: e.clientX, y: e.clientY, turn: target.turn, tilt: target.tilt };
        canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', e => {
        if (e.buttons === 0) drag = null;      // released where the page could not see it
        if (drag) {
            target.turn = drag.turn + (e.clientX - drag.x) * TURN_PER_PIXEL;
            target.tilt = limitTilt(drag.tilt + (e.clientY - drag.y) * TURN_PER_PIXEL);
        } else if (e.pointerType === 'mouse' && !prefersStillness()) {
            const box = canvas.getBoundingClientRect();
            sway.turn = ((e.clientX - box.left) / box.width - 0.5) * 2 * SWAY.turn;
            sway.tilt = ((e.clientY - box.top) / box.height - 0.5) * 2 * SWAY.tilt;
        }
        invalidate();
    });
    ['pointerup', 'pointercancel'].forEach(type => canvas.addEventListener(type, () => { drag = null; }));
    canvas.addEventListener('pointerleave', () => {
        Object.assign(sway, { turn: 0, tilt: 0 });
        invalidate();
    });
    canvas.addEventListener('keydown', e => {
        const moves = {
            ArrowLeft: () => { target.turn -= TURN_PER_KEY; },
            ArrowRight: () => { target.turn += TURN_PER_KEY; },
            ArrowUp: () => { target.tilt = limitTilt(target.tilt - TURN_PER_KEY); },
            ArrowDown: () => { target.tilt = limitTilt(target.tilt + TURN_PER_KEY); },
            Home: () => Object.assign(target, home)
        };
        if (!moves[e.key] || e.ctrlKey || e.metaKey || e.altKey) return;
        e.preventDefault();
        e.stopPropagation();          // the letter page moves between letters with the same keys
        moves[e.key]();
        invalidate();
    });
}

/** A white room with soft boxes: this is what the polished ink reflects. */
function studioLight(renderer) {
    const room = new Scene();
    const box = new BoxGeometry();
    const add = (brightness, [x, y, z], [width, height, depth], side) => {
        const material = new MeshBasicMaterial({ color: new Color().setScalar(brightness), ...(side && { side }) });
        const mesh = new Mesh(box, material);
        mesh.position.set(x, y, z);
        mesh.scale.set(width, height, depth);
        room.add(mesh);
    };
    add(0.55, [0, 0, 0], [12, 8, 12], BackSide);
    add(9, [0, 3.9, 0.5], [5, 0.1, 3]);
    add(6, [-5.8, 0.8, 1.5], [0.1, 4, 1.6]);
    add(4, [5.8, 0.4, 2.5], [0.1, 5, 1]);
    add(1.7, [-4.4, 1.6, 4.9], [1.7, 3.2, 0.1]);
    const generator = new PMREMGenerator(renderer);
    const light = generator.fromScene(room, 0.02).texture;
    generator.dispose();
    return light;
}

/** A soft shadow under the letter, so that it stands somewhere. */
function floorShadow() {
    const SIZE = 128;
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createRadialGradient(SIZE / 2, SIZE / 2, 0, SIZE / 2, SIZE / 2, SIZE / 2);
    gradient.addColorStop(0, 'rgba(29, 29, 31, 0.34)');
    gradient.addColorStop(0.45, 'rgba(29, 29, 31, 0.12)');
    gradient.addColorStop(1, 'rgba(29, 29, 31, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, SIZE, SIZE);
    const material = new MeshBasicMaterial({ map: new CanvasTexture(canvas), transparent: true, depthWrite: false, toneMapped: false });
    const shadow = new Mesh(new PlaneGeometry(1.05, 0.62), material);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = FLOOR;
    return shadow;
}
