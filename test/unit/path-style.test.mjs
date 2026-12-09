import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validatePathStyle,
  resolvePathStyle,
  isPathColor,
  pathMarkerId,
  DEFAULT_PATH_COLOR,
  DEFAULT_PATH_WIDTH,
} from '../../src/utils/pathStyle.js';
import { NetMap } from '../../src/core/NetMap.js';

const DATA = {
  devices: [
    { id: 'r1', name: 'R1', type: 'router', position: { x: 0, y: 0 } },
    { id: 'r2', name: 'R2', type: 'router', position: { x: 300, y: 0 } },
    { id: 'r3', name: 'R3', type: 'router', position: { x: 600, y: 0 } },
  ],
  links: [
    { id: 'l1', source: { device: 'r1', interface: 'e1' }, target: { device: 'r2', interface: 'e1' } },
    { id: 'l2', source: { device: 'r2', interface: 'e2' }, target: { device: 'r3', interface: 'e1' } },
  ],
  paths: [
    { id: 'p1', links: ['l1'], color: '#0a7' },
    { id: 'p2', links: ['l2'], width: 6, opacity: 0.5, arrow: false },
  ],
};

// NetMap without a view: a container stand-in (no DOM) and the model loaded directly.
function netmap() {
  const container = { classList: { add() {}, remove() {}, toggle() {} }, style: { setProperty() {} } };
  const m = new NetMap({ container });
  m.model.load(structuredClone(DATA));
  const events = [];
  m.on('data:update', (e) => events.push(e));
  return { m, events };
}

test('defaults: the default color, 3px, opaque, an arrow', () => {
  assert.equal(DEFAULT_PATH_WIDTH, 3);
  assert.deepEqual(resolvePathStyle({ id: 'p' }), { color: DEFAULT_PATH_COLOR, width: 3, opacity: 1, arrow: true });
  assert.deepEqual(resolvePathStyle(), { color: DEFAULT_PATH_COLOR, width: 3, opacity: 1, arrow: true });
  assert.deepEqual(resolvePathStyle({ width: null, opacity: null, arrow: null }),
    { color: DEFAULT_PATH_COLOR, width: 3, opacity: 1, arrow: true });
});

test('per-path width, opacity and arrow: false', () => {
  assert.deepEqual(resolvePathStyle({ color: '#123456', width: 1.5, opacity: 0.4, arrow: false }),
    { color: '#123456', width: 1.5, opacity: 0.4, arrow: false });
  assert.equal(resolvePathStyle({ opacity: 0 }).opacity, 0);
  assert.equal(resolvePathStyle({ arrow: true }).arrow, true);
});

test('validatePathStyle accepts valid and unset values', () => {
  assert.deepEqual(validatePathStyle({ width: 0.5, opacity: 0, arrow: false }), []);
  assert.deepEqual(validatePathStyle({ width: 10, opacity: 1, arrow: true }), []);
  assert.deepEqual(validatePathStyle({ width: undefined, opacity: null }), []);
  assert.deepEqual(validatePathStyle({}), []);
  assert.deepEqual(validatePathStyle(null), []);
});

test('validatePathStyle rejects bad values', () => {
  for (const width of [0, -1, NaN, Infinity, '3', '3px', true]) {
    assert.deepEqual(validatePathStyle({ width }, 'p'), ['p: width must be a positive number'], `width ${String(width)}`);
  }
  for (const opacity of [-0.1, 1.5, NaN, '0.5']) {
    assert.deepEqual(validatePathStyle({ opacity }, 'p'), ['p: opacity must be a number between 0 and 1'], `opacity ${String(opacity)}`);
  }
  for (const arrow of ['false', 0, 1]) {
    assert.deepEqual(validatePathStyle({ arrow }, 'p'), ['p: arrow must be a boolean'], `arrow ${String(arrow)}`);
  }
});

test('load rejects a path with a bad style', () => {
  const { m } = netmap();
  const bad = structuredClone(DATA);
  bad.paths[1].width = -2;
  assert.throws(() => m.model.load(bad), /paths\[1\]: width must be a positive number/);
});

test('load keeps the style fields of the paths', () => {
  const { m } = netmap();
  assert.deepEqual(resolvePathStyle(m.model.getPath('p2')), { color: DEFAULT_PATH_COLOR, width: 6, opacity: 0.5, arrow: false });
  assert.deepEqual(resolvePathStyle(m.model.getPath('p1')), { color: '#0a7', width: 3, opacity: 1, arrow: true });
});

test('updatePath sets the style and emits data:update', () => {
  const { m, events } = netmap();
  assert.equal(m.updatePath('p1', { width: 2, opacity: 0.6, arrow: false }), m);
  assert.deepEqual(resolvePathStyle(m.model.getPath('p1')), { color: '#0a7', width: 2, opacity: 0.6, arrow: false });
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'path');
  assert.equal(events[0].path.id, 'p1');
  assert.deepEqual(events[0].oldValues, { width: undefined, opacity: undefined, arrow: undefined });
  assert.deepEqual(events[0].newValues, { width: 2, opacity: 0.6, arrow: false });
});

test('updatePath back to the defaults with undefined or null', () => {
  const { m } = netmap();
  m.updatePath('p2', { width: undefined, opacity: null, arrow: true });
  assert.deepEqual(resolvePathStyle(m.model.getPath('p2')), { color: DEFAULT_PATH_COLOR, width: 3, opacity: 1, arrow: true });
});

test('updatePath with a bad value or an unknown path throws and changes nothing', () => {
  const { m, events } = netmap();
  assert.throws(() => m.updatePath('p1', { width: 4, opacity: 2 }), /opacity must be a number between 0 and 1/);
  assert.throws(() => m.updatePath('p1', { arrow: 'no' }), /arrow must be a boolean/);
  assert.throws(() => m.updatePath('nope', { width: 4 }), /Path not found: nope/);
  assert.equal(m.model.getPath('p1').width, undefined);
  assert.equal(events.length, 0);
});

test('updatePath also changes the links and the color', () => {
  const { m } = netmap();
  m.updatePath('p1', { links: ['l1', 'l2'], color: '#c00' });
  assert.deepEqual(m.model.getPath('p1').links, ['l1', 'l2']);
  assert.equal(resolvePathStyle(m.model.getPath('p1')).color, '#c00');
});

// --- Color (P8b) ---

test('validatePathStyle: color unset, or a non-empty string', () => {
  for (const color of [undefined, null, '#c00', 'rgb(1, 2, 3)', 'var(--x)', 'steelblue']) {
    assert.deepEqual(validatePathStyle({ color }, 'p'), [], `color ${String(color)}`);
  }
  for (const color of ['', '  ', 12, true, {}, ['#c00']]) {
    assert.deepEqual(validatePathStyle({ color }, 'p'), ['p: color must be a CSS color string'], `color ${JSON.stringify(color)}`);
  }
});

test('isPathColor: CSS.supports decides where the CSS API is there', () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'CSS');
  const asked = [];
  globalThis.CSS = { supports: (prop, value) => { asked.push([prop, value]); return value !== 'notacolor'; } };
  try {
    assert.equal(isPathColor('#c00'), true);
    assert.equal(isPathColor('notacolor'), false);
    assert.deepEqual(asked, [['color', '#c00'], ['color', 'notacolor']]);
    assert.deepEqual(validatePathStyle({ color: 'notacolor' }, 'p'), ['p: color must be a CSS color string']);
  } finally {
    if (saved) Object.defineProperty(globalThis, 'CSS', saved);
    else delete globalThis.CSS;
  }
  assert.equal(isPathColor('notacolor'), true, 'without the CSS API, any non-empty string');
});

test('load rejects a path with a bad color', () => {
  const { m } = netmap();
  const bad = structuredClone(DATA);
  bad.paths[0].color = 42;
  assert.throws(() => m.model.load(bad), /paths\[0\]: color must be a CSS color string/);
});

test('updatePath with a bad color throws and changes nothing', () => {
  const { m, events } = netmap();
  for (const color of ['', 7, { r: 1 }]) {
    assert.throws(() => m.updatePath('p1', { color, width: 5 }), /color must be a CSS color string/);
  }
  assert.equal(m.model.getPath('p1').color, '#0a7');
  assert.equal(m.model.getPath('p1').width, undefined);
  assert.equal(events.length, 0);
  m.updatePath('p1', { color: null });
  assert.equal(resolvePathStyle(m.model.getPath('p1')).color, DEFAULT_PATH_COLOR, 'null: the default color');
});

test('pathMarkerId: a valid id for any color, hex ids unchanged, one id per color', () => {
  assert.equal(pathMarkerId('#ff6600'), 'netmap-path-arrow-ff6600');
  assert.equal(pathMarkerId('#0a7'), 'netmap-path-arrow-0a7');
  const colors = ['rgb(230, 126, 34)', 'rgb(230,126,34)', 'rgba(0, 0, 0, 0.5)', 'hsl(10 50% 50%)',
    'var(--netmap-path-color)', 'steelblue', 'ff6600', '#ff6600', 'a_b', 'a-b', 'a b', 'é', '#ff 66'];
  const ids = colors.map(pathMarkerId);
  for (const id of ids) assert.match(id, /^[A-Za-z][A-Za-z0-9_-]*$/, id);
  assert.equal(new Set(ids).size, colors.length, 'distinct colors, distinct ids');
  assert.equal(pathMarkerId('rgb(1, 2, 3)'), 'netmap-path-arrow-c-rgb_28_1_2c__20_2_2c__20_3_29_');
});
