// Verifier's edge cases for pathMarkerId (P8b): the id is a valid XML name and CSS
// identifier for any string, and it is injective (decodable back to the color), so two
// colors never share an arrow marker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pathMarkerId } from '../../src/utils/pathStyle.js';

function decode(id) {
  const hex = id.match(/^netmap-path-arrow-([0-9a-fA-F]+)$/);
  if (hex) return '#' + hex[1];
  const rest = id.match(/^netmap-path-arrow-c-(.*)$/)[1];
  return rest.replace(/_([0-9a-f]+)_/g, (_, h) => String.fromCodePoint(parseInt(h, 16)));
}

test('pathMarkerId: valid and decodable for random strings, astral characters included', () => {
  let seed = 7;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const alphabet = ['#', '_', '-', ' ', '(', ')', ',', '%', '/', '.', 'a', 'F', '0', '9', 'é', '\u{1F600}', '_2', '5f'];
  const seen = new Map();
  for (let i = 0; i < 5000; i++) {
    let s = '';
    for (let k = 1 + rnd(8); k > 0; k--) s += alphabet[rnd(alphabet.length)];
    const id = pathMarkerId(s);
    assert.match(id, /^[A-Za-z][A-Za-z0-9_-]*$/, `${JSON.stringify(s)} -> ${id}`);
    assert.equal(decode(id), s, `decodes back: ${JSON.stringify(s)}`);
    if (seen.has(id)) assert.equal(seen.get(id), s, `collision ${id}`);
    seen.set(id, s);
    assert.equal(pathMarkerId(s), id, 'deterministic');
  }
});

test('pathMarkerId: a hex-looking id and a c- id never collide', () => {
  assert.notEqual(pathMarkerId('#c-ab'), pathMarkerId('c-ab'));
  assert.notEqual(pathMarkerId('#abc'), pathMarkerId('abc'));
  assert.notEqual(pathMarkerId('#'), pathMarkerId('_23_'));
});
