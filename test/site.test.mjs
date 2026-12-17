import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import test from 'node:test';

const site = new URL('../site/', import.meta.url);

for (const file of ['index.html', 'privacy.html', 'uninstall.html']) {
  test(`${file} has a title and all referenced local resources`, () => {
    const html = readFileSync(new URL(file, site), 'utf8');
    assert.match(html, /<title>[^<]+<\/title>/i);
    for (const [, ref] of html.matchAll(/\b(?:href|src)=["']([^"']+)["']/gi)) {
      if (/^(?:https?:|mailto:|data:|\/\/)/i.test(ref) || ref === '#') continue;
      if (ref.startsWith('#')) {
        assert.ok(html.includes(`id="${ref.slice(1)}"`), `Unknown anchor ${ref}`);
        continue;
      }
      const resource = new URL(ref, site);
      assert.ok(resource.href.startsWith(site.href), `Outside the published directory: ${ref}`);
      const info = statSync(resource);
      assert.ok(info.isFile() && info.size > 0, `Missing resource: ${ref}`);
    }
  });
}
