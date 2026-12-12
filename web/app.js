const $ = selector => document.querySelector(selector);
const assets = new URL('.', document.currentScript.src);
const themes = {
  paper:   { name: '书页留白', ink: '#352f28', source: '#6a5d4c', clock: '#5d584f', bottom: .76 },
  mist:    { name: '青山远黛', ink: '#203e38', source: '#50695f', clock: '#345a51', bottom: .71 },
  moon:    { name: '月夜松林', ink: '#fff9e9', source: '#d8e1e9', clock: '#f9f5e7', bottom: .73 },
  dusk:    { name: '橘色落日', ink: '#492f33', source: '#785048', clock: '#71413c', bottom: .69 },
  botanic: { name: '草木清笺', ink: '#283d2a', source: '#4f624b', clock: '#3d513f', bottom: .70 },
};
const quote = $('#quote'), author = $('#author'), book = $('#book');
const canvas = $('#wallpaper');
// 高分辨率画布按设备像素缩小，避免浏览器直接缩放细笔画时出现锯齿。
const preview = $('#preview');
function refreshPreview() {
  const { width, height } = preview.getBoundingClientRect();
  preview.width = Math.round(width * devicePixelRatio);
  preview.height = Math.round(height * devicePixelRatio);
  const ctx = preview.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(canvas, 0, 0, preview.width, preview.height);
}
new ResizeObserver(refreshPreview).observe(preview);
const original = $('#original');
const download = $('#download');
const examples = [
  [quote.defaultValue, author.defaultValue, book.defaultValue],
  ['采菊东篱下，\n悠然见南山。', '陶渊明', '饮酒·其五'],
  ['且将新火试新茶。\n诗酒趁年华。', '苏轼', '望江南·超然台作'],
  ['行到水穷处，\n坐看云起时。', '王维', '终南别业'],
  ['海上生明月，\n天涯共此时。', '张九龄', '望月怀远'],
];
let example = 0;
for (const [id, { name }] of Object.entries(themes)) {
  const label = document.createElement('label');
  const input = document.createElement('input');
  input.type = 'radio';
  input.name = 'theme';
  input.value = id;
  input.checked = id === 'paper';
  const image = new Image();
  image.src = new URL(`thumbs/${id}.webp`, assets);
  image.alt = '';
  const swatch = document.createElement('span');
  swatch.className = 'swatch';
  swatch.append(image);
  label.append(input, swatch, name);
  $('#themes').append(label);
}

function updateClock() {
  const now = new Date();
  $('#day').textContent = `${now.getMonth() + 1}月${now.getDate()}日 星期${'日一二三四五六'[now.getDay()]}`;
  $('#time').textContent = now.toTimeString().slice(0, 5);
  setTimeout(updateClock, 60000 - Date.now() % 60000);
}
updateClock();
$('#clock').addEventListener('change', event => { $('#overlay').hidden = !event.target.checked; });

let currentImage, rendered, timer, revision = 0, png;
const exportButtons = [download, ...document.querySelectorAll('.enlarge')];
function disableExport(disabled) {
  for (const button of exportButtons) button.disabled = disabled;
}
function showError(message) {
  $('#error').textContent = message;
  $('#error').hidden = !message;
}

// 快速连续输入或切换主题时，只允许最后一次绘制更新预览及可下载的图片。
function schedule() {
  clearTimeout(timer);
  const ticket = ++revision;
  disableExport(true);
  showError('');
  if (png) URL.revokeObjectURL(png);
  png = null;
  const length = Array.from(quote.value).length;
  $('#count').textContent = `${length} / 200`;
  $('#count').classList.toggle('invalid', length > 200);
  timer = setTimeout(() => render(ticket, length), 55);
}

async function render(ticket, length) {
  const id = $('input[name=theme]:checked').value;
  const theme = themes[id];
  const [width, height] = $('#size').value.split('x').map(Number);
  const position = Number($('input[name=position]:checked').value);
  const text = quote.value.trim();
  const source = quoteSource(author.value, book.value);
  let error = '';
  if (!text) error = '请输入书摘内容';
  else if (length > 200) error = '书摘超过 200 字，请选取较短的段落';
  else if (Array.from(source).length > 80) error = '署名过长，请缩短作者或书名';
  try {
    if (currentImage?.id !== id) {
      const image = new Image();
      image.src = new URL(`art/${id}.webp`, assets);
      currentImage = { id, image, ready: image.decode() };
    }
    const { image, ready } = currentImage;
    $('#caption').textContent = '正在准备壁纸…';
    await Promise.all([ready, !error && prepareFont(text + source)]);
    if (ticket !== revision) return;
    const fits = paintWallpaper(canvas, { image, theme, width, height, position, quote: error ? '' : text, source });
    $('.device').style.aspectRatio = `${width} / ${height}`;
    $('.screen').style.setProperty('--clock', theme.clock);
    $('#caption').textContent = `${theme.name} · ${width} × ${height} px`;
    refreshPreview();
    preview.setAttribute('aria-label', fits ? `${theme.name}，${text} ${source}` : theme.name);
    if (!fits) return showError(error || '一屏放不下，请缩短书摘、署名或减少换行');
    rendered = `${theme.name}-${width}x${height}`;
    disableExport(false);
  } catch (err) {
    if (ticket !== revision) return;
    currentImage = null;
    $('#caption').textContent = '预览加载失败';
    showError('请检查网络，重新选择样式或刷新页面');
    console.error(err);
  }
}

$('.editor').addEventListener('input', schedule);
$('#example').addEventListener('click', () => {
  example = (example + 1) % examples.length;
  [quote.value, author.value, book.value] = examples[example];
  schedule();
});

async function save(openPreview) {
  const ticket = revision;
  disableExport(true);
  showError('');
  try {
    if (!png) {
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (ticket !== revision) return;
      png = URL.createObjectURL(blob);
    }
    const link = $('#save-original');
    link.href = png;
    link.download = `书摘壁纸-${rendered}.png`;
    if (openPreview) {
      $('#full').src = png;
      original.showModal();
    } else link.click();
  } catch (err) {
    showError('图片生成失败，请尝试较小的尺寸');
    console.error(err);
  } finally {
    if (ticket === revision) disableExport(false);
  }
}
download.addEventListener('click', () => save(false));
for (const button of document.querySelectorAll('.enlarge')) {
  button.addEventListener('click', () => save(true));
}
$('#help').addEventListener('click', () => $('#guide').showModal());
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.querySelector('.close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
}
original.addEventListener('close', () => $('#full').removeAttribute('src'));
schedule();
