import assert from 'node:assert/strict';
import test from 'node:test';
import { redact } from '../utils/redact.ts';

function check(input, expected, count) {
  const result = redact(input);
  assert.deepEqual(result, { text: expected, count });
  assert.deepEqual(redact(result.text), { text: expected, count: 0 });
}

test('URL credentials and short query or OAuth fragment values', () => {
  check(
    'GET https://user:p%40ss@example.test/a?access_token=X&lang=en&apiKey=y#id_token=2&tab=1',
    'GET https://[REDACTED]@example.test/a?access_token=[REDACTED]&lang=en&apiKey=[REDACTED]#id_token=[REDACTED]&tab=1',
    4
  );
  check(
    '/callback?code=007&refresh%5Ftoken=s%20t&X-Amz-Signature=a/b==&x=3',
    '/callback?code=[REDACTED]&refresh%5Ftoken=[REDACTED]&X-Amz-Signature=[REDACTED]&x=3',
    3
  );
});

test('headers hide entire credentials or cookie jars with one count each', () => {
  check(
    'Authorization: Basic dTpw\r\nProxy-Authorization: Bearer x\r\nCookie: sid=1; token=2\nSet-Cookie: id=a; Secure; HttpOnly\nAccept: text/plain',
    'Authorization: [REDACTED]\r\nProxy-Authorization: [REDACTED]\r\nCookie: [REDACTED]\nSet-Cookie: [REDACTED]\nAccept: text/plain',
    4
  );
  check('x-api-key: 2\nBearer x', 'x-api-key: [REDACTED]\n[REDACTED]', 2);
  check('auth=Bearer demo', 'auth=[REDACTED]', 1);
});

test('quoted JSON and log fields include spaces, punctuation and escaped quotes', () => {
  check(
    JSON.stringify({ password: 'a "b", c', clientSecret: 'z', authorization: 'Bearer test', ok: true }),
    JSON.stringify({ password: '[REDACTED]', clientSecret: '[REDACTED]', authorization: '[REDACTED]', ok: true }),
    3
  );
  check(
    "password='p a,s;s' pwd=q token=3; normal=true",
    "password='[REDACTED]' pwd=[REDACTED] token=[REDACTED]; normal=true",
    3
  );
});

test('truncated responses cannot consume the next diagnostic line', () => {
  check('{"token":"abc def\n## Next\nstatus=403', '{"token":"[REDACTED]\n## Next\nstatus=403', 1);
  check('<textarea>private `draft`\n```\n## Next', '<textarea>[REDACTED]\n```\n## Next', 1);
});

test('malformed URL escapes do not prevent following fields from being hidden', () => {
  check('/?%XY=ignored&secretKey=x&sid=5', '/?%XY=ignored&secretKey=[REDACTED]&sid=[REDACTED]', 2);
});

test('markup keeps structure while hiding input values and textarea content', () => {
  check(
    `<input value="O'Reilly" type="hidden"><input type=password value=p><textarea>line one\nline two</textarea>`,
    '<input value="[REDACTED]" type="hidden"><input type=password value=[REDACTED]><textarea>[REDACTED]</textarea>',
    3
  );
});

test('standalone provider tokens are still covered and nested matches count once', () => {
  const fake = 'sk-' + 'a'.repeat(20);
  const jwt = 'eyJ' + 'x'.repeat(10) + '.abcdefgh.abcdefgh';
  check(
    `token=${fake}, Bearer ${jwt} and ${fake}\n{"cookie":"sid=${jwt}; session=ab"}`,
    'token=[REDACTED], [REDACTED] and [REDACTED]\n{"cookie":"[REDACTED]"}',
    4
  );
});

test('ordinary diagnostics, empty values and already redacted text survive', () => {
  const message = 'GET /a?sort=desc&lang=de → 403\ncode=404 token_type=bearer key=Enter password=""\napi_key=[REDACTED]';
  check(message, message, 0);
});

test('large malformed input remains bounded and preserves unrelated text', () => {
  const prefix = 'a'.repeat(100_000) + ' '.repeat(50_000);
  check(prefix + 'password="' + '\\'.repeat(50_000), prefix + 'password="[REDACTED]', 1);
});
