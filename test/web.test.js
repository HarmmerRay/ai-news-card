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

const ratios = ['9:19.5', '9:20', '10:16', '9:21', '9:10', '12.8:9'];
const qualities = ['1K', '2K', '4K', '8K'];
const mobile = { viewport: { width: 390, height: 844 }, isMobile: true };

async function openEditor(t, device = mobile) {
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
  const page = await browser.newPage(device);
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  return page;
}

// Compare small previews to wait for actual repaints, including asynchronous background loads.
async function waitForPreview(page, size, previous) {
  const result = await page.waitForFunction(({ size, previous }) => {
    const image = document.querySelector('#wallpaper');
    if (document.querySelector('#download').disabled) return;
    if (document.querySelector('#dimensions').textContent !== `${size.replace('x', ' × ')} px`) return;
    const [width, height] = size.split('x').map(Number);
    // 8K uses a smaller working canvas and exports at full resolution in tiles.
    if (Math.min(width, height) === 4320) {
      if (!image.width || !image.height || image.width * height !== image.height * width) return;
    } else if (image.width !== width || image.height !== height) return;
    const preview = document.querySelector('#preview');
    if (!preview.width || !preview.height) return;
    const thumbnail = document.createElement('canvas');
    thumbnail.width = 80;
    thumbnail.height = 160;
    const context = thumbnail.getContext('2d');
    context.drawImage(preview, 0, 0, 80, 160);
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

async function assertRecommendation(page, recommended, selected = recommended) {
  await page.waitForFunction(first => document.querySelector('#ratio option')?.value === first, recommended);
  const options = await page.locator('select#ratio option').evaluateAll(list =>
    list.map(option => ({ value: option.value, label: option.label })));
  assert.deepEqual(options.map(option => option.value), [recommended, ...ratios.filter(ratio => ratio !== recommended)]);
  for (const { value, label } of options) {
    assert.ok(label.replace(/\s/g, '').replace('∶', ':').includes(value), label);
    const name = label.replace('（推荐）', '');
    assert.match(name, /\p{Script=Han}/u, label);
    if (value === '12.8:9') assert.match(name, /阔折叠\s*\/\s*三折叠展开/u);
    assert.ok(!name.includes('推荐'), label);
    assert.equal(label.includes('（推荐）'), value === recommended, label);
  }
  assert.equal(await page.inputValue('#ratio'), selected);
}

async function downloadPNG(page, size) {
  const pending = page.waitForEvent('download', { timeout: 60000 });
  await page.click('#download');
  await page.waitForFunction(() => !document.querySelector('#download').disabled, null, { timeout: 60000 });
  const file = await pending;
  assert.ok(file.suggestedFilename().endsWith(`-${size}.png`));
  const png = fs.readFileSync(await file.path());
  await file.delete();
  assert.deepEqual(png.subarray(0, 8), Buffer.from('89504e470d0a1a0a', 'hex'));
  assert.equal(png.toString('ascii', png.length - 8, png.length - 4), 'IEND');
  assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, size);
  return createHash('sha256').update(png).digest();
}

test('窄屏导航能容纳共享账号，切换身份不会打断壁纸编辑', async t => {
  const page = await openEditor(t);
  // 独立静态站没有账号服务。用组件约定的最大宽度验证页眉布局。
  await page.route('**/dinner-wheel/account.js', route => route.fulfill({
    contentType: 'text/javascript',
    body: `customElements.define('goyuyi-account', class extends HTMLElement {
      connectedCallback() {
        const button = document.createElement('button');
        button.style.cssText = 'width: 80px; height: 40px; font-size: 14px';
        button.textContent = '去登录';
        button.onclick = () => {
          button.style.width = 'calc(62px + var(--account-name-width, 9em))';
          button.textContent = '示例账号';
        };
        this.attachShadow({mode: 'open'}).append(button);
      }
    });`,
  }));
  await page.reload();
  await page.fill('#quote', '保留这段书摘');
  await page.getByRole('button', { name: '去登录' }).click();
  for (const width of [320, 375, 390, 480, 768, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    const fits = await page.locator('.bar').evaluate(bar => {
      const { left, right } = bar.getBoundingClientRect();
      const boxes = [...bar.querySelectorAll('h1, a, button, goyuyi-account')].map(el => el.getBoundingClientRect());
      return boxes.every((box, i) => box.width > 0 && box.left >= (boxes[i - 1]?.right ?? left) && box.right <= right);
    });
    assert.ok(fits, `页眉在 ${width}px 的屏幕上挤压或溢出`);
  }
  await page.setViewportSize({ width: 320, height: 640 });
  assert.ok(await page.getByRole('link', { name: '产品导航' }).isVisible());
  await page.getByRole('button', { name: '使用帮助' }).click();
  assert.ok(await page.isVisible('#guide'));
  assert.equal(await page.inputValue('#quote'), '保留这段书摘');
});

test('手机预览显示《三体》示例，五种主题、比例、画质和书摘字段都能更新画面', async t => {
  const page = await openEditor(t);
  let preview = await waitForPreview(page, '1440x3120');
  assert.equal((await page.inputValue('#quote')).replaceAll('\n', ''), sample.quote);
  assert.equal(await page.inputValue('#author'), sample.author);
  assert.equal((await page.inputValue('#book')).replace(/^《(.*)》$/, '$1'), sample.book);
  await assertRecommendation(page, '9:19.5');
  const quality = page.locator('input[type=radio][name=quality]');
  assert.deepEqual(await quality.evaluateAll(list => list.map(input => input.value)), qualities);
  assert.equal(await page.inputValue('input[name=quality]:checked'), '2K');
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
  await page.selectOption('#ratio', '9:20');
  await toggle(page, 'input[name=quality][value="1K"]');
  preview = await waitForPreview(page, '1080x2400');
  for (const [selector, value] of [['#quote', '行到水穷处，\n坐看云起时。'], ['#author', '王维'], ['#book', '终南别业']]) {
    await page.fill(selector, value);
    preview = await waitForPreview(page, '1080x2400', preview);
  }
  await toggle(page, 'input[name=position][value="43"]');
  await waitForPreview(page, '1080x2400', preview);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && innerWidth === 390));
});

test('按屏幕实际宽高顺序推荐比例，旋转后更新推荐并保留手动选择', async t => {
  // 浏览器窗口是竖向的，屏幕是横向的。推荐使用屏幕的宽和高。
  const page = await openEditor(t, { viewport: { width: 600, height: 960 }, screen: { width: 1920, height: 1080 } });
  await assertRecommendation(page, '12.8:9');
  await waitForPreview(page, '2048x1440');
  await page.setViewportSize({ width: 1000, height: 1600 });
  await assertRecommendation(page, '10:16');
  await waitForPreview(page, '1440x2304');
  await page.setViewportSize({ width: 1600, height: 1000 });
  await assertRecommendation(page, '12.8:9');
  await waitForPreview(page, '2048x1440');
  await page.setViewportSize({ width: 936, height: 1010 });
  await assertRecommendation(page, '9:10');
  await waitForPreview(page, '1440x1600');
  await page.setViewportSize({ width: 400, height: 890 });
  await assertRecommendation(page, '9:20');
  await waitForPreview(page, '1440x3200');
  await page.setViewportSize({ width: 400, height: 940 });
  await assertRecommendation(page, '9:21');
  await waitForPreview(page, '1440x3360');

  await page.selectOption('#ratio', '9:19.5');
  await waitForPreview(page, '1440x3120');
  await page.setViewportSize({ width: 940, height: 400 });
  await assertRecommendation(page, '12.8:9', '9:19.5');
  await waitForPreview(page, '1440x3120');
  await page.selectOption('#ratio', '12.8:9');
  await page.setViewportSize({ width: 390, height: 844 });
  await assertRecommendation(page, '9:19.5', '12.8:9');
  await waitForPreview(page, '2048x1440');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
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
  assert.deepEqual(await downloadPNG(page, '1440x3120'), Buffer.from(expected));
});

test('8K 按需加载背景，生成时切换画质会取消旧图', async t => {
  const page = await openEditor(t);
  const largeImages = [];
  page.on('request', request => {
    if (request.url().endsWith('-8k.webp')) largeImages.push(request.url());
  });
  await page.selectOption('#ratio', '12.8:9');
  await page.check('input[name=quality][value="8K"]');
  await waitForPreview(page, '6144x4320');
  assert.equal(largeImages.length, 0);
  await page.click('#expand-view');
  await page.waitForFunction(() => document.querySelector('#download').textContent.includes('%'));
  assert.equal(largeImages.length, 1);
  await page.check('input[name=quality][value="1K"]');
  await waitForPreview(page, '1536x1080');
  assert.equal(await page.isVisible('#original'), false);
  assert.equal(await page.textContent('#download'), '下载壁纸');
  await page.click('#expand-view');
  await page.waitForFunction(() => document.querySelector('#full').naturalWidth === 1536);
  assert.equal(await page.locator('#full').evaluate(img => img.naturalHeight), 1080);
});

test('分条生成的 PNG 可完整解码，跨条带像素和最后一行均正确', async t => {
  const page = await openEditor(t);
  const output = await page.evaluate(async () => {
    const blob = await encodeLargePNG(7, 301, ctx => {
      ctx.fillStyle = '#184624';
      ctx.fillRect(0, 0, 7, 301);
      ctx.fillStyle = '#ffe135';
      ctx.fillRect(3, 118, 2, 144);
    });
    const image = await createImageBitmap(blob);
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.canvas.width = image.width;
    ctx.canvas.height = image.height;
    ctx.drawImage(image, 0, 0);
    const pixel = (x, y) => [...ctx.getImageData(x, y, 1, 1).data];
    return [image.width, image.height, pixel(0, 0), pixel(3, 127), pixel(4, 128), pixel(5, 256), pixel(3, 300)];
  });
  const green = [24, 70, 36, 255], yellow = [255, 225, 53, 255];
  assert.deepEqual(output, [7, 301, green, yellow, yellow, green, green]);
});

test('五个主题逐一导出六种比例的 PNG，每种比例覆盖四档画质', async t => {
  const page = await openEditor(t);
  const themes = await page.locator('input[name=theme]').evaluateAll(list => list.map(input => input.value));
  assert.equal(themes.length, 5);
  const shortEdges = [1080, 1440, 2160, 4320];
  const sizes = new Set();
  const hashes = new Set();
  // Rotate qualities across themes to cover all 24 sizes in 30 exports.
  for (const [i, theme] of themes.entries()) {
    await page.check(`input[name=theme][value=${theme}]`);
    for (const [j, ratio] of ratios.entries()) {
      const index = (i + j) % qualities.length;
      const [w, h] = ratio.split(':').map(Number);
      const scale = shortEdges[index] / Math.min(w, h);
      const size = `${Math.round(w * scale)}x${Math.round(h * scale)}`;
      await page.selectOption('#ratio', ratio);
      await page.check(`input[name=quality][value="${qualities[index]}"]`);
      await waitForPreview(page, size);
      const hash = await downloadPNG(page, size);
      sizes.add(size);
      hashes.add(hash.toString('hex'));
    }
  }
  assert.equal(sizes.size, ratios.length * qualities.length);
  assert.ok(sizes.has('4320x10080'));
  assert.ok(sizes.has('6144x4320'));
  assert.equal(hashes.size, themes.length * ratios.length);
});
