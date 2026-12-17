const MASK = '[REDACTED]';

// Keep ordinary diagnostic fields (e.g. statusCode, token_type, key) readable.
// Query strings and OAuth fragments have additional sensitive parameter names.
const SENSITIVE = /(?:password|passwd|secret(?:key)?|token|apikey|accesskey(?:id)?|privatekey|signature)$|^(?:pwd|auth|jwt|x?session(?:id)?|sid|csrf|xsrf|xamzcredential|xgoogcredential)$/;
const HEADER = /^(?:proxyauthorization|authorization|setcookie|cookie)$/;
const QUERY_ONLY = /^(?:code|key|sig|authcode|codeverifier)$/;

const TOKENS = [
  /(?<!=)\bBearer[ \t]+[A-Za-z0-9._~+/=-]+/gi,
  /\b(?:sk|pk|rk|xai)-[A-Za-z0-9_-]{16,}/g,
  /\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{10,}/g,
  /\b(?:gh[pousr]|github_pat)_[A-Za-z0-9_]{20,}/g,
  /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}/g,
];

function fieldName(raw: string): string {
  if (raw.includes('%')) {
    try {
      raw = decodeURIComponent(raw);
    } catch {
      // A malformed URL must not break redaction of the remaining report.
    }
  }
  return raw.toLowerCase().replace(/[-_]/g, '');
}

// Handle escaped quotes and truncated console/response snippets. A broken
// quote must not cause the next line of the Markdown report to disappear.
function valueEnd(text: string, start: number, quote: string, stop: RegExp): number {
  let end = start;
  while (end < text.length && !/[\r\n]/.test(text[end])) {
    if (quote ? text[end] === quote : stop.test(text[end])) break;
    if (quote && text[end] === '\\' && end + 1 < text.length && !/[\r\n]/.test(text[end + 1])) end++;
    end++;
  }
  return end;
}

/** Best-effort masking of common credentials before text leaves the report builder. */
export function redact(text: string): { text: string; count: number } {
  let count = 0;
  function hide(value: string) {
    if (!value || value === MASK) return value;
    count++;
    return MASK;
  }

  // Selected elements can include hidden form fields. Treat their contents as
  // private even if the form uses unrecognizable or generated field names.
  const source = text
    .replace(/(<input\b[^<>]*?\svalue\s*=[ \t]*)(?:"([^"\r\n]*)|'([^'\r\n]*)|([^\s"'<>`]+))/gi,
      (_m, prefix, double, single, bare) =>
        prefix + (double != null ? '"' + hide(double) : single != null ? "'" + hide(single) : hide(bare)))
    .replace(/(<textarea\b[^<>]*>)([^<]+)/gi, (_m, prefix: string, value: string) => {
      // outerHTML may be truncated before the closing tag.
      const end = value.indexOf('\n```');
      return prefix + (end === -1 ? hide(value) : hide(value.slice(0, end)) + value.slice(end));
    });

  // Scan whole fields before standalone tokens. After a match, skip the
  // complete value so a cookie containing a JWT, for example, is counted once.
  const fields = /(?:\b[a-z][a-z0-9+.-]{0,24}:)?\/\/([^\s/?#<>"'`]+)@|(?<![\w%-])([\w%-]{1,96})["']?[ \t]*([=:])[ \t]*/gi;
  const parts: string[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = fields.exec(source))) {
    const [, userInfo, rawKey, separator] = match;
    if (userInfo) {
      const end = fields.lastIndex - 1;
      parts.push(source.slice(cursor, end - userInfo.length), hide(userInfo));
      cursor = end;
      continue;
    }

    const key = fieldName(rawKey);
    const query = separator === '=' &&
      (/[?&#]/.test(source[match.index - 1]) || source.endsWith('&amp;', match.index));
    const header = HEADER.test(key);
    if (!header && !SENSITIVE.test(key) && !(query && QUERY_ONLY.test(key))) continue;

    const quote = /["'`]/.test(source[fields.lastIndex]) ? source[fields.lastIndex++] : '';
    const start = fields.lastIndex;
    const scheme = /^(?:Bearer|Basic)[ \t]/i.test(source.slice(start, start + 7));
    const stop = query ? /[\s&#<>"'`]/ : header || scheme ? /[`]/ : /[\s"'&,;<>}`]/;
    const end = valueEnd(source, start, quote, stop);
    parts.push(source.slice(cursor, start), hide(source.slice(start, end)));
    cursor = fields.lastIndex = end;
  }
  parts.push(source.slice(cursor));
  let out = parts.join('');
  for (const re of TOKENS) out = out.replace(re, hide);
  return { text: out, count };
}
