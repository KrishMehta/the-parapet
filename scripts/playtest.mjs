import assert from 'node:assert/strict';

import { checkBrowser, desktop, landscape, multitouch, state } from './browser.mjs';

async function observe(page) {
  // Measure only play. Menu, introduction, loading and arrival frames are excluded.
  await page.addInitScript(() => {
    let previous;
    window.intervals = [];
    function frame(now) {
      const data = document.body?.dataset;
      if (data?.state === 'walk' && data.panel === 'none') {
        if (previous) window.intervals.push(now - previous);
        previous = now;
      } else previous = undefined;
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
}

async function performanceReport(page) {
  const { times, size, gpu } = await page.evaluate(() => {
    const canvas = document.querySelector('#vista');
    const gl = canvas.getContext('webgl2');
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      times: window.intervals,
      size: [canvas.width, canvas.height],
      gpu: debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
    };
  });
  assert.ok(times.length > 100);
  times.sort((a, b) => a - b);
  const p = q => Number(times[Math.floor(times.length * q)].toFixed(2));
  const fps = (times.length * 1000) / times.reduce((sum, n) => sum + n, 0);
  return {
    size,
    gpu,
    frames: times.length,
    fps: Number(fps.toFixed(2)),
    p95ms: p(0.95),
    p99ms: p(0.99),
    over50ms: times.filter(t => t > 50).length
  };
}

async function cross(page, url, view, mode, mobile = false) {
  await observe(page);
  await page.goto(url);
  const action = id => {
    const button = page.locator('[data-act=' + id + ']');
    return mobile ? button.tap() : button.click();
  };
  if (mobile) {
    await action('riders');
    await action('pick-2');
    await action('select');
    await page.locator('.identity b').filter({ hasText: 'Ridoc' }).waitFor();
  }
  await action(mode);
  if (mode === 'story') {
    await state(page, 'story');
    await page.keyboard.press('Space');
  }
  await state(page, 'ready');
  const keys = page.keyboard;
  const touch = mobile && (await multitouch(page));
  if (view === 'third') {
    if (touch) await touch.tap('#t-view');
    else await keys.press('v');
  }
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('parapet.v1') || '{}'));
  assert.equal((await saved()).view ?? 'first', view);
  if (touch) {
    await touch.tap('#t-dash');
    await touch.walk();
  } else {
    await keys.down('Shift');
    await keys.down('w');
  }
  await state(page, 'walk');
  let braced = false,
    gusts = 0;
  const start = Date.now();
  for (;;) {
    // Read exactly what a player sees. No game internals, clock manipulation or coordinate edits.
    const [phase, signal] = await page.evaluate(() => [
      document.body.dataset.state,
      !document.querySelector('#signal').hidden
    ]);
    if (phase === 'arrival') break;
    assert.equal(phase, 'walk');
    assert.ok(Date.now() - start < 105000, 'Timed out crossing');
    if (signal !== braced) {
      if (touch) await (signal ? touch.press('#t-brace') : touch.release('#t-brace'));
      else await (signal ? keys.down('f') : keys.up('f'));
      if (signal) gusts++;
      braced = signal;
    }
    await page.waitForTimeout(62);
  }
  if (touch) {
    if (braced) await touch.release('#t-brace');
    await touch.release('#stick');
    await page.locator('#skip').tap();
  } else {
    await keys.up('w');
    await keys.up('Shift');
    await keys.up('f');
    await keys.press('Space');
  }
  await page.locator('body[data-panel=result]').waitFor();
  assert.match(await page.locator('#screen').innerText(), /Flawless crossing/i);
  const result = await page.locator('.record').evaluate(e => e.firstChild.textContent);
  console.log(JSON.stringify({ mode, view, mobile, gusts, result, ...(await performanceReport(page)) }));
  if (mode === 'trial') {
    const best = (await saved()).best;
    assert.ok(best > 0 && best < 65);
    assert.match(await page.locator('.record small').innerText(), /new personal best/i);
    await page.reload();
    await page.locator('.best').filter({ hasText: result }).waitFor();
    assert.equal((await saved()).best, best);
    assert.equal((await saved()).view, view);
    assert.equal((await saved()).rider, 2);
    console.log('Time Trial best, rider and camera survived a reload.');
  }
}

await checkBrowser([
  [(page, url) => cross(page, url, 'first', 'story'), desktop],
  [(page, url) => cross(page, url, 'third', 'story'), desktop],
  [(page, url) => cross(page, url, 'third', 'trial', true), landscape]
]);
