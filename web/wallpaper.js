// 与命令行版共用断句与署名格式。所有度量和绘制均使用导出像素。
const wallpaperFont = '"Songti SC", "Noto Serif SC Variable", "Noto Serif CJK SC", SimSun, serif';
const installedSerif = new FontFace('Local Song', 'local("Songti SC"), local("STSongti-SC-Regular")')
  .load().then(() => true, () => false);

async function prepareFont(text) {
  if (await installedSerif) return;
  // 按需载入本地托管的中文分片。缺少个别字体文件时可用设备字体完成绘制。
  await document.fonts.load('500 90px "Noto Serif SC Variable"', text).catch(() => {});
}

function setFont(ctx, size, source = false) {
  ctx.font = `${source ? 400 : 500} ${size}px ${wallpaperFont}`;
  ctx.letterSpacing = `${size * (source ? .07 : .025)}px`;
}

// 按词换行，优先保持短分句完整。长分句在所需的最少行数内尽量均衡。
function wrapText(ctx, paragraphs, limit) {
  const width = text => ctx.measureText(text).width;
  const result = [];
  for (const clauses of paragraphs) {
    let row = '';
    for (const clause of clauses) {
      const text = clause.join('');
      if (width(row + text) <= limit) {
        row += text;
        continue;
      }
      if (row) result.push(row);
      row = '';
      // 超长英文单词可在字符间断开。闭合标点和前面的词一起排。
      const groups = [];
      for (const word of clause) {
        const previous = groups.at(-1);
        if (previous && (/^[，。！？、；：）》】”’」』,.!?;:)]$/u.test(word) || /[（《【“‘「『(]$/u.test(previous)) && width(previous + word) <= limit) {
          groups[groups.length - 1] += word;
        } else if (width(word) > limit) groups.push(...word);
        else groups.push(word);
      }
      // 从后向前求每个词开头的最小余白平方和。
      const costs = Array(groups.length + 1).fill(Infinity);
      const ends = [];
      costs[groups.length] = 0;
      for (let i = groups.length - 1; i >= 0; i--) {
        let part = '';
        for (let j = i; j < groups.length; j++) {
          part += groups[j];
          const space = limit - width(part);
          if (space < 0) break;
          const cost = space ** 2 + costs[j + 1];
          if (cost < costs[i]) {
            costs[i] = cost;
            ends[i] = j + 1;
          }
        }
      }
      for (let i = 0; i < groups.length; i = ends[i]) {
        if (!ends[i]) return null;
        row = groups.slice(i, ends[i]).join('');
        if (ends[i] < groups.length) result.push(row);
      }
    }
    result.push(row);
  }
  return result;
}

function layoutText(ctx, { theme, quote, source, width, height, position }) {
  // 阔屏和展开屏拥有更多横向空间，按短边和可用高度共同约束字体。
  const unit = Math.min(width, height * (width > height ? .74 : .57));
  const top = height * .34, bottom = height * theme.bottom;
  const lines = quoteLines(quote);
  const attribution = source ? quoteLines(source) : [];
  const left = width * .11;
  for (let step = 86; step >= 46; step -= 2) {
    const size = unit * step / 1000;
    const small = Math.max(unit * .036, Math.min(size * .57, unit * .049));
    const leading = size * 1.72;
    setFont(ctx, size);
    const rows = wrapText(ctx, lines, width * .79);
    if (!rows || rows.length * leading > bottom - top) continue;
    setFont(ctx, small, true);
    const credit = wrapText(ctx, attribution, width * .79);
    if (!credit) continue;
    const gap = credit.length ? small * 1.65 : 0;
    const block = rows.length * leading + gap + credit.length * small * 1.5;
    if (block > bottom - top) continue;
    const y = Math.min(bottom - block, Math.max(top, height * position / 100 - block / 2));
    return { left, y, size, small, rows, credit, leading, gap };
  }
  return null;
}

function paintWallpaper(ctx, image, { width, height, theme, typeset }) {
  // 等比铺满画面，保留底部的主体和日月的形状。
  const scale = Math.max(width / image.width, height / image.height);
  const w = image.width * scale, h = image.height * scale;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, (width - w) / 2, (height - h) * .75, w, h);
  if (!typeset) return;
  const { left, size, small, rows, credit, leading, gap } = typeset;
  let y = typeset.y;
  ctx.textBaseline = 'middle';
  setFont(ctx, size);
  ctx.fillStyle = theme.ink;
  for (const row of rows) {
    ctx.fillText(row, left, y + leading / 2);
    y += leading;
  }
  setFont(ctx, small, true);
  ctx.fillStyle = theme.source;
  y += gap;
  for (const row of credit) {
    ctx.fillText(row, left, y + small * .75);
    y += small * 1.5;
  }
}
