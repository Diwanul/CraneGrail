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
type CatalogResult = boolean | 'expired';
let pending: Promise<CatalogResult> | undefined;

async function load(signal?: AbortSignal): Promise<CatalogResult> {
	const controller = new AbortController();
	const abort = () => controller.abort();
	const timer = window.setTimeout(abort, 15000);
	signal?.addEventListener('abort', abort, { once: true });
	let data: PostIndex;
	try {
		const response = await fetch(boot.indexURL, { signal: controller.signal });
		if (response.status === 404 || response.status === 410) return controller.signal.aborted ? false : 'expired';
		if (!response.ok) throw new Error('文章索引加载失败');
		data = await response.json();
	} finally {
		clearTimeout(timer);
		signal?.removeEventListener('abort', abort);
	}
	if (controller.signal.aborted) throw new Error('文章索引加载已取消');
	const { posts, pinned } = data;
	groups.clear();
	pins.clear();
	const bySlug = new Map(posts.map((p) => [p.slug, p]));
	searchable = posts;
	groups.set('latest', posts.filter((p) => isArticle(p.slug)));
	groups.set('pinned', pinned.map((slug) => bySlug.get(slug)!));
	for (const slug of pinned) pins.add(slug);
	for (const p of posts) {
		if (!groups.has(p.category)) groups.set(p.category, []);
		groups.get(p.category)!.push(p);
	}
	return true;
}

export function loadCatalog(signal?: AbortSignal) {
	if (pending) return pending;
	const request: Promise<CatalogResult> = load(signal).catch(() => {
		if (pending === request) pending = undefined;
		return false;
	});
	pending = request;
	signal?.addEventListener('abort', () => {
		if (pending === request) pending = undefined;
	}, { once: true });
	return request;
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
