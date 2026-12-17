import { createHash } from 'node:crypto';
import { getCollection, type CollectionEntry } from 'astro:content';
import config from '../site.generated';
import { isArticle } from './post-rules';

export type Post = CollectionEntry<'posts'>;

/** 最后修改时间：有 updatedDate 用它，否则是发布日期。「新」按这个算 */
export const lastModified = (p: Post) => p.data.updatedDate ?? p.data.pubDate;

/** 全站唯一的文章读取入口：去掉草稿，按最后修改从新到旧。 */
export async function getSortedPosts(): Promise<Post[]> {
	const posts = await getCollection('posts', (p) => !p.data.draft);
	return posts.sort((a, b) => lastModified(b).valueOf() - lastModified(a).valueOf());
}

const ordinary = new Set(config.categories.map((c) => c.id).filter((id) => !['latest', 'pinned', 'search'].includes(id)));
export const postCategory = (category?: string) => category && ordinary.has(category) ? category : 'other';

// 只在构建时汇总一次。开发时每次重新读，改文章后无需重启。
async function buildIndex() {
	const all = await getSortedPosts();
	const posts = all.map((p) => ({
		slug: p.id,
		title: p.data.title,
		desc: p.data.description ?? '',
		date: lastModified(p).toISOString(),
		category: postCategory(p.data.category),
	}));
	const slugs = new Set(posts.map((p) => p.slug));
	const pinned = config.pinned.filter((slug) => slugs.has(slug));
	const counts = new Map<string, number>();
	for (const p of posts) counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
	counts.set('pinned', pinned.length);
	counts.set('latest', posts.filter((p) => isArticle(p.slug)).length);
	const data = { posts, pinned };
	const json = JSON.stringify(data);
	const version = createHash('sha256').update(json).digest('hex').slice(0, 16);
	return { data, json, version, counts };
}

export type PostIndex = Awaited<ReturnType<typeof buildIndex>>['data'];
let index: ReturnType<typeof buildIndex> | undefined;
export const getPostIndex = () => import.meta.env.DEV ? buildIndex() : (index ??= buildIndex());
