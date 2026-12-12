const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { once } = require('node:events');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');
const { buildWeb } = require('../scripts/build-web');
const sample = require('../examples/book-page.json');

async function openEditor(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-news-card-web-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  buildWeb(dir);
  const mime = {
    '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
    '.webp': 'image/webp', '.woff2': 'font/woff2', '.svg': 'image/svg+xml',
  };
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, 'http://localhost');
    const file = path.join(dir, url.pathname === '/' ? 'index.html' : url.pathname);
    fs.readFile(file, (error, contents) => {
      if (error) return response.writeHead(404).end();
      response.setHeader('Content-Type', mime[path.extname(file)] || 'application/octet-stream');
      response.end(contents);
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  return page;
}

// Compare small previews to wait for actual repaints, including asynchronous background loads.
async function waitForPreview(page, size, previous) {
  const result = await page.waitForFunction(({ size, previous }) => {
    const image = document.querySelector('#wallpaper');
    if (document.querySelector('#download').disabled || `${image.width}x${image.height}` !== size) return;
    const thumbnail = document.createElement('canvas');
    thumbnail.width = 80;
    thumbnail.height = 160;
    const context = thumbnail.getContext('2d');
    context.drawImage(image, 0, 0, 80, 160);
    if (!context.getImageData(40, 80, 1, 1).data[3]) return;
    const current = thumbnail.toDataURL();
    if (current !== previous) return current;
  }, { size, previous });
  return result.jsonValue();
}

async function toggle(page, selector) {
  // Custom switches and theme swatches may visually hide the native input.
  await page.locator(selector).evaluate(input => (input.labels[0] || input).click());
}

test('手机预览显示《三体》示例，五种主题、尺寸和书摘字段都能更新画面', async t => {
  const page = await openEditor(t);
  let preview = await waitForPreview(page, '1440x3120');
  assert.equal((await page.inputValue('#quote')).replaceAll('\n', ''), sample.quote);
  assert.equal(await page.inputValue('#author'), sample.author);
  assert.equal((await page.inputValue('#book')).replace(/^《(.*)》$/, '$1'), sample.book);
  assert.equal(await page.inputValue('#size'), '1440x3120');
  assert.equal(await page.inputValue('input[name=theme]:checked'), 'paper');
  assert.equal(await page.locator('input[name=theme]').count(), 5);
  await page.click('#example');
  preview = await waitForPreview(page, '1440x3120', preview);
  assert.notEqual((await page.inputValue('#quote')).replaceAll('\n', ''), sample.quote);
  const themes = new Set([preview]);
  for (const theme of ['mist', 'moon', 'dusk', 'botanic']) {
    await toggle(page, `input[name=theme][value=${theme}]`);
    preview = await waitForPreview(page, '1440x3120', preview);
    assert.equal(await page.inputValue('input[name=theme]:checked'), theme);
    themes.add(preview);
  }
  assert.equal(themes.size, 5);
  await page.selectOption('#size', '1080x1920');
  preview = await waitForPreview(page, '1080x1920');
  for (const [selector, value] of [['#quote', '行到水穷处，\n坐看云起时。'], ['#author', '王维'], ['#book', '终南别业']]) {
    await page.fill(selector, value);
    preview = await waitForPreview(page, '1080x1920', preview);
  }
  await toggle(page, 'input[name=position][value="43"]');
  await waitForPreview(page, '1080x1920', preview);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && innerWidth === 390));
});

test('空白和超长书摘阻止下载，恢复后导出原尺寸 PNG 并排除锁屏时钟', async t => {
  const page = await openEditor(t);
  await waitForPreview(page, '1440x3120');
  for (const invalid of ['   ', '一行\n'.repeat(30)]) {
    await page.fill('#quote', invalid);
    await page.locator('#download:disabled').waitFor();
    await page.locator('#error:visible').filter({ hasText: /\S/ }).waitFor();
    await page.fill('#quote', sample.quote);
    await waitForPreview(page, '1440x3120');
    await page.locator('#error:visible').filter({ hasText: /\S/ }).waitFor({ state: 'hidden' });
  }

  if (await page.isChecked('#clock')) await toggle(page, '#clock');
  await page.locator('#overlay').waitFor({ state: 'hidden' });
  const expected = await page.locator('#wallpaper').evaluate(async canvas => {
    const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await png.arrayBuffer())));
  });
  await toggle(page, '#clock');
  assert.ok(await page.isChecked('#clock'));
  await page.locator('#overlay').waitFor({ state: 'visible' });
  const pending = page.waitForEvent('download');
  await page.click('#download');
  const download = await pending;
  const png = fs.readFileSync(await download.path());
  assert.equal(png.toString('ascii', 1, 4), 'PNG');
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1440, 3120]);
  assert.deepEqual(createHash('sha256').update(png).digest(), Buffer.from(expected));
});

test('每款主题在每种预设尺寸下都能实际下载对应像素的 PNG', async t => {
  const page = await openEditor(t);
  const sizes = ['1440x3120', '1290x2796', '1179x2556', '1080x2400', '1080x1920'];
  assert.deepEqual(await page.locator('#size option').evaluateAll(list => list.map(x => x.value)), sizes);
  const themes = await page.locator('input[name=theme]').evaluateAll(list => list.map(x => x.value));
  const hashes = new Set();
  for (const theme of themes) {
    await page.check(`input[name=theme][value=${theme}]`);
    for (const size of sizes) {
      await page.selectOption('#size', size);
      await page.locator('#download:enabled').waitFor();
      const pending = page.waitForEvent('download');
      await page.click('#download');
      const file = await pending;
      const png = fs.readFileSync(await file.path());
      assert.equal(png.toString('ascii', 1, 4), 'PNG');
      assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, size, `${theme} ${size}`);
      hashes.add(createHash('sha256').update(png).digest('hex'));
      await file.delete();
    }
  }
  assert.equal(hashes.size, themes.length * sizes.length);
});
