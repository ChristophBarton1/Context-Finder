import test from 'node:test';
import assert from 'node:assert/strict';
import { buildExport, canFillComposer, EXPORT_TARGETS } from '../utils/export-targets.ts';
import { DEFAULT_SELECTION } from '../utils/report.ts';

function capture(include = {}) {
  return {
    data: {
      page: { url: 'https://shop.example/cart?token=short', title: 'Cart', userAgent: 'Chrome/142', viewport: '800x600' },
      errors: [{ level: 'error', time: 'now', message: 'Unexpected cart failure' }],
      network: [{
        method: 'POST', url: 'https://shop.example/checkout?code=private-code',
        status: 502, time: 'now', body: 'payment pending, session_id=private-session',
      }],
    },
    picked: { selector: 'button#checkout', html: '<button>Pay</button>', styles: {}, time: 'now' },
    pro: true,
    expectation: 'Open receipt',
    include: { ...DEFAULT_SELECTION, ...include },
  };
}

test('withheld sections are absent in every target, including derived summaries', () => {
  const options = capture({ network: false, element: false, console: false, responses: true });
  for (const { id } of EXPORT_TARGETS) {
    const { text } = buildExport(id, options);
    assert.match(text, /Open receipt/);
    assert.doesNotMatch(text, /Console errors|cart failure|checkout|payment pending|502|Detected issue types|Suspected area|short|private-/i, id);
  }
  assert.equal(options.data.errors.length, 1);
  assert.equal(options.data.network.length, 1);
  assert.ok(options.picked);
});

test('preview filters console and network independently and masks URL values', () => {
  const request = buildExport('claude', capture({ console: false })).text;
  assert.match(request, /502/);
  assert.match(request, /button#checkout/);
  assert.doesNotMatch(request, /cart failure|private-code|short/);
  const errors = buildExport('chatgpt', capture({ network: false, element: false })).text;
  assert.match(errors, /Unexpected cart failure/);
  assert.doesNotMatch(errors, /checkout|502/);
});

test('response excerpts require both Pro and an explicit choice', () => {
  for (const id of ['developer', 'github', 'chatgpt']) {
    const options = capture({ responses: true });
    assert.doesNotMatch(buildExport(id, capture()).text, /payment pending/);
    assert.doesNotMatch(buildExport(id, { ...options, pro: false }).text, /payment pending/);
    assert.doesNotMatch(buildExport(id, { ...options, include: undefined }).text, /payment pending/);
    const { text } = buildExport(id, options);
    assert.match(text, /payment pending/);
    assert.doesNotMatch(text, /private-session/);
  }
});

test('chat sites always open static HTTPS destinations without report data', () => {
  for (const target of EXPORT_TARGETS) {
    assert.equal('prefill' in target, false);
    if (!target.openUrl) continue;
    const url = new URL(target.openUrl);
    assert.equal(url.protocol, 'https:');
    assert.equal(url.search + url.hash, '');
    assert.equal(canFillComposer(target, target.openUrl), false);
  }
});

test('builder drafts require an exact editor host and HTTPS', () => {
  const target = EXPORT_TARGETS.find(t => t.id === 'lovable');
  assert.equal(canFillComposer(target, 'https://lovable.dev/projects/1'), true);
  assert.equal(canFillComposer(target, 'https://www.lovable.dev/'), true);
  for (const url of ['invalid', 'https://bolt.new/', 'https://preview.lovable.dev/',
    'http://lovable.dev/', 'https://lovable.dev.evil.example/', 'https://lovable.dev@else.example/']) {
    assert.equal(canFillComposer(target, url), false);
  }
});
