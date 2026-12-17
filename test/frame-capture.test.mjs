import assert from 'node:assert/strict';
import test from 'node:test';
import { frameDelivery, readCapture, rememberFrame } from '../utils/frame-capture.ts';

const extension = 'test-extension';
const sender = {
  id: extension,
  tab: { id: 12, url: 'https://editor.example/project/private?key=top' },
  frameId: 7,
  url: 'https://preview.example:8443/path/private?key=child#frag',
};
const time = '2026-01-01T10:00:00.000Z';
const capture = {
  errors: [{ level: 'error', message: 'Save failed', time }],
  network: [{ method: 'POST', url: '/save', status: 403, statusText: 'Forbidden', time, body: 'Denied' }],
};

test('only a same-extension child with a real tab and frame can submit', () => {
  for (const change of [
    { id: 'foreign-extension' }, { id: undefined }, { tab: undefined },
    { tab: { id: -1 } }, { frameId: 0 }, { frameId: -1 }, { frameId: 1.5 },
    { frameId: undefined }, { documentLifecycle: 'cached' },
  ]) {
    assert.equal(frameDelivery({ ...sender, ...change }, extension, capture), undefined);
  }
});

test('route to frame zero in the sender tab, omitting page-supplied metadata and document URLs', () => {
  const result = frameDelivery(sender, extension, {
    ...capture,
    errors: [{ ...capture.errors[0], origin: 'fake.test', arbitrary: 'private' }],
    tabId: 10, frameId: 42, href: 'https://fake.test/secret',
  });
  assert.deepEqual(result, {
    tabId: 12,
    target: { frameId: 0 },
    message: {
      type: 'cg:frameSnapshot',
      snapshot: { frameId: 7, host: 'preview.example:8443', topOrigin: 'https://editor.example', payload: capture },
    },
  });
});

test('use the browser origin for inherited documents, handle opaque origins without leaking a URL', () => {
  const deliver = origin => frameDelivery({ ...sender, origin }, extension, capture).message.snapshot;
  assert.equal(deliver('https://inherited.example').host, 'inherited.example');
  assert.equal(deliver('null').host, '');
  assert.equal(deliver('file:///not-a-host').host, '');
});

test('reject malformed or oversized stores and only copy bounded diagnostic fields', () => {
  for (const bad of [null, [], {}, { errors: [] }, { network: {}, errors: [] },
    { ...capture, errors: Array(51) }, { ...capture, network: Array(51) }]) {
    assert.equal(readCapture(bad), undefined);
    assert.equal(frameDelivery(sender, extension, bad), undefined);
  }
  const long = 'a'.repeat(10_000);
  const { errors, network } = readCapture({
    errors: [null, { level: 'other', message: 'skip', time }, { level: 'warn', time, message: long }],
    network: [false, { status: 913, time }, { status: NaN, time },
      { status: 0, url: long, method: {}, time, statusText: long, body: long, origin: 'forged' }],
  });
  assert.equal(errors.length, 1);
  assert.equal(errors[0].message.length, 2000);
  assert.equal(network.length, 1);
  assert.equal(network[0].method, undefined);
  assert.equal(network[0].origin, undefined);
  assert.equal(network[0].url.length, 2048);
  assert.equal(network[0].statusText.length, 320);
  assert.equal(network[0].body.length, 400);
});

test('one snapshot per frame, even for identical origins, and discard late messages on navigation', () => {
  const frames = new Map();
  const { snapshot } = frameDelivery(sender, extension, capture).message;
  const receive = (id, payload = capture) =>
    rememberFrame(frames, { ...snapshot, frameId: id, payload }, snapshot.topOrigin);
  assert.equal(rememberFrame(frames, snapshot, 'https://elsewhere.example'), false);
  assert.equal(frames.size, 0);
  for (let id = 1; id <= 12; id++) receive(id);
  receive(1, { errors: [], network: capture.network });
  receive(13);
  assert.equal(frames.size, 12);
  assert.equal(frames.has(2), false);
  assert.equal(frames.get(1).payload.errors.length, 0);
  receive(1, { errors: [], network: [] });
  assert.equal(frames.has(1), false);
});
