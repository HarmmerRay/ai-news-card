---
name: ai-news-card
description: "Generate Douyin and Xiaohongshu news cards or a 书页留白 phone wallpaper from a book quote. Use for 书摘, 名言, 手机壁纸, 锁屏, 抖音 and 小红书 cards."
version: 1.0.0
author: HarmmerRay
license: MIT
metadata:
  hermes:
    tags: [image, card, news, social-media, douyin, xiaohongshu, generator, quote, wallpaper]
    related_skills: []
---

# AI News Card Generator

## Setup

When installed with `skill/install.sh`, read `project-path.txt` next to this file and run the commands from that project directory. For a source checkout, use the repository root. The generator requires Node.js 18 or newer and Playwright Chromium.

```bash
npm install
npx playwright install chromium
```

An installed `ai-news-card` command accepts the same arguments as `node scripts/generate.js`. Use `--help` to check which styles that installation supports.

## Book quotes and lock screens

Use `--quote` for a single **书页留白** wallpaper. Keep the user's wording, punctuation and line breaks. Include `--author` and `--book` when supplied. The generator adds Chinese title marks around the book name.

```bash
node scripts/generate.js \
  --quote "弱小和无知不是生存的障碍，傲慢才是。" \
  --author 刘慈欣 --book 三体 \
  --output ./output/wallpapers
```

For JSON files and stdin, the `quote` field selects `book-page` automatically. Use `\n` for explicit line breaks in JSON. The following example shows the optional fields and default layout values.

```json
{
  "quote": "弱小和无知\n不是生存的障碍，\n傲慢才是。",
  "author": "刘慈欣",
  "book": "三体",
  "size": "1440x3120",
  "position": 55
}
```

```bash
node scripts/generate.js --input quote.json
node scripts/generate.js < quote.json
```

- Existing callers can pass a single text string with `--styles book-page --summary "书摘原文"`. Use a separate invocation for news styles.
- Set `--size` to the phone's portrait resolution in pixels, such as `1179x2556`. The default PNG is 1440 × 3120 px.
- `--position` sets the requested center of the quote and credit as a percentage from the top, from 0 to 100. The default is 55. The renderer keeps the entire text block between 34% and 76% of the screen height, leaving room for the phone's clock and controls.
- The wallpaper uses warm paper and dark serif text. The installed Noto Serif SC font is available offline. If the passage cannot fit on one screen, ask the user to choose a shorter excerpt or fewer manual line breaks.
- Return the generated `book-page-<id>.png` path. Different quotes can share a directory. Rendering the same text, credit, size and position again reuses the filename.

## News cards

Prepare a summary and a short critique for each news item. The generator accepts a summary string or an array of text fragments, which it joins in order.

```json
{
  "summary": "新闻概述文本…",
  "critique": "一句话锐评。"
}
```

Choose one input method per item. The following examples show a JSON file, direct arguments and stdin.

```bash
node scripts/generate.js --input news.json --output ./output/story-a
node scripts/generate.js --summary "新闻概述文本…" --critique "一句话锐评。" --output ./output/story-b
node scripts/generate.js --styles douyin --output ./output/story-c < news.json
```

The default `--styles douyin,xhs` produces both the blue Douyin (抖音) and pink Xiaohongshu (小红书) designs. Use `--styles douyin` or `--styles xhs` for a single design. `--date` overrides the JSON `date` or `pubDate` field.

Each style splits the summary at up to 95 characters per page and appends a numbered critique. The 1080 × 1440 CSS canvas renders at 2×, producing 2160 × 2880 px PNGs. A two-page summary produces these files.

```text
story-a/
├── douyin-1.png
├── douyin-2.png
├── douyin-3-critique.png
├── xhs-1.png
├── xhs-2.png
└── xhs-3-critique.png
```

## Output and verification

The generator creates the directory given by `--output` or defaults to `output/YYYY.MM.DD/` under the project root. Give each news item from the same day a separate output directory because page numbering restarts for each item. Check the generated PNGs for legibility and return the paths printed by the current run in page order.

## Customization

Edit `templates/book-page.html` for the paper and typography, `templates/base.html` for news colors and badges, and `CHARS_PER_PAGE` in `scripts/generate.js` for news pagination.
