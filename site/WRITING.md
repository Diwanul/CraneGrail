# 写博客 / 发博客

日常流程只有三步：

```bash
npm run new                     # 建一篇新文章（会自动用 Typora 打开）
node ../scripts/preview.mjs     # 本地预览，边写边刷新
node ../scripts/upload.mjs      # 检查 + 构建 + 上线
```

图片**不需要任何手动操作**：在 Typora 里直接粘贴（Ctrl/Cmd+V）或拖进正文，
按下面配一次 Typora 之后，图片会自动存到这篇文章专属的 `<slug>.assets/` 目录，
正文里写的是相对路径，Astro 构建时会自动转成优化过的 webp 并生成多档尺寸。

---

## 一、Typora 配一次（Mac 和 Windows 都一样）

打开 **偏好设置 → 图像**（Windows: 文件 → 偏好设置 → 图像），按下面设：

| 项 | 设成 |
|---|---|
| 插入图片时 | **复制到指定路径** |
| 路径填 | `./${filename}.assets` |
| ☑️ 对本地位置的图片应用上述规则 | 勾上 |
| ☑️ 优先使用相对路径 | 勾上 |

> `${filename}` 是 Typora 的内置变量，会替换成当前 md 文件名。
> 这样 `my-post.md` 的图片就都进 `my-post.assets/`，和 `npm run new` 建出来的目录正好对上。

另外建议在 **偏好设置 → Markdown** 里勾上 **YAML Front Matter**，
这样文章顶部的 `title / description / pubDate` 会显示成一个漂亮的表格而不是一堆横线。

## 二、frontmatter 各字段

`npm run new` 会自动填好，需要改的时候看这里：

```yaml
---
title: '文章标题'                              # 必填
description: '一句话简介'                       # 主页 block 里标题下面那行
pubDate: '2026-08-14'                         # 必填，发布日期
category: 'thoughts'                           # 可选，对应 site.json categories 的 id
updatedDate: '2026-08-20'                     # 可选，最后修改日期：改过文章就更新它，排序和列表日期按它
layout: about                                  # 可选，about 版式（卷首：头像、名字、称号、座右铭、图标链接）
---
```

- 主页文章卡片显示标题、简介和日期。插图直接写在正文里，例如 `![图片说明](./my-post.assets/pic.png)`。
- 文章网址默认由文件路径生成。标点不同的文件名可能得到同一个网址，构建时会列出冲突的源文件。可在其中一篇的 frontmatter 里指定独立的 `slug`，例如 `slug: my-post-2`。
- **置顶**在 `site.json` 的 `pinned` 中填写文章 slug，按首次出现的顺序展示。重复项和无效项会跳过并提示。
- 还没有发布文章的分类会自动隐藏。草稿和失效的置顶地址都不计入篇数。
- `posts/about.md` 保留在原分类、搜索和头像入口里，更新它不会出现在「最新」和 RSS 里。

## 三、命令速查

```bash
npm run new                     # 交互式：依次问标题、slug、简介、分类
npm run new -- --title "标题" --slug my-post --desc "简介" --category life
npm run new -- ... --no-open    # 建完不自动打开 Typora

npm run dev                     # 只起 Astro dev（不监听 site.json，推荐用下面的 preview）
npm run check                   # 类型 / frontmatter 检查（upload 会自动先跑）
npm run build                   # 只构建，产物在 dist/

npm run tidy                    # 只检查 posts/ 下 *.assets/ 中的配图，保留站点封面、头像和图标
npm run tidy -- --write         # 覆盖值得压缩的配图副本，可能缩到 2400px 宽并重编码，请先备份
```

在仓库根目录还可以：

```bash
node scripts/preview.mjs            # 开发预览（site.json / assets 变了也会刷新）
node scripts/preview.mjs --dist     # 预览构建产物
node scripts/upload.mjs             # 检查 + 构建 + 上传到 site.json 的 upload 目标
node scripts/upload.mjs --dry-run   # 不上传
```

## 四、Windows 上要装什么

1. **Node.js ≥ 22.12**（<https://nodejs.org>），然后在 `site/` 里跑一次 `npm install`
2. **Typora**（<https://typora.io>），按上面第一节配置
3. **Azure CLI**（<https://aka.ms/installazurecli>），装完跑 `az login`

第 3 步是为了让上传脚本在运行时现取部署令牌，**令牌不会落盘**。
如果暂时不想装 Azure CLI，也可以去 Azure 门户对应的 Static Web App → 管理部署令牌，
把令牌设成环境变量 `SWA_TOKEN`，脚本会优先用它。
但这相当于把长期凭据存在本机，不如装 az。

## 五、常见问题

**图片在 Typora 里能看见，构建后 404？**
检查正文里的路径是不是相对路径（`my-post.assets/pic.png`），
而不是绝对路径（`/Users/...` 或 `C:\...`）。Typora 勾了"优先使用相对路径"就不会出这个问题。

**改了文章但线上没变？**
先用 `node scripts/upload.mjs --dry-run` 检查构建产物和 RSS。移除 `--dry-run` 后会上传，并验证线上首页、索引、文章和 RSS。若提示已上传但未通过验证，先核对部署域名和缓存。

**文章不想发但想先存着？**
在 frontmatter 写 `draft: true`，草稿可以暂不填日期。构建会跳过正文和仅由草稿引用的配图，自动分类也会忽略草稿。正式发布时补齐标题和 `pubDate`，移除草稿标记。

## 折叠块

```md
:::fold[标题]
折起来的内容。
:::
```

标题后加 `{open}` 默认展开；嵌套时外层多写一个冒号。详见仓库根的 CONTENT.md。
