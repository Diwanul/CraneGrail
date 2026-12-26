// 每个标签页独立保存选择。未展开的分类沿用上次的 slug，不需要提前生成卡片。
import { S } from './core';
import { lists } from './list';

const KEY = 'home:v2';
type Saved = { cat: string; sel: Record<string, string>; slide: number; q: string };

function load(): Saved | null {
	try {
		return JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
	} catch {
		return null;
	}
}

export const saved = load();
const sel: Record<string, string> = Object.assign(Object.create(null), saved?.sel);

export function restoreSelection(category: string, slugs: string[]) {
	const i = slugs.indexOf(sel[category]);
	S.selBy[category] = i < 0 ? 0 : i;
}

export function restoreSession() {
	if (!saved) return;
	S.query = saved.q ?? '';
	const i = lists.findIndex((l) => l.dataset.cat === saved.cat);
	if (i < 0 || (!i && !S.query)) return;
	S.catI = i;
}

export function save(pendingSearch?: string) {
	for (const l of lists) {
		const b = l.children[S.selBy[l.dataset.cat!] ?? 0];
		if (b instanceof HTMLElement && b.dataset.slug) sel[l.dataset.cat!] = b.dataset.slug;
	}
	try {
		if (pendingSearch) delete sel.search;
		sessionStorage.setItem(KEY, JSON.stringify({
			cat: pendingSearch ? 'search' : lists[S.catI].dataset.cat!, sel, slide: S.slideI, q: pendingSearch ?? S.query,
		} satisfies Saved));
	} catch {
		/* 隐私模式或存储被禁 */
	}
}
