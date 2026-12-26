# CraneGrail

一个受游戏界面启发的静态博客主题，基于 [Astro](https://astro.build)。从封面对白进入主页，横向切换章节，纵向选择文章，打开后在原处阅读。框线随界面尺寸逐笔绘制。

**[体验 CraneGrail](https://cranegrail.diwanul.xyz/)** · [阅读《荷塘月色》](https://cranegrail.diwanul.xyz/hetang-yuese/) · [试读 Markdown 与公式](https://cranegrail.diwanul.xyz/markdown-test/) · [关于页](https://cranegrail.diwanul.xyz/about/)

[![CraneGrail 主页，置顶列表选中《荷塘月色》，下方为横向章节环](docs/screenshots/home.png)](https://cranegrail.diwanul.xyz/)

<details>
<summary>查看封面、阅读页和关于页截图</summary>

**封面** · 每次打开新标签页时随机排列幻灯片。点击对白或按 Enter 进入主页。

[![封面对话框，台词和出处由左右对称的 N4 框线环绕](docs/screenshots/cover.png)](https://cranegrail.diwanul.xyz/)

**阅读页** · 左侧标示线同时显示小节目录与阅读进度。按 Esc 回到刚才选中的文章。

[![《荷塘月色》阅读页，左侧目录标出当前可见的小节，底部显示分类和日期](docs/screenshots/reading.png)](https://cranegrail.diwanul.xyz/hetang-yuese/)

**关于页** · 点击顶栏头像展开作者介绍和站外链接。

[![关于页卷首，头像两侧排列作者与博客名称，下方是社交链接和正文](docs/screenshots/about.png)](https://cranegrail.diwanul.xyz/about/)

</details>

在线示例和截图使用仓库里的 [`content.example/`](content.example/)，保留示例封面和系统字体。

**代码与内容分离。** 你的文章、图片、字体和配置放在独立的 `content/` 目录里，它不进版本控制。

## 特性

- **封面**：背景幻灯片 + 对话框，台词逐字出现；每个浏览器会话洗一次牌决定播放顺序。
- **主页**：底部是首尾相接的章节环，上面是当前章节的文章列；键盘、滚轮、触屏都能操作。
- **阅读**：文章在主页里就地展开，左边的标示线兼作目录——每一节按实际长度等比例挂在线上，
  一个滑动框标出这一屏读到哪里。直接打开或刷新文章地址也是同一个外壳。
- **About**：就是 `posts/about.md` 这篇普通文章，主页头像是它的额外入口；可选 `layout: about` 版式：banner 上的头像和名字飞下来放大成卷首，称号、座右铭、图标链接依次淡入。
- **[友链](CONTENT.md#友链)** 在 `site.json` 的 `friends` 中配置，显示在「关于」页末尾。支持本地头像和双语简介，留空时整段隐藏。
- **折叠块**：`:::fold[标题] … :::`，展开 / 收起带动画。
- **数学公式** · Markdown 和 MDX 支持[行内与独立公式](CONTENT.md#数学公式)。构建时用 KaTeX 排版，RSS 保留 MathML。
- **语言**：目前只有中文界面。配置里的文字仍然可以写 `{ zh, en }` 两版（英文模式暂时关闭，字段保留以便恢复）。
- **字体**：中西文字体分别配置、自动混排；构建时按全站实际用到的字裁成小 woff2。
- **搜索**：标题、简介、分类名的本地搜索，结果作为一个临时章节滑进环里。
- **安全**：严格 CSP（`script-src` 不含 `unsafe-inline`），哈希在构建后从真实产物里算出。
- 系统开启「减少动态效果」时所有动画跳过。

## 开始

需要 Node.js 22.12 以上。

```bash
git clone https://github.com/Diwanul/CraneGrail.git && cd CraneGrail
cp -r content.example content       # 复制一份示例内容，之后改成你自己的
cd site && npm install && cd ..
node scripts/preview.mjs            # http://127.0.0.1:4321，改内容自动刷新
```

没有 `content/` 也能跑：会自动用 `content.example/` 并打印一行提示。
内容目录放在别处也行：`CONTENT_DIR=/path/to/my-content node scripts/preview.mjs`。

首页和搜索共用一份按内容生成版本号的文章索引。直接打开文章时，返回列表才请求索引。空分类自动隐藏，有已发布的置顶文章时默认打开「置顶」，否则优先打开「最新」。`about.md` 保留在原分类和搜索里，更新它不会影响「最新」和 RSS。

默认框线为**穹拱 N4**。封面使用左右对称的双肋角，下框是三边内凹的空心倒三角，两侧各有一笔细弧。文章、章节和阅读目录沿用同一套笔画。原来的 `?frame=vault-echo` 链接仍然有效。

在首页地址后加 `?frame=classic` 可对照之前的默认框线，去掉参数即可回到 N4。其他试稿也可以按同样方式预览。

- 穹拱系列有 `vault`（N）、`vault-light`（N′）、`vault-clean`（N″）、`vault-point`（N‴）。
- 其他对称稿有 `thorn`（棘冠）、`eaves`（飞檐）、`fret`（折篆）。
- 早期试稿有 `jade`、`orchid`、`orbit`、`ridge`、`vermilion`、`folio`、`dream`、`cut`、`turn`、`chord` 和 `sweep`。

## 目录

```
.
├── content.example/      示例内容，复制成 content/ 再改
│   ├── site.json           站点的全部可定制项
│   ├── posts/              文章（.md + 同名 .assets/ 图片目录）；about.md 也是头像的入口
│   └── assets/             头像、封面图、分类图标、字体
├── content/              你的内容（gitignore）
├── site/                 Astro 项目
│   ├── scripts/            读内容、裁字体、新建文章、图片瘦身、生成 CSP
│   ├── src/scripts/        home.ts 负责启动，home/ 分管封面、列表、搜索、阅读、输入与会话状态
│   └── WRITING.md          写文章的流程
├── scripts/
│   ├── preview.mjs         本地预览
│   └── upload.mjs          检查 + 构建 + 上传
└── CONTENT.md            site.json 每个字段的说明与默认值
```

## 内容目录

- **`site.json`**：名字、分类、置顶、链接、邮箱、封面幻灯片、字体与字号、各种尺寸、动画速度。
  可选项不填就当作没有（没有封面就直接进主页），必需项不填用内置默认值。每个字段见 [`CONTENT.md`](CONTENT.md)。
- **`posts/`**：文章。每篇只有一个普通分类，即 frontmatter 的 `category`，对应 `site.json` 里分类的 `id`；
  置顶、最新、搜索、其他是特殊分类。正文里的 `#` / `##` / `###` 会挂到阅读页的目录上。
- **`assets/`**：`site.json` 引用的图片和字体都放这里。封面保留原图，构建时按需生成较小的 WebP 版本。原尺寸 PNG 只有在转换后文件更小、解码像素完全一致时才优先使用无损 WebP。显示时等比填满窗口、居中裁剪。

字体通常是商业授权，所以只放在你自己的 `content/` 里，不随仓库分发；没有字体时回退到系统衬线体。

## 操作

| | 键盘 | 鼠标 / 触屏 |
|---|---|---|
| 封面 → 主页 | Enter / ↓ / 空格 | 点对话框；滚轮向下；上滑 |
| 切换幻灯片 | ← → | 鼠标移到屏幕左右边缘，点出现的箭头；左右滑 |
| 切换章节 | ← → | 点章节；在章节行上滚动；左右滑 |
| 选文章 | ↑ ↓ | 点一下选中；滚轮（滚多少格走多少篇）；上下滑 |
| 打开文章 | Enter | 再点一下已选中的 |
| 读文章 | ↑ ↓ 按住平滑滚动，← → 滚一大段 | 滚轮 |
| 读完回主页 | Esc / 从主页进入时也可用浏览器后退 | 点右上角的「回到主页」或头像 |
| 跳到某一节 | | 点标示线左边的小节名 |
| 搜索 | /，输入后 Enter | 左上角放大镜 |
| 关于 | Tab 选中头像后按 Enter | 主页上点 banner 中间的头像 |
| 回封面 | Esc | 点主页右上角的「封面」 |

鼠标停在封面台词或出处上时暂停自动换图，移开后重新计时。手动切图仍然有效。浏览器缩放和双指手势不会触发站内翻页。

刷新、浏览器后退、从文章页返回都直接回到原来的章节和选中项，不重放封面。旧标签页的文章索引失效时会自动打开新版主页。临时网络错误可重试，已提交的搜索词会保留。

同一浏览器会分别记住每篇文章的阅读位置和折叠块开合状态。重新打开时优先回到上次读到的段落。上次已读完的文章会在进度线左下方显示「从头读」，点击或滚回文首即可清除该篇滚动进度。带章节锚点的链接优先打开指定位置，并展开包住目标的折叠块。

文章加载慢时可以按 Esc 或点「取消」，也可以通过「直接打开」使用普通链接。加载失败后可重试。即使 JavaScript 不可用，首页仍有文章列表，文章页仍可阅读并返回主页。开启系统的「减弱动态效果」后，封面只手动切换。

## 命令

在 `site/` 下：

```bash
npm run new       # 新建文章：建骨架 + 图片目录，并用 Typora 打开
npm run check     # 类型与 frontmatter 检查
npm test          # 检查配置、草稿隔离、图片、字体、RSS 和发布流程
npm run build     # 读内容 + 构建 + 生成 CSP
npm run test:dist # 构建后检查分类、索引版本、文章页和 RSS
npm run test:browser # 构建后在本机 Chrome 测试导航、异常恢复和不同尺寸的阅读界面
npm run tidy      # 只检查文章 .assets/ 中的配图，加 -- --write 会覆盖这些副本
```

浏览器测试直接使用本地构建产物和生成的 CSP，无需启动服务。默认使用已安装的 Chrome，其他 Chromium 浏览器可用环境变量 `CHROME_PATH` 指定可执行文件，或用 `CHROME_CHANNEL` 指定通道，例如 `msedge`。

在仓库根：

```bash
node scripts/preview.mjs            # 开发预览
node scripts/preview.mjs --dist     # 完整构建后预览产物，Astro 本地预览不加载 Azure 的响应头
node scripts/upload.mjs --dry-run   # 本地检查、构建、校验产物，不上传
node scripts/upload.mjs             # 通过本地校验后上传，并验证线上结果
```

## 部署

产物是纯静态文件（`site/dist/`），可以放在任何静态托管上。
`upload.mjs` 从 `site.json` 的 `upload` 读取 Azure Static Web Apps 目标，运行时从 `az` 取部署令牌或读取环境变量 `SWA_TOKEN`，不落盘。

每次上传和演练都会执行 `test:dist`，用已发布的源文件核对索引、文章页和 RSS。单独运行产物测试时，请沿用构建时的 `CONTENT_DIR`。

正式上传前，脚本会查询目标应用绑定的域名并核对 `site.url`。仅用令牌且无法查询 Azure 时，建议在 `upload.expectedHost` 填写目标域名，不带协议和路径。上传后，脚本会重试检查首页、索引、一篇文章（无文章时检查关于页）和 RSS。若上传成功但线上校验失败，请先检查域名和缓存。

CSP 写在 `dist/staticwebapp.config.json` 里。Astro 会把小脚本自动内联，所以哈希必须在构建之后计算：
**用 `npm run build`，别单独跑 `astro build` 就去部署。** 换别的托管时，把这份配置里的响应头搬过去即可。

## 许可证

代码以 [MIT](LICENSE) 许可证发布。`content.example/` 里的示例文章仅作演示。
