const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { prepareBookPage } = require('../scripts/book-page');
const sample = require('../examples/book-page.json');

function outputDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-news-card-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function run(dir, args, data, expectedStatus = 0) {
  const result = spawnSync(process.execPath, ['scripts/generate.js', '-o', dir, ...args], {
    cwd: path.join(__dirname, '..'), encoding: 'utf8', input: JSON.stringify(data),
  });
  assert.equal(result.status, expectedStatus, result.stderr || result.stdout);
  return result.stderr;
}

function readPNG(dir, file, width, height) {
  const png = fs.readFileSync(path.join(dir, file));
  assert.equal(png.toString('ascii', 1, 4), 'PNG');
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [width, height]);
  return png;
}

test('书摘保留手动换行，署名可省略，书名号只加一次', () => {
  const plain = prepareBookPage({ quote: '甲\r\n乙\u2028丙\u2029丁' }, {});
  assert.deepEqual(plain, { quote: '甲\n乙\n丙\n丁', source: '', width: 1440, height: 3120, position: 55 });
  assert.equal(prepareBookPage(sample, { book: '《三体》' }).source, '刘慈欣 ·《三体》');
  assert.equal(prepareBookPage({ quote: '一', book: '三体' }, {}).source, '《三体》');
  assert.equal(prepareBookPage({ quote: '一', author: '刘慈欣' }, {}).source, '刘慈欣');
});

test('拒绝横屏、无效位置以及混用新闻与书摘主题', () => {
  for (const size of ['1920x1080', '0x1080', '900x9000', ['390x844']]) {
    assert.throws(() => prepareBookPage({ ...sample, size }, {}), /尺寸/);
  }
  for (const position of [false, ' ', -1, 101, 'abc']) {
    assert.throws(() => prepareBookPage({ ...sample, position }, {}), /位置/);
  }
  assert.throws(() => prepareBookPage(sample, { styles: ['douyin', 'book-page'] }), /单独/);
});

test('命令行和 JSON 文件生成相同壁纸，自动断行与指定三行一致', t => {
  const dir = outputDir(t);
  run(dir, ['-i', 'examples/book-page.json']);
  const [file] = fs.readdirSync(dir);
  assert.match(file, /^book-page-[a-f0-9]{12}\.png$/);
  const automatic = readPNG(dir, file, 1440, 3120);

  run(dir, ['--quote', sample.quote, '--author', sample.author, '--book', '《三体》']);
  assert.deepEqual(fs.readdirSync(dir), [file]);
  assert.ok(automatic.equals(fs.readFileSync(path.join(dir, file))));

  run(dir, [], { ...sample, quote: '弱小和无知\n不是生存的障碍，\n傲慢才是。' });
  const others = fs.readdirSync(dir).filter(name => name !== file);
  assert.equal(others.length, 1);
  assert.ok(automatic.equals(fs.readFileSync(path.join(dir, others[0]))));
});

test('兼容 --styles book-page 和自定义尺寸，调整位置可保留两张图片', t => {
  const dir = outputDir(t);
  run(dir, ['--styles', 'book-page', '--summary', '读书。', '--size', '390x844', '--position', '0']);
  run(dir, ['--position', '100'], { quote: '读书。', size: '390×844', position: 0 });
  const files = fs.readdirSync(dir);
  assert.equal(files.length, 2);
  const [upper, lower] = files.map(file => readPNG(dir, file, 390, 844));
  assert.ok(!upper.equals(lower));
});

test('缺少原文或无法完整显示时不写入图片', t => {
  const dir = outputDir(t);
  assert.match(run(dir, [], { book: '三体' }, 1), /quote/);
  assert.match(run(dir, ['--quote', '   '], undefined, 1), /原文/);
  assert.match(run(dir, [], { quote: sample.quote.repeat(30) }, 1), /超出一屏/);
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('新闻数组摘要、额外作者信息和空点评仍走新闻渲染流程', t => {
  const dir = outputDir(t);
  run(dir, ['--styles', 'douyin'], { summary: ['消息', '。'], author: '作者', critique: null });
  assert.deepEqual(fs.readdirSync(dir).sort(), ['douyin-1.png', 'douyin-2-critique.png']);
  readPNG(dir, 'douyin-1.png', 2160, 2880);
});
