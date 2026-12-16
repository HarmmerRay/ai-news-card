# 📰 AI News Card

将喜欢的书摘排成手机壁纸，或把一条新闻的概述和点评生成抖音、小红书卡片。

支持命令行参数、JSON 文件和标准输入，也可通过 [AI Agent Skill](skill/SKILL.md) 调用。

## 在线制作书摘壁纸

[打开书摘壁纸](https://goyuyi.com/quote-wallpaper/) · [产品导航](https://goyuyi.com/)

无需登录即可制作和下载壁纸。网站与产品导航、晚餐转盘共用 GoYuyi 账号。点击右上角「去登录」可以登录或注册，登录后显示头像和名字。7 天后自动恢复游客状态，编辑中的书摘会保留在当前页面。

输入原文、作者和书名，选择背景、宽高比、画质与文字位置。回车可以手动换行，作者和书名均可省略。点击「下载壁纸」保存 PNG，手机上也可以点「查看原图」后长按保存。图片在浏览器里生成，原文不会发送到服务器。系统时间和锁屏控件只用于预览。

- 样式库包含书页留白、青山远黛、月夜松林、橘色落日、草木清笺。
- 页面用浏览器报告的屏幕宽度除以屏幕高度，保留当前横竖方向。最接近的比例排在列表首项并标记「推荐」。手动选择后，即使屏幕尺寸变化也会保留你的选择。
- 画质默认选中 2K。1K、2K、4K、8K 四档按图片短边的像素数划分，横图固定高度，竖图固定宽度。切换宽高比或画质后，页面会显示实际导出的像素尺寸，显示器缩放比例不影响导出尺寸。
- 8K 使用缩小的预览。点击「下载壁纸」或「查看原图」后，浏览器会加载所选主题的高清背景，按完整尺寸绘制并导出 PNG。
- 原文最多 200 字。字号会根据字数、换行和画面自动调整。排不下时会提示缩短选段，保留原文供编辑。

| 设备类型 | 宽高比 | 1K（像素） | 2K（像素） | 4K（像素） | 8K（像素） |
| --- | --- | --- | --- | --- | --- |
| 常规手机 | 9 ∶ 19.5 | 1080 × 2340 | 1440 × 3120 | 2160 × 4680 | 4320 × 9360 |
| 修长手机 | 9 ∶ 20 | 1080 × 2400 | 1440 × 3200 | 2160 × 4800 | 4320 × 9600 |
| 阔屏手机 | 10 ∶ 16 | 1080 × 1728 | 1440 × 2304 | 2160 × 3456 | 4320 × 6912 |
| 折叠手机外屏 | 9 ∶ 21 | 1080 × 2520 | 1440 × 3360 | 2160 × 5040 | 4320 × 10080 |
| 折叠手机展开 | 9 ∶ 10 | 1080 × 1200 | 1440 × 1600 | 2160 × 2400 | 4320 × 4800 |
| 阔折叠 / 三折叠展开 | 12.8 ∶ 9 | 1536 × 1080 | 2048 × 1440 | 3072 × 2160 | 6144 × 4320 |

安装依赖后运行 `npm run dev`，在浏览器中打开 `http://127.0.0.1:5178/`。此命令通过 Python 3 预览静态产物，编辑后运行 `npm run build:web` 再刷新即可。

账号组件 `/dinner-wheel/account.js` 和同源账号接口由 `go-management` 提供。独立静态预览只包含壁纸编辑器，可正常预览和导出图片。

`npm run build:web` 将页面、背景、缩略图和 Noto Serif SC 字体分片输出到 `dist/`。可将该目录作为独立站点或子目录部署。`bash scripts/deploy-web.sh us-vps` 适用于现有 Nginx 环境，会单独构建当前版本，首次发布前备份站点配置，验证通过后切换到新版本。站点保留旧资源以支持已打开的页面。

## 📖 命令行 · 书页留白

<img src="examples/book-page.png" width="250" alt="刘慈欣《三体》书摘壁纸，暖色纸面，墨色宋体，正文左对齐">

完成[安装](#安装)后，传入 `--quote` 即可生成一张 **1440 × 3120 px** 的竖屏 PNG。壁纸只印原文和可选的出处，上下留白给系统时钟和锁屏控件。

```bash
node scripts/generate.js \
  --quote '弱小和无知不是生存的障碍，傲慢才是。' \
  --author 刘慈欣 --book 三体
```

也可以编辑 [examples/book-page.json](examples/book-page.json)，再用文件或管道生成。`quote` 会自动选择 `book-page` 主题。

```bash
node scripts/generate.js --input examples/book-page.json
node scripts/generate.js --size 1179x2556 --position 52 < examples/book-page.json
```

想自己断句时，在 JSON 原文中用 `\n` 换行。`author` 和 `book` 可分别省略，书名号会自动补齐。

```json
{
  "quote": "弱小和无知\n不是生存的障碍，\n傲慢才是。",
  "author": "刘慈欣",
  "book": "《三体》",
  "size": "1440x3120",
  "position": 55
}
```

- **自动排版**会优先保留手动换行，长句按标点和词组折行，必要时缩小字号。一屏仍放不下时会提示缩短选段，避免截断原文。
- **位置**以屏幕顶部为起点，默认让正文和出处的整体中心位于屏高的 55%。为保留上下空白，整块文字会限制在屏高的 34% 至 76% 之间。
- **文件名**为 `book-page-<id>.png`。不同书摘、出处、尺寸或位置可以存放在同一目录。使用相同参数再次生成会更新原图。
- 已使用 `--summary` 传入单段文字的脚本也可以指定 `--styles book-page`。书摘和新闻主题需分别生成。

## 📸 新闻卡片

默认同时生成抖音和小红书两套卡片。概述按每页最多 95 字分页，点评单独一页。每张 PNG 为 2160 × 2880 px。

### 抖音风（清新蓝）

| 概述页 | 锐评 |
|:---:|:---:|
| ![抖音-概述](examples/douyin-summary.png) | ![抖音-锐评](examples/douyin-critique.png) |

### 小红书风（小清新）

| 概述页 | 小编评论 |
|:---:|:---:|
| ![小红书-概述](examples/xhs-summary.png) | ![小红书-评论](examples/xhs-critique.png) |

## 🚀 快速开始

### 安装

```bash
git clone https://github.com/HarmmerRay/ai-news-card.git
cd ai-news-card
npm install
npx playwright install chromium
```

### 生成新闻卡片

将以下内容保存为 `news.json`，也可直接用项目中的 `news_data.json` 试运行。

```json
{
  "summary": "新闻概述文本，支持长文本自动分页...",
  "critique": "一句话锐评。"
}
```

```bash
node scripts/generate.js --input news.json --output output/
```

或直接传入概述和点评。

```bash
node scripts/generate.js \
  --summary "新闻概述文本..." \
  --critique "一句话锐评。" \
  --output output/
```

通过标准输入读取 JSON 也可以生成卡片。

```bash
echo '{"summary":"...","critique":"..."}' | node scripts/generate.js --output output/
```

用 `--styles` 选择一种风格。

```bash
node scripts/generate.js --input news.json --output output/ --styles douyin
node scripts/generate.js --input news.json --output output/ --styles xhs
```

### 新闻输出示例

概述分成两页时，点评排在第三张。同一天生成多条新闻时，建议用 `--output` 指定不同目录，避免同名覆盖。

```
output/
├── douyin-1.png
├── douyin-2.png
├── douyin-3-critique.png
├── xhs-1.png
├── xhs-2.png
└── xhs-3-critique.png
```

## 🤖 安装为 AI Agent Skill

本项目可安装到支持 Skill 的 AI Agent（如 [Hermes Agent](https://github.com/nousresearch/hermes-agent)）上，直接生成书摘壁纸或新闻卡片。

### 安装 Skill

```bash
cd ai-news-card

# 一键安装到 ~/.hermes/skills/
./skill/install.sh

# 或指定目录
./skill/install.sh /path/to/your/agent/skills/
```

安装后重启 AI Agent，即可通过自然语言调用。详见 [skill/SKILL.md](skill/SKILL.md)。

## 📖 命令行参数

| 参数 | 简写 | 说明 |
|------|------|------|
| `--input <file>` | `-i` | JSON 文件路径 |
| `--quote <text>` | | 书摘原文，自动使用 `book-page` |
| `--author <name>` | | 作者，可选 |
| `--book <title>` | | 书名，可选 |
| `--size <宽x高>` | | 壁纸竖屏像素尺寸，默认 `1440x3120`，高度上限 8192 |
| `--position <百分比>` | | 书摘和出处中心距顶部的位置，取值 0–100，默认 55 |
| `--summary <text>` | `-s` | 新闻概述文本 |
| `--critique <text>` | `-c` | 点评/锐评文本 |
| `--date <date>` | `-d` | 指定新闻日期或默认输出目录日期，格式为 `YYYY-MM-DD` |
| `--output <dir>` | `-o` | 输出目录，默认为项目下的 `output/YYYY.MM.DD/` |
| `--styles <list>` | | 新闻默认 `douyin,xhs`，书摘单独使用 `book-page` |
| `--help` | `-h` | 显示帮助 |

## 🎨 自定义风格

在 `templates/book-page.html` 中调整纸张纹理、正文和署名。新闻卡片的样式在 `templates/base.html` 中定义。

| 元素 | 抖音风 | 小红书风 |
|------|--------|----------|
| 背景渐变 | `#dbeafe → #c7d2fe → #e0e7ff` | `#fff0f3 → #fce7f3 → #fdf2f8` |
| 文字颜色 | `#1e3a5f` | `#4a4a4a` |
| Badge 标签 | 锐评 | 小编评论 |
| 强调色 | `#2563eb` | `#ec4899` |

### 调整每页字数

```javascript
// scripts/generate.js
const CHARS_PER_PAGE = 95;  // 仅影响新闻概述的分页
```

## 📁 项目结构

```
ai-news-card/
├── templates/
│   ├── base.html           # 抖音和小红书卡片
│   └── book-page.html      # 书页留白壁纸
├── scripts/
│   ├── generate.js         # 命令行入口和新闻卡片渲染
│   ├── book-page.js        # 命令行书摘排版和壁纸渲染
│   ├── quote-text.js       # 共享的断句与署名规则
│   ├── build-web.js        # 构建静态网页
│   └── deploy-web.sh       # 发布静态站
├── web/                    # 壁纸编辑器、画布渲染和样式素材
├── deploy/                 # Nginx 子目录配置
├── skill/
│   ├── SKILL.md            # AI Agent Skill 定义
│   └── install.sh          # Skill 安装脚本
├── examples/               # 示例图片和书摘 JSON
├── test/                   # 输入和图片生成测试
├── package.json
├── .gitignore
└── README.md
```

## 🔧 技术实现

网页版使用 Canvas 按目标分辨率绘图。命令行通过 Playwright 驱动 Chromium 渲染 HTML 和 CSS。新闻卡片在 1080 × 1440 画布上以 2 倍像素比导出，正文使用 64px 字号。壁纸按指定像素尺寸直接导出，优先使用本机宋体 Songti SC，依赖中附带 Noto Serif SC 作为离线备用字体。

安装依赖和 Chromium 后，运行 `npm test` 可检查书摘排版、输入校验和新闻兼容性，并实际下载网页中所有主题与尺寸组合的 PNG，核实文件中的像素宽高。

## 📝 License

MIT
