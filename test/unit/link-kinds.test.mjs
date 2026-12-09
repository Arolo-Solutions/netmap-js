import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  linkKindError,
  linkKindStyle,
  linkKindLegend,
  legendOption,
  LINK_KIND_PROPERTIES,
  BUILTIN_LINK_KINDS,
} from '../../src/utils/linkKinds.js';
import { NetworkModel } from '../../src/core/NetworkModel.js';
import { NetMap } from '../../src/core/NetMap.js';

const DATA = {
  devices: [
    { id: 'a1', name: 'ASBR-A', type: 'router', position: { x: 0, y: 0 } },
    { id: 'b1', name: 'ASBR-B', type: 'router', position: { x: 300, y: 0 } },
    { id: 'x1', name: 'AS 64999', type: 'cloud', position: { x: 300, y: 200 } },
  ],
  links: [
    { id: 'ia1', kind: 'inter-as', source: { device: 'a1' }, target: { device: 'b1' } },
    { id: 'ia2', kind: 'inter-as', source: { device: 'a1' }, target: { device: 'b1' } },
    { id: 'ex1', kind: 'exit', source: { device: 'b1' }, target: { device: 'x1' } },
    { id: 'l1', source: { device: 'a1' }, target: { device: 'x1' } },
  ],
};

function netmap(options = {}) {
  const container = { classList: { add() {}, remove() {}, toggle() {} }, style: { setProperty() {} } };
  const m = new NetMap({ container, ...options });
  m.model.load(structuredClone(DATA));
  const events = [];
  m.on('data:update', (e) => events.push(e));
  return { m, events };
}

test('linkKindError accepts unset kinds and lower-case words joined by dashes', () => {
  for (const kind of [undefined, null, 'inter-as', 'exit', 'backup', 'l2-vpn', 'as65001']) {
    assert.equal(linkKindError(kind, 'l'), null, String(kind));
  }
});

test('linkKindError rejects what cannot go into a CSS variable name', () => {
  for (const kind of ['', 'Inter-AS', 'inter as', '-exit', 'exit-', 'a--b', 'x;y', 'a_b', 3, true, {}]) {
    assert.match(linkKindError(kind, 'links[2]') || '', /^links\[2\]: kind must be lower-case words/, String(kind));
  }
});

test('linkKindStyle points at the theme variables of the kind, plain link as fallback', () => {
  assert.equal(linkKindStyle(undefined), null);
  assert.equal(linkKindStyle(null), null);
  assert.deepEqual(linkKindStyle('inter-as'), {
    '--netmap-kind-color': 'var(--netmap-link-inter-as-color, var(--netmap-link))',
    '--netmap-kind-width': 'var(--netmap-link-inter-as-width, 2px)',
    '--netmap-kind-gap': 'var(--netmap-link-inter-as-gap, 0px)',
    '--netmap-kind-dash': 'var(--netmap-link-inter-as-dash, none)',
    '--netmap-kind-target-dash': 'var(--netmap-link-inter-as-target-dash, var(--netmap-link-inter-as-dash, none))',
  });
  assert.deepEqual(LINK_KIND_PROPERTIES, Object.keys(linkKindStyle('exit')));
});

test('linkKindLegend: one entry per kind on the map, built-in kinds first', () => {
  const links = [{ kind: 'zeta' }, { kind: 'exit' }, {}, { kind: 'backup' }, { kind: 'inter-as' }, { kind: 'exit' }];
  assert.deepEqual(linkKindLegend(links), [
    { kind: 'inter-as', label: 'Inter-AS link' },
    { kind: 'exit', label: 'Exit link' },
    { kind: 'backup', label: 'backup' },
    { kind: 'zeta', label: 'zeta' },
  ]);
  assert.deepEqual(linkKindLegend([{}, { kind: null }]), []);
  assert.deepEqual(Object.keys(BUILTIN_LINK_KINDS), ['inter-as', 'exit']);
});

test('linkKindLegend takes labels as strings or {label}', () => {
  const links = [{ kind: 'exit' }, { kind: 'backup' }, { kind: 'inter-as' }];
  assert.deepEqual(linkKindLegend(links, { exit: 'To AS 64999', backup: { label: 'Backup' } }), [
    { kind: 'inter-as', label: 'Inter-AS link' },
    { kind: 'exit', label: 'To AS 64999' },
    { kind: 'backup', label: 'Backup' },
  ]);
});

test('legendOption: shown by default, bottom-left unless the controls are there', () => {
  assert.deepEqual(legendOption(undefined), { show: true, position: 'bottom-left', auto: true, labels: {} });
  assert.deepEqual(legendOption(true, 'top-right'), { show: true, position: 'bottom-left', auto: true, labels: {} });
  assert.deepEqual(legendOption(undefined, 'bottom-left'), { show: true, position: 'bottom-right', auto: true, labels: {} });
  assert.equal(legendOption(false).show, false);
  assert.deepEqual(legendOption({ position: 'top-right', labels: { exit: 'Exit' } }),
    { show: true, position: 'top-right', auto: false, labels: { exit: 'Exit' } });
  assert.deepEqual(legendOption({}), { show: true, position: 'bottom-left', auto: true, labels: {} });
});

test('legendOption rejects bad values', () => {
  assert.throws(() => legendOption('yes'), TypeError);
  assert.throws(() => legendOption({ position: 'middle' }), /Invalid legend position 'middle'/);
  assert.throws(() => legendOption({ labels: ['a'] }), /Invalid legend labels/);
  assert.throws(() => new NetMap({ container: { classList: { add() {} }, style: {} }, legend: { position: 'left' } }), TypeError);
});

test('load keeps the kind of the links, and the export too', () => {
  const m = new NetworkModel();
  m.load(structuredClone(DATA));
  assert.equal(m.getLink('ia1').kind, 'inter-as');
  assert.equal(m.getLink('ex1').kind, 'exit');
  assert.equal(m.getLink('l1').kind, undefined);
  assert.deepEqual(m.export().links.map(l => l.kind), ['inter-as', 'inter-as', 'exit', undefined]);
});

test('load and addLink reject a bad kind', () => {
  const m = new NetworkModel();
  const bad = structuredClone(DATA);
  bad.links[2].kind = 'Exit';
  assert.throws(() => m.load(bad), /links\[2\]: kind must be lower-case words/);
  m.load(structuredClone(DATA));
  assert.throws(() => m.addLink({ id: 'n', kind: 'a b', source: { device: 'a1' }, target: { device: 'b1' } }),
    /link: kind must be lower-case words/);
  assert.equal(m.getLink('n'), undefined);
  m.addLink({ id: 'n', kind: 'backup', source: { device: 'a1' }, target: { device: 'b1' } });
  assert.equal(m.getLink('n').kind, 'backup');
});

test('updateLink sets, changes and clears the kind', () => {
  const { m, events } = netmap();
  m.updateLink('l1', { kind: 'inter-as' });
  assert.equal(m.model.getLink('l1').kind, 'inter-as');
  assert.equal(events.at(-1).oldValues.kind, undefined);
  m.updateLink('ia1', { kind: 'exit' });
  assert.equal(m.model.getLink('ia1').kind, 'exit');
  m.updateLink('ia1', { kind: null });
  assert.equal(m.model.getLink('ia1').kind, null);
  assert.equal(events.at(-1).newValues.kind, null);
  assert.deepEqual(linkKindLegend(m.model.links.values()).map(e => e.kind), ['inter-as', 'exit']);
});

test('updateLink with a bad kind throws and changes nothing', () => {
  const { m, events } = netmap();
  assert.throws(() => m.updateLink('ia1', { kind: 'Inter AS', status: 'down' }), /link 'ia1': kind must be lower-case words/);
  assert.equal(m.model.getLink('ia1').kind, 'inter-as');
  assert.equal(m.model.getLink('ia1').status, undefined);
  assert.equal(events.length, 0);
  m.updateLink('ia1', { status: 'down' });
  assert.equal(m.model.getLink('ia1').kind, 'inter-as');
});

test('setControlsPosition moves a default legend out of the bar corner, not an explicit one', () => {
  const view = () => {
    const moved = [];
    return { moved, setControlsPosition() {}, setLegendPosition: (p) => moved.push(p), destroy() {} };
  };
  const { m } = netmap();
  m.view = view();
  m.setControlsPosition('bottom-left');
  m.setControlsPosition('top-right');
  assert.deepEqual(m.view.moved, ['bottom-right', 'bottom-left']);
  assert.equal(m.options.legend.position, 'bottom-left');

  const fixed = netmap({ legend: { position: 'top-left' } }).m;
  fixed.view = view();
  fixed.setControlsPosition('top-left');
  assert.deepEqual(fixed.view.moved, []);
  assert.equal(fixed.options.legend.position, 'top-left');
});
