import assert from 'node:assert/strict';
import { chromium } from 'playwright';

import { serve } from './serve.mjs';

const state = (page, name) => page.locator('body[data-panel=none][data-state=' + name + ']').waitFor();
const distance = page => page.locator('#distance').evaluate(e => parseInt(e.textContent, 10));
const advance = (page, metres) =>
  page.waitForFunction(m => parseInt(document.querySelector('#distance').textContent, 10) >= m, metres);

async function touch(page, url) {
  const session = await page.context().newCDPSession(page);
  const fingers = new Map();
  let id = 0;
  const send = (type, touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
  const press = async selector => {
    const box = await page.locator(selector).boundingBox();
    assert.ok(box, selector + ' should be visible');
    fingers.set(selector, { id: ++id, x: box.x + box.width / 2, y: box.y + box.height / 2 });
    await send('touchStart', [...fingers.values()]);
  };
  const release = async selector => {
    // An empty touchEnd lifts every contact, including the joystick.
    await send('touchEnd', fingers.size === 1 ? [] : [fingers.get(selector)]);
    fingers.delete(selector);
  };
  const tap = async selector => {
    await press(selector);
    await release(selector);
  };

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
  await page.locator('#skip').tap();
  await state(page, 'ready');
  assert.match(await page.locator('#prompt').innerText(), /Camera/i);

  await press('#stick');
  fingers.get('#stick').y -= 60;
  await send('touchMove', [...fingers.values()]);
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

const { server, url } = await serve();
let browser;
try {
  browser = await chromium.launch({ channel: 'chrome' });
  const errors = [];
  for (const test of [touch, gamepad]) {
    const page = await browser.newPage(
      test === touch
        ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
        : { viewport: { width: 1120, height: 700 } }
    );
    page.setDefaultTimeout(15000);
    page.on('pageerror', error => errors.push(error.message));
    page.on('response', res => {
      if (res.status() >= 400) errors.push(res.status() + ' ' + res.url());
    });
    await test(page, url);
    await page.close();
    assert.deepEqual(errors, []);
  }
} finally {
  await browser?.close();
  server.close();
}
