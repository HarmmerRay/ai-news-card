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
const ratio = $('#ratio');
const ratios = [
  ['9:19.5', '常规手机'], ['9:20', '修长手机'], ['10:16', '阔屏手机', 'broad'],
  ['9:21', '折叠手机外屏'], ['9:10', '折叠手机展开', 'wide'],
  ['12.8:9', '阔折叠 / 三折叠展开', 'landscape'],
].map(([value, name, layout = '']) => {
  const [w, h] = value.split(':').map(Number);
  return { value, name, aspect: w / h, layout };
});
const qualityShortEdges = { '1K': 1080, '2K': 1440, '4K': 2160, '8K': 4320 };
let manualRatio = false;

function updateRecommendation() {
  // 保留浏览器报告的屏幕方向，窗口大小、工具栏和软键盘不参与计算。
  const { width, height } = window.screen;
  const aspect = width > 0 && height > 0 ? width / height : ratios[0].aspect;
  const distance = item => Math.abs(item.aspect - aspect);
  const best = ratios.reduce((a, b) => distance(b) < distance(a) ? b : a);
  if (ratio.options[0]?.value === best.value) return;
  const previous = ratio.value;
  const ordered = [best, ...ratios.filter(item => item !== best)];
  ratio.replaceChildren(...ordered.map(item => new Option(
    `${item.name}　${item.value.replace(':', ' ∶ ')}${item === best ? '（推荐）' : ''}`, item.value
  )));
  ratio.value = manualRatio ? previous : best.value;
  if (ratio.value !== previous) schedule();
}

function outputSize() {
  const quality = $('input[name=quality]:checked').value;
  const edge = qualityShortEdges[quality];
  const { aspect, layout } = ratios.find(item => item.value === ratio.value);
  const width = aspect > 1 ? Math.round(edge * aspect) : edge;
  const height = aspect > 1 ? edge : Math.round(edge / aspect);
  return { width, height, layout, quality };
}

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
const downloadLabel = download.querySelector('span');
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
  downloadLabel.textContent = '下载壁纸';
  showError('');
  if (png) URL.revokeObjectURL(png);
  png = null;
  const length = Array.from(quote.value).length;
  $('#count').textContent = `${length} / 200`;
  $('#count').classList.toggle('invalid', length > 200);
  const size = outputSize();
  $('#dimensions').textContent = `${size.width} × ${size.height} px`;
  timer = setTimeout(() => render(ticket, length, size), 55);
}

async function render(ticket, length, size) {
  const { width, height, layout, quality } = size;
  const id = $('input[name=theme]:checked').value;
  const theme = themes[id];
  const variant = layout || (quality === '4K' || quality === '8K' ? 'hd' : '');
  const background = variant ? `${id}-${variant}` : id;
  const position = Number($('input[name=position]:checked').value);
  const text = quote.value.trim();
  const source = quoteSource(author.value, book.value);
  let error = '';
  if (!text) error = '请输入书摘内容';
  else if (length > 200) error = '书摘超过 200 字，请选取较短的段落';
  else if (Array.from(source).length > 80) error = '署名过长，请缩短作者或书名';
  try {
    if (currentImage?.id !== background) {
      const image = new Image();
      image.src = new URL(`art/${background}.webp`, assets);
      currentImage = { id: background, image, ready: image.decode() };
    }
    const { image, ready } = currentImage;
    $('#caption').textContent = '正在准备壁纸…';
    await Promise.all([ready, !error && prepareFont(text + source)]);
    if (ticket !== revision) return;
    // 8K 只在导出时加载大图。预览与导出共用按最终像素计算的排版。
    const scale = quality === '8K' ? .5 : 1;
    if (canvas.width !== width * scale) canvas.width = width * scale;
    if (canvas.height !== height * scale) canvas.height = height * scale;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    const typeset = !error && layoutText(ctx, { theme, width, height, position, quote: text, source });
    rendered = { ...size, theme, background, typeset };
    paintWallpaper(ctx, image, rendered);
    const device = $('.device');
    device.style.setProperty('--aspect', width / height);
    device.dataset.layout = layout;
    $('.screen').style.setProperty('--clock', theme.clock);
    $('#caption').textContent = `${theme.name} · ${width} × ${height} px`;
    refreshPreview();
    preview.setAttribute('aria-label', typeset ? `${theme.name}，${text} ${source}` : theme.name);
    if (!typeset) return showError(error || '一屏放不下，请缩短书摘、署名或减少换行');
    disableExport(false);
  } catch (err) {
    if (ticket !== revision) return;
    currentImage = null;
    $('#caption').textContent = '预览加载失败';
    showError('请检查网络，重新选择样式或刷新页面');
    console.error(err);
  }
}

ratio.addEventListener('input', () => { manualRatio = true; });
$('.editor').addEventListener('input', schedule);
$('#example').addEventListener('click', () => {
  example = (example + 1) % examples.length;
  [quote.value, author.value, book.value] = examples[example];
  schedule();
});

async function exportPNG(wallpaper, ticket) {
  if (wallpaper.quality !== '8K') return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  downloadLabel.textContent = '正在生成 8K…';
  const image = new Image();
  image.src = new URL(`art/${wallpaper.background}-8k.webp`, assets);
  await image.decode();
  if (ticket !== revision) return;
  return encodeLargePNG(wallpaper.width, wallpaper.height, (ctx, progress) => {
    if (ticket !== revision) throw new DOMException('已取消导出', 'AbortError');
    paintWallpaper(ctx, image, wallpaper);
    downloadLabel.textContent = `生成中 ${progress}%`;
  });
}

async function save(openPreview) {
  const ticket = revision;
  disableExport(true);
  showError('');
  try {
    if (!png) {
      const blob = await exportPNG(rendered, ticket);
      if (ticket !== revision) return;
      if (!blob?.size) throw new Error('未生成 PNG');
      png = URL.createObjectURL(blob);
    }
    const link = $('#save-original');
    link.href = png;
    link.download = `书摘壁纸-${rendered.theme.name}-${rendered.width}x${rendered.height}.png`;
    if (openPreview) {
      $('#full').src = png;
      original.showModal();
    } else link.click();
  } catch (err) {
    if (ticket !== revision) return;
    showError('图片生成失败，请尝试较小的尺寸');
    console.error(err);
  } finally {
    if (ticket === revision) {
      downloadLabel.textContent = '下载壁纸';
      disableExport(false);
    }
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
window.addEventListener('resize', updateRecommendation);
window.addEventListener('pageshow', updateRecommendation);
window.screen.orientation?.addEventListener('change', updateRecommendation);
updateRecommendation();
