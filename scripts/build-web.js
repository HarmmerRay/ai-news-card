const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

// 只有公开文件进入产物。所有资源使用同一版本的相对路径，支持子目录部署。
function buildWeb(output = path.resolve(__dirname, '../dist')) {
  const web = path.resolve(__dirname, '../web');
  const font = path.dirname(require.resolve('@fontsource-variable/noto-serif-sc'));
  const files = new Map();
  const hash = createHash('sha256');
  function add(name, source = path.join(web, name)) {
    const data = fs.readFileSync(source);
    files.set(name, data);
    hash.update(name).update(data);
  }
  for (const file of ['app.js', 'wallpaper.js', 'png.js', 'style.css', 'mark.svg']) add(file);
  add('quote-text.js', path.join(__dirname, 'quote-text.js'));
  for (const dir of ['art', 'thumbs']) {
    for (const file of fs.readdirSync(path.join(web, dir)).sort()) {
      if (file.endsWith('.webp')) add(`${dir}/${file}`);
    }
  }
  for (const file of ['index.css', 'LICENSE']) add(`font/${file}`, path.join(font, file));
  for (const file of fs.readdirSync(path.join(font, 'files')).sort()) {
    if (file.endsWith('.woff2')) add(`font/files/${file}`, path.join(font, 'files', file));
  }
  const template = fs.readFileSync(path.join(web, 'index.html'), 'utf8');
  const assets = `assets/${hash.update(template).digest('hex').slice(0, 16)}`;
  for (const [name, data] of files) {
    const target = path.join(output, assets, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data);
  }
  fs.writeFileSync(path.join(output, 'index.html'), template.replaceAll('__ASSETS__', assets));
  return assets;
}

if (require.main === module) console.log(`已构建 dist/${buildWeb()}`);
module.exports = { buildWeb };
