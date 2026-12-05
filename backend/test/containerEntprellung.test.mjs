import test from 'node:test';
import assert from 'node:assert/strict';
import { entprelleContainer, SCHONFRIST_MS } from '../src/jobs/containerEntprellung.js';

const lauf = (a, vorher, state, jetzt) => entprelleContainer(a, new Map([['x', vorher]]), [{ id: 'x', state }], jetzt);

test('kurzer Neustart bleibt still', () => {
  const a = new Map();
  assert.equal(lauf(a, 'running', 'exited', 0).crashedContainers.length, 0);
  assert.equal(lauf(a, 'exited', 'running', 60_000).restartedContainers.length, 0);
});

test('echter Ausfall wird einmal gemeldet, die Rückkehr auch', () => {
  const a = new Map();
  lauf(a, 'running', 'exited', 0);
  assert.equal(lauf(a, 'exited', 'exited', SCHONFRIST_MS).crashedContainers.length, 1);
  assert.equal(lauf(a, 'exited', 'exited', SCHONFRIST_MS * 2).crashedContainers.length, 0);
  assert.equal(lauf(a, 'exited', 'running', SCHONFRIST_MS * 3).restartedContainers.length, 1);
});
