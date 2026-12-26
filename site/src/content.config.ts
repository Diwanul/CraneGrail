import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineCollection } from 'astro:content';
import { glob, type Loader } from 'astro/loaders';
import { z } from 'astro/zod';
import { escapePath } from 'tinyglobby';
import { scanPosts } from '../scripts/posts.mjs';
import { postsDirHref } from './site.generated';

// 只让 Astro 解析已发布的源文件。等到 getCollection 再筛选，草稿配图已经进入了依赖图。
const publishedPosts: Loader = {
	name: 'published-posts',
	async load(ctx) {
		const dir = fileURLToPath(postsDirHref);
		const root = fileURLToPath(ctx.config.root);
		async function refresh() {
			const { published } = scanPosts(dir);
			const ids = new Map(published.map(({ file, slug }) => [file, slug]));
			// 切换内容目录、改名或撤回最后一篇文章时，清掉上次的正文和配图导入。
			for (const [id, entry] of ctx.store.entries()) {
				const rel = entry.filePath && path.relative(dir, path.resolve(root, entry.filePath)).split(path.sep).join('/');
				if (!rel || ids.get(rel) !== id) ctx.store.delete(id);
			}
			if (!ids.size) return;
			const loader = glob({
				base: postsDirHref,
				pattern: [...ids.keys()].map(escapePath),
				generateId({ entry, data }) {
					const id = ids.get(entry);
					if (!id || data.draft === true) throw new Error(`文章清单已变化，请重新构建：${entry}`);
					return id;
				},
			});
			await loader.load({ ...ctx, watcher: undefined });
			for (const [file, id] of ids) {
				if (!ctx.store.has(id)) throw new Error(`文章未能载入，请检查文件名和内容：posts/${file}`);
			}
		}
		await refresh();
		if (!ctx.watcher) return;
		// 开发时允许草稿和正式文章互相切换。每次重新选取文件，不给每次扫描重复挂监听。
		let pending = Promise.resolve();
		ctx.watcher.add(dir);
		ctx.watcher.on('all', (event, file) => {
			if (!['change', 'add', 'unlink'].includes(event) || !/\.mdx?$/.test(file) || path.relative(dir, file).startsWith('..')) return;
			pending = pending.then(refresh).catch((err) => ctx.logger.error(err.message));
		});
	},
};

const posts = defineCollection({
	loader: publishedPosts,
	schema: z.object({
		title: z.string(),
		description: z.string().default(''),
		pubDate: z.coerce.date(),
		/** 最后修改日期。排序和列表上显示的日期都按它（没写就用 pubDate） */
		updatedDate: z.coerce.date().optional(),
		/** 对应 site.json categories 里的 id。不写归入「其他」 */
		category: z.string().optional(),
		/** 版式：article 普通文章；about 多一个卷首：放大的头像和名字、称号、座右铭、图标链接 */
		layout: z.enum(['article', 'about']).default('article'),
		/** 草稿不进构建 */
		draft: z.boolean().default(false),
	}),
});

export const collections = { posts };
