// 大图分条绘制并写入同一条 zlib 流，避免让手机分配整张 8K 画布。
// PNG 使用 8 位 RGB。每行用 Sub 滤波器记录与左侧像素的差值。
function pngRows(pixels, width, height) {
  const rows = new Uint8Array((1 + 3 * width) * height);
  let src = 0, dest = 0;
  for (let y = 0; y < height; y++) {
    rows[dest++] = 1;
    let r = 0, g = 0, b = 0;
    for (let x = 0; x < width; x++) {
      rows[dest++] = pixels[src] - r;
      rows[dest++] = pixels[src + 1] - g;
      rows[dest++] = pixels[src + 2] - b;
      r = pixels[src]; g = pixels[src + 1]; b = pixels[src + 2];
      src += 4;
    }
  }
  return rows;
}

const pngCRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
  return n;
});

function pngChunk(type, data = new Uint8Array()) {
  const bytes = new Uint8Array(data.length + 12);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) bytes[i + 4] = type.charCodeAt(i);
  bytes.set(data, 8);
  let crc = 0xffffffff;
  for (let i = 4; i < bytes.length - 4; i++) crc = (crc >>> 8) ^ pngCRC[(crc ^ bytes[i]) & 255];
  view.setUint32(bytes.length - 4, ~crc);
  return bytes;
}

async function encodeLargePNG(width, height, draw) {
  const strip = document.createElement('canvas');
  strip.width = width;
  try {
    if (typeof CompressionStream === 'undefined') {
      strip.height = height;
      draw(strip.getContext('2d'), 100);
      return await new Promise(resolve => strip.toBlob(resolve, 'image/png'));
    }
    strip.height = 128;
    const ctx = strip.getContext('2d', { willReadFrequently: true });
    const header = new Uint8Array(13);
    const view = new DataView(header.buffer);
    view.setUint32(0, width);
    view.setUint32(4, height);
    header.set([8, 2], 8);
    const chunks = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk('IHDR', header)];
    let y = 0;
    const rows = new ReadableStream({
      async pull(controller) {
        // 让浏览器在分条压缩之间更新进度，也能响应编辑或切换画质。
        if (y) await new Promise(resolve => setTimeout(resolve, 0));
        const count = Math.min(strip.height, height - y);
        ctx.setTransform(1, 0, 0, 1, 0, -y);
        draw(ctx, Math.round((y + count) * 100 / height));
        const pixels = ctx.getImageData(0, 0, width, count).data;
        controller.enqueue(pngRows(pixels, width, count));
        y += count;
        if (y === height) controller.close();
      },
    });
    await rows.pipeThrough(new CompressionStream('deflate')).pipeTo(new WritableStream({
      write(data) { chunks.push(pngChunk('IDAT', data)); },
    }));
    chunks.push(pngChunk('IEND'));
    return new Blob(chunks, { type: 'image/png' });
  } finally {
    strip.width = strip.height = 0;
  }
}
