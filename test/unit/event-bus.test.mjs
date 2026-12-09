import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventBus } from '../../src/core/EventBus.js';

test('hasHandlers follows on and off', () => {
  const bus = new EventBus();
  const h = () => {};
  assert.equal(bus.hasHandlers('canvas:click'), false);
  bus.on('canvas:click', h);
  assert.equal(bus.hasHandlers('canvas:click'), true);
  bus.off('canvas:click', h);
  assert.equal(bus.hasHandlers('canvas:click'), false);
});

