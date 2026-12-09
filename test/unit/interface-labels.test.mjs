import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  interfaceLabelsMode,
  applyInterfaceLabels,
  INTERFACE_LABEL_MODES,
  INTERFACE_LABELS_ALWAYS_CLASS,
} from '../../src/utils/interfaceLabels.js';
import { NetMap } from '../../src/core/NetMap.js';

// A container stand-in with a real class list (no DOM).
function fakeContainer() {
  const classes = new Set();
  return {
    classes,
    innerHTML: '',
    style: { setProperty() {} },
    classList: {
      add(...c) { c.forEach(x => classes.add(x)); },
      remove(...c) { c.forEach(x => classes.delete(x)); },
      toggle(c, on) { if (on) classes.add(c); else classes.delete(c); return on; },
      contains(c) { return classes.has(c); },
    },
  };
}

test('modes are hover and always', () => {
  assert.deepEqual(INTERFACE_LABEL_MODES, ['hover', 'always']);
});

test('interfaceLabelsMode: undefined and null give hover, valid modes pass', () => {
  assert.equal(interfaceLabelsMode(undefined), 'hover');
  assert.equal(interfaceLabelsMode(null), 'hover');
  assert.equal(interfaceLabelsMode('hover'), 'hover');
  assert.equal(interfaceLabelsMode('always'), 'always');
});

test('interfaceLabelsMode: any other value throws a TypeError', () => {
  for (const bad of ['never', 'Always', '', true, 1, {}]) {
    assert.throws(() => interfaceLabelsMode(bad), TypeError, String(bad));
  }
});

test('applyInterfaceLabels toggles the always class', () => {
  const c = fakeContainer();
  applyInterfaceLabels(c, 'always');
  assert.equal(c.classes.has(INTERFACE_LABELS_ALWAYS_CLASS), true);
  applyInterfaceLabels(c, 'hover');
  assert.equal(c.classes.has(INTERFACE_LABELS_ALWAYS_CLASS), false);
});

test('NetMap: hover by default, no always class', () => {
  const container = fakeContainer();
  const m = new NetMap({ container });
  assert.equal(m.getInterfaceLabels(), 'hover');
  assert.equal(container.classes.has(INTERFACE_LABELS_ALWAYS_CLASS), false);
});

test('NetMap: option interfaceLabels always sets the class at construction', () => {
  const container = fakeContainer();
  const m = new NetMap({ container, interfaceLabels: 'always' });
  assert.equal(m.getInterfaceLabels(), 'always');
  assert.equal(container.classes.has(INTERFACE_LABELS_ALWAYS_CLASS), true);
});

test('NetMap: an invalid option throws before touching the container', () => {
  const container = fakeContainer();
  assert.throws(() => new NetMap({ container, interfaceLabels: 'never' }), TypeError);
  assert.equal(container.classes.size, 0);
});

test('NetMap: setInterfaceLabels switches both ways, before load(), chainable', () => {
  const container = fakeContainer();
  const m = new NetMap({ container });
  assert.equal(m.setInterfaceLabels('always'), m);
  assert.equal(container.classes.has(INTERFACE_LABELS_ALWAYS_CLASS), true);
  m.setInterfaceLabels('hover');
  assert.equal(m.getInterfaceLabels(), 'hover');
  assert.equal(container.classes.has(INTERFACE_LABELS_ALWAYS_CLASS), false);
});

test('NetMap: setInterfaceLabels with a bad value throws and keeps the mode', () => {
  const container = fakeContainer();
  const m = new NetMap({ container, interfaceLabels: 'always' });
  assert.throws(() => m.setInterfaceLabels('on'), TypeError);
  assert.equal(m.getInterfaceLabels(), 'always');
  assert.equal(container.classes.has(INTERFACE_LABELS_ALWAYS_CLASS), true);
});

test('NetMap: destroy removes the always class', () => {
  const container = fakeContainer();
  const m = new NetMap({ container, interfaceLabels: 'always' });
  m.destroy();
  assert.equal(container.classes.has(INTERFACE_LABELS_ALWAYS_CLASS), false);
  assert.equal(container.classes.has('netmap-container'), false);
});
