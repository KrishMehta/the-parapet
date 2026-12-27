import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { serve } from './serve.mjs';

const origin = process.argv[2];
const { url, server } = origin ? { url: new URL('/the-parapet', origin).href } : await serve();
const path = 'dist/assets/the-parapet';
const files = readdirSync(path, { withFileTypes: true, recursive: true })
  .filter(file => file.isFile())
  .map(file => relative('dist', join(file.parentPath, file.name)).replaceAll('\\', '/'));

async function check(endpoint, file, encoding) {
  const headers = encoding ? { 'accept-encoding': encoding } : {};
  const res = await fetch(endpoint, { headers, redirect: 'manual', signal: AbortSignal.timeout(30000) });
  assert.equal(res.status, 200, endpoint + ' HTTP ' + res.status);
  assert.equal(res.headers.get('location'), null, endpoint);
  const robots = new Set((res.headers.get('x-robots-tag') || '').toLowerCase().split(/,\s*/));
  assert.deepEqual(robots, new Set(['noindex', 'nofollow', 'noarchive']), endpoint);
  const type = res.headers.get('content-type') || '';
  if (file.endsWith('.html')) assert.match(type, /text\/html/i, endpoint);
  else assert.doesNotMatch(type, /html/i, endpoint);
  if (file.endsWith('.mjs')) assert.match(type, /javascript/i, endpoint);
  if (encoding === 'identity') assert.ok(!res.headers.get('content-encoding'), endpoint);
  const versioned = file.startsWith('assets/the-parapet/build/');
  const cache = res.headers.get('cache-control') || '';
  assert.equal(/\bimmutable\b/i.test(cache), versioned, 'Cache boundary at ' + endpoint);
  const bytes = Buffer.from(await res.arrayBuffer());
  assert.ok(bytes.length > 0 && bytes.equals(readFileSync('dist/' + file)), 'Build mismatch at ' + endpoint);
  return bytes.length;
}

try {
  for (const page of [url, url + '/']) await check(page, 'the-parapet.html');
  const local = readFileSync('dist/the-parapet.html', 'utf8');
  for (const name of ['robots', 'googlebot']) {
    assert(local.includes('<meta name="' + name + '" content="noindex, nofollow, noarchive">'));
  }
  const queue = files.slice();
  let total = 0;
  async function worker() {
    while (queue.length) {
      const file = queue.pop();
      const asset = new URL('/' + file, url).href;
      const size = await check(asset, file);
      total += size;
      if (file.endsWith('.mjs')) await check(asset, file, 'identity');
    }
  }
  await Promise.all(Array.from({ length: 5 }, worker));
  console.log('Verified both direct URLs, crawler headers and', files.length, 'assets (' + total + ' bytes) at', url);
} finally {
  server?.close();
}
