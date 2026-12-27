import assert from 'node:assert/strict';
import { chromium } from 'playwright';

import { serve } from './serve.mjs';

export const landscape = {
  viewport: { width: 844, height: 390 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true
};
export const desktop = { viewport: { width: 1600, height: 900 } };
export const state = (page, name) => page.locator('body[data-panel=none][data-state=' + name + ']').waitFor();
export const distance = page => page.locator('#distance').evaluate(e => parseInt(e.textContent, 10));
export const advance = (page, metres) =>
  page.waitForFunction(m => parseInt(document.querySelector('#distance').textContent, 10) >= m, metres);

export async function multitouch(page) {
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

  const walk = async () => {
    await press('#stick');
    fingers.get('#stick').y -= 60;
    await send('touchMove', [...fingers.values()]);
  };
  return { press, release, tap, walk };
}

// Use a clean context for every attempt, including on the public release.
export async function checkBrowser(cases) {
  const target = process.argv[2];
  const { server, url } = target ? { url: target } : await serve();
  let browser;
  try {
    browser = await chromium.launch({ channel: 'chrome' });
    console.log('Chrome', browser.version(), url);
    for (const [test, size] of cases) {
      const page = await browser.newPage(size);
      page.setDefaultTimeout(30000);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', msg => {
        if (msg.type() === 'error') errors.push(msg.text().slice(0, 320));
      });
      page.on('response', res => {
        if (res.status() >= 400) errors.push(res.status() + ' ' + res.url());
      });
      try {
        await test(page, url);
        assert.equal(page.url(), url);
        assert.deepEqual(errors, []);
      } catch (error) {
        console.error(test.name, errors, (await page.locator('body').innerText()).slice(0, 500));
        throw error;
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser?.close();
    server?.close();
  }
}
