import assert from 'node:assert/strict';

import { advance, checkBrowser, distance, landscape, multitouch, state } from './browser.mjs';

async function checkRiderMaps(page) {
  const maps = await page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .map(entry => entry.name)
      .filter(url => url.includes('/rider/') && url.endsWith('.webp'))
  );
  assert.ok(maps.length > 0);
  assert.equal(new Set(maps).size, maps.length, 'Load each shared rider map once');
}

async function touch(page, url) {
  const { press, release, tap, walk } = await multitouch(page);
  const switchView = async expected => {
    await tap('#t-view');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('parapet.v1')).view), expected);
  };

  await page.goto(url);
  await page.locator('[data-act=settings]').tap();
  assert.equal(await page.locator('[data-act=view] b').innerText(), 'First person');
  await page.locator('[data-act=back]').tap();
  await page.locator('[data-act=story]').tap();
  await state(page, 'story');
  await checkRiderMaps(page);
  await page.locator('#skip').tap();
  await state(page, 'ready');
  assert.match(await page.locator('#prompt').innerText(), /Camera/i);

  // The step-out instructions share space with the stick and Dash on small screens.
  for (const [width, height] of [[568, 320], [640, 480], [800, 600], [844, 390]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const [stick, text, dash] = await Promise.all(
      ['#stick', '#task', '#t-dash'].map(selector => page.locator(selector).boundingBox())
    );
    assert.ok(stick.x + stick.width < text.x && text.x + text.width < dash.x, 'Prompt clearance at ' + width);
  }

  await walk();
  await advance(page, 1);
  await switchView('third');
  await tap('#t-grab');
  assert.equal(await page.locator('#t-grab').getAttribute('aria-pressed'), 'true');
  await page.locator('#stick.moving').waitFor();
  await advance(page, (await distance(page)) + 1);
  // Wait for the gust to shift her weight, past the advance warning.
  await page.waitForFunction(() => document.querySelector('#hud.unsteady #signal:not([hidden])'));
  await switchView('first');
  await state(page, 'hang');
  await switchView('third');
  await press('#t-pull');
  await state(page, 'pull');
  await state(page, 'walk');
  await release('#t-pull');
  await page.locator('#stick.moving').waitFor();
  await advance(page, (await distance(page)) + 1);

  await tap('#t-pause');
  await release('#stick');
  await page.locator('body[data-panel=paused]').waitFor();
  await page.locator('[data-act=retry]').tap();
  await state(page, 'ready');
  assert.equal(await distance(page), 0);
  assert.equal(await page.locator('#stick.moving').count(), 0);
  assert.equal(await page.locator('#t-grab').getAttribute('aria-pressed'), 'false');
  await page.reload();
  await page.locator('[data-act=settings]').tap();
  assert.equal(await page.locator('[data-act=view] b').innerText(), 'Third person');
  console.log('Passed landscape touch controls, recovery and view persistence.');
}

// Sample rendered pixels before the browser clears the WebGL drawing buffer.
const scene = page =>
  page.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(resolve));
    const canvas = document.createElement('canvas');
    canvas.width = 48;
    canvas.height = 27;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(document.querySelector('#vista'), 0, 0, canvas.width, canvas.height);
    return [...ctx.getImageData(0, 0, canvas.width, canvas.height).data];
  });

async function gamepad(page, url) {
  await page.addInitScript(() => {
    const pad = {
      connected: true,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
    };
    Object.defineProperty(navigator, 'getGamepads', { value: () => (pad.connected ? [pad] : []) });
  });
  const hold = (buttons = [], axes = [0, 0, 0, 0]) =>
    page.evaluate(
      async ([buttons, axes]) => {
        const [pad] = navigator.getGamepads();
        pad.axes = axes;
        pad.buttons.forEach((button, i) => {
          button.pressed = buttons.includes(i);
          button.value = Number(button.pressed);
        });
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      },
      [buttons, axes]
    );
  const tap = async (id, axes) => {
    await hold([id], axes);
    await hold([], axes);
  };

  const heads = new Set();
  page.on('request', request => {
    const match = new URL(request.url()).pathname.match(/\/rider\/(head-[^/]+\.glb)$/);
    if (match) heads.add(match[1]);
  });
  await page.goto(url);
  await page.locator('[data-act=story].active').waitFor();
  await tap(13); // D-pad down
  await page.locator('[data-act=practice].active').waitFor();
  await tap(0); // A
  await state(page, 'ready');
  assert.match(await page.locator('#prompt').innerText(), /D-pad ↑/i);

  const forward = await scene(page);
  const delta = pixels => pixels.reduce((sum, value, i) => sum + Math.abs(value - forward[i]), 0) / pixels.length;
  await hold([3]); // Y
  const behind = delta(await scene(page));
  await hold();
  const released = delta(await scene(page));
  await hold([], [0, 0, 1, 0]);
  await page.waitForTimeout(300); // Turn about 45 degrees with the right stick.
  await hold();
  const turned = delta(await scene(page));
  await tap(11); // R3
  const centered = delta(await scene(page));
  assert.ok(behind > Math.max(4, 2 * released), 'Y should glance back and release to the previous view');
  assert.ok(turned > Math.max(4, 2 * centered), 'R3 should recenter after turning with the right stick');
  await state(page, 'ready');

  const walk = [0, -1, 0, 0];
  await hold([], walk);
  await advance(page, 1);
  assert.deepEqual([...heads], ['head-0.glb'], 'Only load the selected rider for Practice');
  await tap(12, walk); // D-pad up
  await advance(page, (await distance(page)) + 1);
  await page.locator('#signal').waitFor();
  await hold([6], walk); // LT
  await page.locator('#response').filter({ hasText: 'Braced' }).waitFor();
  await page.locator('#signal').waitFor({ state: 'hidden' });
  await state(page, 'walk');
  await tap(9); // Menu
  await page.locator('body[data-panel=paused]').waitFor();
  const paused = await distance(page);
  for (let i = 0; i < 3; i++) await tap(13); // Resume to Settings
  await tap(0);
  assert.equal(await page.locator('[data-act=view] b').innerText(), 'Third person');
  await tap(1); // B
  assert.equal(await distance(page), paused);
  await tap(9);
  await state(page, 'walk');
  await hold([], walk);
  await advance(page, paused + 1);
  await page.evaluate(() => {
    navigator.getGamepads()[0].connected = false;
  });
  await page.locator('body[data-panel=paused][data-device=keys]').waitFor();
  await page.keyboard.press('Escape');
  await state(page, 'walk');
  console.log('Passed standard gamepad controls, pause, resume and disconnect.');
}

async function keyboard(page, url) {
  const button = id => page.locator('[data-act=' + id + ']');
  const open = id => button(id).click();
  const keys = page.keyboard;
  const view = () => page.evaluate(() => JSON.parse(localStorage.getItem('parapet.v1')).view);
  await page.goto(url);
  await open('settings');
  await open('bob');
  await open('reduced');
  assert.ok(await button('bob').isDisabled());
  await open('reduced');
  assert.equal(await button('bob').locator('b').innerText(), 'On');
  await open('sound');
  await open('back');
  await open('story');
  await state(page, 'story');
  await checkRiderMaps(page);
  await page.locator('#heard').waitFor();
  await keys.press('v');
  assert.equal(await view(), 'third');
  await keys.press('Space');
  await state(page, 'ready');
  assert.match(await page.locator('#prompt').innerText(), /V\s+Switch view/i);
  await keys.down('w');
  await advance(page, 1);
  await keys.press('v');
  await advance(page, 2);
  await keys.down('q');
  await page.locator('#hud.unsteady #signal:not([hidden])').waitFor();
  await keys.down('e');
  await keys.press('v');
  await keys.up('q');
  await state(page, 'hang');
  await keys.up('w');
  await keys.up('e');
  await keys.press('v');
  assert.equal(await view(), 'first');
  await keys.press('Escape');
  await button('resume').waitFor();
  const grip = () => page.locator('#hud').evaluate(e => e.style.getPropertyValue('--grip'));
  const paused = await grip();
  await page.waitForTimeout(450);
  assert.equal(await grip(), paused);
  await keys.press('Escape');
  await state(page, 'hang');
  await keys.down('Space');
  await state(page, 'pull');
  await keys.press('v');
  await state(page, 'walk');
  await keys.up('Space');
  await keys.press('Escape');
  await button('resume').waitFor();
  await keys.press('r');
  await state(page, 'ready');
  assert.equal(await view(), 'third');

  // A bare forward press must fail without a catch, a shove or another input.
  await keys.down('w');
  await state(page, 'fall');
  await keys.up('w');
  assert.equal(await view(), 'third');
  await page.locator('.result h2').filter({ hasText: 'Fallen' }).waitFor();
  await keys.press('r');
  await state(page, 'ready');
  assert.equal(await distance(page), 0);
  await page.reload();
  await open('settings');
  assert.equal(await button('view').locator('b').innerText(), 'Third person');
  console.log('Passed keyboard switches, muted cues, reduced motion, grip pause, pull, fall, retry and reload.');
}

await checkBrowser([
  [keyboard, { viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' }],
  [touch, landscape],
  [gamepad, { viewport: { width: 1120, height: 700 } }]
]);
