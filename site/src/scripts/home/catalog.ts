// 首页和直达文章共用一份带版本号的索引。只为实际访问的分类生成 DOM。
import type { PostIndex } from '../../lib/posts';
import { isArticle } from '../../lib/post-rules';
import { applyLang } from '../i18n';
import { $, boot, S } from './core';
import { lists } from './list';
import { restoreSelection } from './session';

export type Entry = PostIndex['posts'][number];
const template = $<HTMLTemplateElement>('#post-card');
const groups = new Map<string, Entry[]>();
const pins = new Set<string>();
let searchable: Entry[] = [];
let pending: Promise<boolean> | undefined;

async function load() {
	const response = await fetch(boot.indexURL, { signal: AbortSignal.timeout(15000) });
	if (!response.ok) throw new Error('文章索引加载失败');
	const { posts, pinned }: PostIndex = await response.json();
	const bySlug = new Map(posts.map((p) => [p.slug, p]));
	searchable = posts;
	groups.set('latest', posts.filter((p) => isArticle(p.slug)));
	groups.set('pinned', pinned.map((slug) => bySlug.get(slug)!));
	for (const slug of pinned) pins.add(slug);
	for (const p of posts) {
		if (!groups.has(p.category)) groups.set(p.category, []);
		groups.get(p.category)!.push(p);
	}
	$('#post-links')?.remove();
	return true;
}

export function loadCatalog() {
	return pending ??= load().catch(() => {
		pending = undefined;
		return false;
	});
}

export const searchEntries = () => searchable;

function card(post: Entry, pin: boolean) {
	const li = template.content.firstElementChild!.cloneNode(true) as HTMLElement;
	li.dataset.slug = post.slug;
	$<HTMLAnchorElement>('a', li).href = '/' + post.slug + '/';
	if (!pin) $('.pin', li).remove();
	$('.title', li).append(post.title);
	const desc = $('.desc', li);
	if (post.desc) desc.textContent = post.desc;
	else desc.remove();
	$<HTMLTimeElement>('time', li).dateTime = post.date;
	return li;
}

export function renderList(list: HTMLElement, posts: Entry[]) {
	const category = list.dataset.cat!;
	if (posts.length) {
		const withPins = category === 'latest' || category === 'search';
		list.replaceChildren(...posts.map((p) => card(p, withPins && pins.has(p.slug))));
	} else {
		const li = document.createElement('li');
		li.className = 'empty';
		Object.assign(li.dataset, category === 'search' ? boot.ui.noResult : boot.ui.empty);
		list.replaceChildren(li);
	}
	applyLang(S.lang, list);
	restoreSelection(category, posts.map((p) => p.slug));
}

export function ensureList(i: number) {
	const list = lists[i];
	if (!list.childElementCount) renderList(list, groups.get(list.dataset.cat!) ?? []);
}
