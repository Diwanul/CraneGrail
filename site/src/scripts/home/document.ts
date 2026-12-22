import { isArticle } from '../../lib/post-rules';
import { boot } from './core';

// 悬停预取与点击共享同一个请求，失败或取消后可以立刻重试。
const docs = new Map<string, { controller: AbortController; result: Promise<HTMLElement | null> }>();

export function fetchDoc(path: string, signal?: AbortSignal) {
	let entry = docs.get(path);
	if (!entry) {
		const controller = new AbortController();
		const timer = window.setTimeout(() => controller.abort(), 12000);
		const result = fetch(path, { signal: controller.signal })
			.then(async (response) => {
				if (!response.ok) return null;
				const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
				const article = doc.querySelector<HTMLElement>('.reader-doc');
				if (!article || article.dataset.slug !== decodeURIComponent(path).replace(/^\/+|\/+$/g, '')) return null;
				article.dataset.description = doc.querySelector<HTMLMetaElement>('meta[name=description]')?.content ?? '';
				return document.importNode(article, true);
			})
			.catch(() => null)
			.finally(() => clearTimeout(timer));
		entry = { controller, result };
		docs.set(path, entry);
		result.then((doc) => {
			if (!doc && docs.get(path) === entry) docs.delete(path);
		});
	}
	signal?.addEventListener('abort', () => {
		if (docs.get(path) === entry) docs.delete(path);
		entry.controller.abort();
	}, { once: true });
	return entry.result;
}

/** 与 BaseHead 同步。直达文章后回首页也使用站点本身的标题和摘要。 */
export function setPageInfo(node?: HTMLElement) {
	const { home } = boot;
	const title = node ? `${node.dataset.title} · ${home.title}` : home.title;
	const description = node?.dataset.description || home.description;
	const url = node ? new URL(location.pathname, home.url).href : home.url;
	document.title = title;
	document.querySelector<HTMLLinkElement>('link[rel=canonical]')!.href = url;
	function meta(key: string, content: string) {
		const attr = key.startsWith('og:') ? 'property' : 'name';
		let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
		if (!content) return el?.remove();
		if (!el) {
			el = document.createElement('meta');
			el.setAttribute(attr, key);
			document.head.append(el);
		}
		el.content = content;
	}
	meta('og:url', url);
	meta('og:type', node && isArticle(node.dataset.slug!) ? 'article' : 'website');
	for (const key of ['og:title', 'twitter:title']) meta(key, title);
	for (const key of ['description', 'og:description', 'twitter:description']) meta(key, description);
}
