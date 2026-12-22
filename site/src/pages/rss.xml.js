// 从专用入口导入，不要从包根 '@astrojs/mdx' —— 包根会连带加载一个未安装的
// 可选 peer dep（@astrojs/markdown-satteri），构建会挂在 MISSING_EXPORT 上。
import { getContainerRenderer as getMDXRenderer } from '@astrojs/mdx/container-renderer';
import rss from '@astrojs/rss';
import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { loadRenderers } from 'astro:container';
import { render } from 'astro:content';
import { toFeedHtml } from '../lib/feed.mjs';
import { config, t } from '../lib/site';
import { getSortedPosts } from '../lib/posts';
import { isArticle } from '../lib/post-rules';

// 正文用容器 API 在构建期真正渲染一遍，而不是把原始 markdown 过一遍 markdown-it：
// 后者渲染不了 MDX，也解析不了 ./post.assets/x.png 这类要经过 Astro 图片管线的相对路径。

export async function GET(context) {
	const posts = await getSortedPosts();

	const renderers = await loadRenderers([getMDXRenderer()]);
	const container = await AstroContainer.create({ renderers });

	const items = [];
	for (const post of posts) {
		if (!isArticle(post.id)) continue;
		const { Content } = await render(post);
		const html = await container.renderToString(Content);
		const link = `/${post.id}/`;
		items.push({
			title: post.data.title,
			description: post.data.description,
			pubDate: post.data.pubDate,
			link,
			content: toFeedHtml(html, new URL(link, context.site)),
		});
	}

	return rss({
		title: t(config.site.title),
		description: t(config.site.description) || t(config.site.title),
		site: context.site,
		items,
	});
}
