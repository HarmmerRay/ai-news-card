const { createHash } = require('crypto');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

function prepareBookPage(data, opts) {
  if (opts.styles && (opts.styles.length !== 1 || opts.styles[0] !== 'book-page')) {
    throw new Error('书摘请单独使用 --styles book-page，或省略 --styles');
  }

  const quote = data?.quote ?? (opts.styles?.[0] === 'book-page' ? data?.summary : undefined);
  if (typeof quote !== 'string' || !quote.trim()) {
    throw new Error('请用 --quote 或 JSON 的 quote 字段提供书摘原文');
  }
  const author = opts.author ?? data.author ?? '';
  const book = opts.book ?? data.book ?? '';
  if (typeof author !== 'string' || typeof book !== 'string') {
    throw new Error('作者和书名应为文本');
  }
  const title = book.trim().replace(/^《(.*)》$/u, '$1').trim();
  const source = [author.trim(), title && `《${title}》`].filter(Boolean).join(' ·');

  const size = opts.size ?? data.size ?? '1440x3120';
  const match = typeof size === 'string' && /^(\d+)[xX×](\d+)$/.exec(size);
  if (!match) throw new Error('请用 宽x高 指定壁纸像素尺寸，例如 1440x3120');
  const width = Number(match[1]);
  const height = Number(match[2]);
  if (width < 1 || height <= width || height > 8192) {
    throw new Error('壁纸需要竖屏尺寸，高度应大于宽度且不超过 8192 像素');
  }

  const rawPosition = opts.position ?? data.position ?? 55;
  const position = typeof rawPosition === 'string' && rawPosition.trim() ? Number(rawPosition) : rawPosition;
  if (!Number.isFinite(position) || position < 0 || position > 100) {
    throw new Error('书摘位置应为 0 到 100 之间的百分比，例如 --position 55');
  }
  return { quote: quote.trim().replace(/\r\n?|[\u2028\u2029]/g, '\n'), source, width, height, position };
}

// 在 Chromium 里按最终字体和实际画布排版，所有书摘内容都作为纯文本插入。
async function layoutBookPage({ quote, source, position }) {
  const excerpt = document.querySelector('main');
  const text = document.querySelector('blockquote');
  document.querySelector('cite').textContent = source;
  const words = new Intl.Segmenter('zh-CN', { granularity: 'word' });

  // 手动分行优先。短分句尽量整句放置，长分句允许在词间折行。
  for (const line of quote.split('\n')) {
    const row = document.createElement('div');
    row.className = 'line';
    text.append(row);
    const clauses = line.match(/[^，：。；？！]*[，：。；？！]+[”’）】》」』]*|.+$/gu) || [];
    for (const clause of clauses) {
      const part = document.createElement('span');
      part.className = 'clause';
      row.append(part);
      let group = '';
      for (const { segment, isWordLike } of words.segment(clause)) {
        group += segment;
        // 让常用连接词和后面的词一起排，避免一行以“不是”等结束。
        if (/^(?:不是|是|与|和|却|但|而|把|被|让|从|对|在)$/u.test(segment)) continue;
        if (isWordLike && group.length > 1 && group.length <= 6) {
          const word = document.createElement('span');
          word.className = 'word';
          word.textContent = group;
          part.append(word);
        } else {
          part.append(group);
        }
        group = '';
      }
      part.append(group);
    }
  }

  await document.fonts.ready;
  const top = innerHeight * .34;
  const bottom = innerHeight * .76;
  for (let size = 86; size >= 46; size -= 2) {
    excerpt.style.fontSize = `${size / 10}vw`;
    const half = excerpt.getBoundingClientRect().height / 2;
    if (half * 2 > bottom - top || excerpt.scrollWidth > excerpt.clientWidth) continue;
    const center = Math.max(top + half, Math.min(innerHeight * position / 100, bottom - half));
    excerpt.style.top = `${center}px`;
    return true;
  }
  return false;
}

async function generateBookPage(browser, wallpaper, outputDir) {
  const { width, height } = wallpaper;
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const template = path.join(__dirname, '..', 'templates', 'book-page.html');
  await page.goto(pathToFileURL(template).href);
  const font = require.resolve('@fontsource-variable/noto-serif-sc');
  await page.addStyleTag({ url: pathToFileURL(font).href });
  if (!await page.evaluate(layoutBookPage, wallpaper)) {
    throw new Error('书摘和出处超出一屏，请选取较短的原文或减少手动换行');
  }

  // 同日可保存多条书摘，相同输入重复生成时复用文件名。
  const id = createHash('sha256').update(JSON.stringify(wallpaper)).digest('hex').slice(0, 12);
  const file = path.join(outputDir, `book-page-${id}.png`);
  fs.mkdirSync(outputDir, { recursive: true });
  await page.screenshot({ path: file, type: 'png' });
  return file;
}

module.exports = { prepareBookPage, generateBookPage };
