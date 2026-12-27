import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, renameSync } from 'node:fs';

const base = 'assets/the-parapet';
const page = readFileSync('dist/index.html', 'utf8');
for (const name of ['robots', 'googlebot']) {
  assert(page.includes('<meta name="' + name + '" content="noindex, nofollow, noarchive">'));
}
assert.doesNotMatch(page, /rel=["'](?:module)?preload|http-equiv=["']refresh/i);
assert(page.includes('src="/' + base + '/build/'));
for (const file of readdirSync('dist/build')) {
  assert.match(file, /^[\w.-]+-[\w-]{8,}\.(mjs|css|woff2|webp|svg|txt)$/);
}
// Only the static game, acknowledgements and fingerprinted client bundles may be public.
const assets = readdirSync('dist').filter(file => file !== 'index.html');
assert.deepEqual(assets.sort(), ['audio', 'build', 'credits.txt', 'mark.svg', 'masonry', 'rider', 'valley']);
for (const dir of ['audio', 'masonry', 'rider', 'valley']) {
  for (const file of readdirSync('dist/' + dir, { withFileTypes: true })) {
    assert(file.isFile(), file.name);
    assert.match(file.name, /^[\w-]+\.(bin|glb|mp3|webp)$/);
  }
}
mkdirSync('dist/' + base, { recursive: true });
for (const file of assets) renameSync('dist/' + file, 'dist/' + base + '/' + file);
renameSync('dist/index.html', 'dist/the-parapet.html');
console.log('Prepared /the-parapet and', readdirSync('dist/' + base, { recursive: true }).length, 'asset entries');
