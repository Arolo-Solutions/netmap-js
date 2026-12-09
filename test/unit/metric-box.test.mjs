// setMetricBox(enabled): the NetMap method reaches the view (it called a missing
// TopologyView method before), and sets the metricBox option before load().
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NetMap } from '../../src/core/NetMap.js';
import { TopologyView } from '../../src/views/TopologyView.js';

const container = () => ({ classList: { add() {}, remove() {}, toggle() {} }, style: { setProperty() {} } });

test('TopologyView has setMetricBox, setMetricStyle kept as its former name', () => {
  assert.equal(typeof TopologyView.prototype.setMetricBox, 'function');
  const calls = [];
  const view = Object.create(TopologyView.prototype);
  view.linkRenderer = { setMetricStyle: (v) => calls.push(['links', v]) };
  view.renderAnnotations = () => calls.push(['annotations']);
  view.setMetricBox(true);
  view.setMetricStyle(false);
  assert.deepEqual(calls, [['links', true], ['annotations'], ['links', false], ['annotations']],
    'the labels are sized again, then the annotations placed around them');
});

test('NetMap.setMetricBox calls the view and returns the map', () => {
  const m = new NetMap({ container: container() });
  const calls = [];
  m.view = { setMetricBox: (v) => calls.push(v) };
  assert.equal(m.setMetricBox(true), m);
  m.setMetricBox(0);
  assert.deepEqual(calls, [true, false]);
  assert.equal(m.options.metricBox, false);
});

test('NetMap.setMetricBox before load() sets the metricBox option', () => {
  const m = new NetMap({ container: container() });
  assert.equal(m.view, null);
  m.setMetricBox(true);
  assert.equal(m.options.metricBox, true);
});
