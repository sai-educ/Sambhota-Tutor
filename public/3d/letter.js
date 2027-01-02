// Sambhota Tutor - a letter as a solid object, built from the shape in the font and the stroke
// paths used on the practice page. Every stroke is a piece of its own and can be written,
// pulled apart from the others, or made see-through.
//
// Uses the app's shared scripts: glyph-outline.js, letter-shapes.js and stroke-guide.js.

import {
    CanvasTexture, CatmullRomCurve3, Color, DataTexture, DoubleSide, ExtrudeGeometry, Group, LinearFilter, Mesh,
    MeshPhysicalMaterial, MeshStandardMaterial, Path, RedFormat, Shape, ShapeUtils, SphereGeometry, Sprite, SpriteMaterial,
    SRGBColorSpace, toCreasedNormals, TubeGeometry, Vector2, Vector3
} from '../vendor/three.min.js';

export const COLORS = { ink: '#1d1d1f', guide: '#0071e3', good: '#34c759', missed: '#ff9f0a', waiting: '#b8b8bf' };

const POLISHED_INK = { color: '#0c0c0e', roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.12 };
const PICTURE_SIZE = 384;
const OUTLINE_TOLERANCES = [0.0006, 0.0011, 0.002, 0.0035];
const MAX_FACE_ERROR = 0.03;
const ALONG_GRID = 96;
const THICKNESS = 0.07;
const BEVEL = 0.008;
const SMOOTH_ANGLE = 0.7;           // edges sharper than this stay sharp
const SPREAD = { gap: 0.2, all: 0.66 };   // how far strokes are pulled apart: each, and at most in all
const GLASS_OPACITY = 0.3;
const LINE_RADIUS = 0.0075;
const LINE_STEPS = 90;
const LINE_SIDES = 10;
const TIP_RADIUS = 0.02;
const NUMBER_SIZE = 0.085;

/** From the letter's canvas (0..1, y down) to the scene (middle at 0, y up). */
export const toScene = ({ x, y }, z = 0) => new Vector3(x - 0.5, 0.5 - y, z);

/** How much ink the font puts in every pixel. */
function pictureOf(char, layout) {
    const canvas = document.createElement('canvas');
    canvas.width = PICTURE_SIZE;
    canvas.height = PICTURE_SIZE;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.font = fontAt(layout.fontPx * PICTURE_SIZE);
    ctx.fillText(char, layout.x * PICTURE_SIZE, layout.y * PICTURE_SIZE);
    const { data } = ctx.getImageData(0, 0, PICTURE_SIZE, PICTURE_SIZE);
    return Float32Array.from({ length: PICTURE_SIZE ** 2 }, (_, i) => data[i * 4 + 3] / 255);
}

/** The pictures of the separate strokes, or of the whole letter if its strokes are not known. */
function strokePictures(picture, glyph) {
    if (!glyph.paths) return [picture];
    // The practice page writes with a pen a little wider than the stroke; here it is exact.
    const widths = glyph.penWidths.map(stroke => stroke.map(width => width / PEN_TO_STROKE_RATIO));
    return strokeMasks(picture, PICTURE_SIZE, glyph.paths, widths);
}

/**
 * The solid for a picture. Rounding the edges of a very detailed outline can make it cross itself
 * and leave a hole in the face, so the result is measured, and simpler outlines are tried if needed.
 */
function solidFrom(picture) {
    const pieces = nestLoops(traceOutlines(picture, PICTURE_SIZE));
    for (const tolerance of OUTLINE_TOLERANCES) {
        const shapes = pieces.map(piece => shapeOf(piece, tolerance));
        const solid = new ExtrudeGeometry(shapes, {
            depth: THICKNESS - BEVEL * 2, bevelThickness: BEVEL, bevelSize: BEVEL, bevelOffset: -BEVEL, bevelSegments: 3
        });
        solid.translate(0, 0, -THICKNESS / 2 + BEVEL);
        const isLastTry = tolerance === OUTLINE_TOLERANCES[OUTLINE_TOLERANCES.length - 1];
        if (isLastTry || hasWholeFace(solid, shapes)) return withFlatFaces(toCreasedNormals(solid, SMOOTH_ANGLE));
        solid.dispose();
    }
    return null;
}

function shapeOf({ outline, holes }, tolerance) {
    const points = loop => simplifyLoop(loop, tolerance).map(p => new Vector2(p.x - 0.5, 0.5 - p.y));
    const shape = new Shape(points(outline));
    shape.holes = holes.map(hole => new Path(points(hole)));
    return shape;
}

/** Whether the front of a solid is as large as its outline, less the rounded edge, should make it. */
function hasWholeFace(solid, shapes) {
    const loops = shapes.flatMap(shape => [shape, ...shape.holes].map(loop => loop.getPoints()));
    const edge = loops.flatMap(loop => loop.map((p, i) => p.distanceTo(loop[(i + 1) % loop.length]))).reduce((a, b) => a + b, 0);
    const outline = shapes.reduce((sum, shape) => sum + Math.abs(ShapeUtils.area(shape.getPoints()))
        - shape.holes.reduce((holes, hole) => holes + Math.abs(ShapeUtils.area(hole.getPoints())), 0), 0);
    return Math.abs(faceArea(solid) - (outline - edge * BEVEL)) < outline * MAX_FACE_ERROR;
}

function faceArea(solid) {
    const { position } = solid.attributes;
    const index = solid.index ? i => solid.index.getX(i) : i => i;
    const count = solid.index ? solid.index.count : position.count;
    const front = THICKNESS / 2 - BEVEL / 10;
    let area = 0;
    for (let i = 0; i < count; i += 3) {
        const [a, b, c] = [0, 1, 2].map(corner => index(i + corner));
        if ([a, b, c].some(vertex => position.getZ(vertex) < front)) continue;
        area += Math.abs((position.getX(b) - position.getX(a)) * (position.getY(c) - position.getY(a))
            - (position.getX(c) - position.getX(a)) * (position.getY(b) - position.getY(a))) / 2;
    }
    return area;
}

/** The front and back are perfectly flat; only the rounded edges between them are smoothed. */
function withFlatFaces(solid) {
    const { position, normal } = solid.attributes;
    const FLAT = 1e-5;
    for (let i = 0; i < position.count; i += 3) {
        const [a, b, c] = [0, 1, 2].map(corner => position.getZ(i + corner));
        if (Math.abs(a - b) > FLAT || Math.abs(a - c) > FLAT) continue;
        [0, 1, 2].forEach(corner => normal.setXYZ(i + corner, 0, 0, Math.sign(a)));
    }
    return solid;
}

/**
 * Polished ink. It is drawn only up to where the pen has been, and is still wet, in the colour
 * of the pen, just behind it. Where strokes overlap, the later one (`order`) covers the earlier.
 */
function inkMaterial(path, order) {
    const along = path
        ? alongStroke(path, ALONG_GRID).map(share => Math.round(share * 255))
        : new Float32Array(ALONG_GRID ** 2);
    const map = new DataTexture(Uint8Array.from(along), ALONG_GRID, ALONG_GRID, RedFormat);
    map.minFilter = LinearFilter;
    map.magFilter = LinearFilter;
    map.needsUpdate = true;
    const uniforms = {
        uAlong: { value: map }, uWritten: { value: 1 }, uWet: { value: 0 }, uWetColor: { value: new Color(COLORS.guide) }
    };
    const material = new MeshPhysicalMaterial({
        ...POLISHED_INK, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -order * 2
    });
    material.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', '#include <common>\nvarying vec2 vPlace;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = vec2(position.x + 0.5, 0.5 - position.y);');
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', `#include <common>
                varying vec2 vPlace;
                uniform sampler2D uAlong;
                uniform float uWritten;
                uniform float uWet;
                uniform vec3 uWetColor;`)
            .replace('#include <color_fragment>', `#include <color_fragment>
                float along = texture2D(uAlong, vPlace).r;
                if (along > uWritten) discard;
                diffuseColor.rgb = mix(diffuseColor.rgb, uWetColor, uWet * smoothstep(uWritten - 0.4, uWritten, along));`);
    };
    return { material, uniforms, map };
}

/** The whole letter without any seams: in ink once it is written, and in clear glass. */
function createWhole(picture) {
    const solid = solidFrom(picture);
    const ink = new Mesh(solid, new MeshPhysicalMaterial(POLISHED_INK));
    const glass = new Mesh(solid, new MeshPhysicalMaterial({
        color: '#8e9bb0', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, depthWrite: false
    }));
    glass.visible = false;
    return { ink, glass };
}

/** A line through points of the letter's canvas, drawn up to any share of its length. */
export function createLine(path, { color, radius = LINE_RADIUS, z = 0 }) {
    const curve = new CatmullRomCurve3(path.map(p => toScene(p, z)));
    const geometry = new TubeGeometry(curve, LINE_STEPS, radius, LINE_SIDES);
    const line = new Mesh(geometry, new MeshStandardMaterial({ color, roughness: 0.4 }));
    return {
        line,
        curve,
        draw: share => geometry.setDrawRange(0, Math.round(LINE_STEPS * share) * LINE_SIDES * 6)
    };
}

/** A numbered dot that always faces the camera. */
function numberSprite(number) {
    const SIZE = 128;
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = COLORS.guide;
    ctx.beginPath();
    ctx.arc(SIZE / 2, SIZE / 2, SIZE / 2 - 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = `600 ${SIZE * 0.6}px -apple-system, Inter, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(number), SIZE / 2, SIZE * 0.53);
    const map = new CanvasTexture(canvas);
    map.colorSpace = SRGBColorSpace;
    const sprite = new Sprite(new SpriteMaterial({ map, transparent: true, depthTest: false, toneMapped: false }));
    sprite.renderOrder = 2;
    return sprite;
}

/** Free everything a group holds on the graphics card. */
export function disposeTree(group) {
    group.traverse(node => {
        node.geometry?.dispose();
        node.material?.map?.dispose();
        node.material?.dispose();
        if (node.isInstancedMesh) node.dispose();
    });
}

/** Where each stroke's number goes: at its start, or a little further if that place is taken. */
function numberSpots(paths) {
    return paths.reduce((spots, path) => {
        const isFree = p => spots.every(spot => Math.hypot(spot.x - p.x, spot.y - p.y) > NUMBER_SIZE * 1.1);
        return [...spots, path.slice(0, Math.ceil(path.length / 2)).find(isFree) || path[0]];
    }, []);
}

/** One stroke: the solid piece, the line the pen follows through it, and its number. */
function createStroke(picture, path, number, spot) {
    const { material, uniforms, map } = inkMaterial(path, number);
    const group = new Group();
    const piece = new Mesh(solidFrom(picture), material);
    group.add(piece);
    const line = path && createLine(path, { color: COLORS.guide });
    const badge = path && numberSprite(number);
    if (path) {
        line.line.visible = false;
        badge.position.copy(toScene(spot, THICKNESS));
        badge.visible = false;
        group.add(line.line, badge);
    }
    return { group, piece, material, uniforms, map, line, badge, path };
}

/**
 * Build a letter. `glyph` comes from glyphFor() in letter-shapes.js; `paths` in it is null when
 * the stroke order is unknown, and then the letter is a single piece.
 */
export function createLetter(char, glyph) {
    const group = new Group();
    const picture = pictureOf(char, glyph.layout);
    const spots = numberSpots(glyph.paths || []);
    const strokes = strokePictures(picture, glyph).map((ink, i) => createStroke(ink, glyph.paths?.[i], i + 1, spots[i]));
    const whole = createWhole(picture);
    const shown = { shares: strokes.map(() => 1), spread: 0, glass: 0 };
    const tip = new Mesh(new SphereGeometry(TIP_RADIUS, 24, 16), new MeshStandardMaterial({ color: COLORS.guide, roughness: 0.3 }));
    tip.visible = false;
    group.add(...strokes.map(stroke => stroke.group), whole.ink, whole.glass, tip);

    /** Use the seamless letter whenever all its strokes are there and in place. */
    const chooseSolid = () => {
        const isWhole = shown.spread === 0 && shown.shares.every(share => share === 1);
        whole.ink.visible = isWhole && shown.glass < 1;
        strokes.forEach(({ piece }, i) => { piece.visible = !isWhole && shown.glass < 1 && shown.shares[i] > 0; });
    };

    /** Show each stroke up to a share of its length (0..1), with the pen at the last one. */
    const write = shares => {
        shown.shares = shares;
        chooseSolid();
        strokes.forEach(({ uniforms, line }, i) => {
            uniforms.uWritten.value = shares[i];
            uniforms.uWet.value = shares[i] < 1 ? 1 : 0;
            line?.draw(shares[i]);
        });
        const active = shares.findIndex(share => share > 0 && share < 1);
        tip.visible = active !== -1 && Boolean(strokes[active].line);
        if (!tip.visible) return;
        strokes[active].line.curve.getPointAt(shares[active], tip.position);
        tip.position.z += strokes[active].group.position.z + THICKNESS / 2;
    };
    const gap = Math.min(SPREAD.gap, SPREAD.all / Math.max(strokes.length - 1, 1));
    const setSpread = spread => {
        shown.spread = spread;
        chooseSolid();
        strokes.forEach((stroke, i) => { stroke.group.position.z = (i - (strokes.length - 1) / 2) * gap * spread; });
    };
    /** 0 is solid ink, 1 is clear glass with the pen's line visible inside. */
    const setGlass = (glass, hasLines = true) => {
        shown.glass = glass;
        chooseSolid();
        whole.glass.visible = glass > 0;
        whole.glass.material.opacity = glass * GLASS_OPACITY;
        [whole.ink, ...strokes].forEach(({ material }) => {
            material.opacity = 1 - glass;
            if (material.transparent === glass > 0) return;
            material.transparent = glass > 0;
            material.needsUpdate = true;
        });
        strokes.forEach(({ line }) => { if (line) line.line.visible = glass > 0 && hasLines; });
    };
    const setNumbers = size => strokes.forEach(({ badge }) => {
        if (!badge) return;
        badge.visible = size > 0;
        badge.scale.setScalar(NUMBER_SIZE * Math.max(size, 0.001));
    });
    const dispose = () => {
        strokes.forEach(({ map }) => map.dispose());
        disposeTree(group);
    };

    return { group, count: strokes.length, hasOrder: Boolean(glyph.paths), write, setSpread, setGlass, setNumbers, dispose };
}
