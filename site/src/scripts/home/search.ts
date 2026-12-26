// 搜索框和结果排序。阅读区提交搜索时，先执行入口传入的返回动作。
import { $, d, EASE_IN, root, run, S } from './core';
import { type Entry, renderList, searchEntries } from './catalog';
import { lists } from './list';
import { cancelLoad } from './load';
import { focusActive, showResults } from './navigation';
import { searchCard } from './track';

const sForm = $<HTMLFormElement>('#search');
const sInput = $<HTMLInputElement>('#search-input');
const sLine = $<SVGPathElement>('#search-line');
let sOpen = false;

export function openSearch() {
	if (S.stage !== 'home' || sOpen) return;
	cancelLoad();
	// 搜索框在 banner 上，阅读时也点得到：先倒着放回主页，搜索结果才有地方显示
	sOpen = true;
	root.classList.add('searching');
	sForm.classList.add('open');
	sInput.tabIndex = 0;
	run(sLine, [{ strokeDashoffset: Number(getComputedStyle(sLine).strokeDashoffset) || 1 }, { strokeDashoffset: 0 }], d(320));
	sInput.focus({ preventScroll: true });
}

export function closeSearch() {
	if (!sOpen) return;
	sOpen = false;
	root.classList.remove('searching');
	sForm.classList.remove('open');
	sInput.tabIndex = -1;
	run(sLine, [{ strokeDashoffset: Number(getComputedStyle(sLine).strokeDashoffset) || 0 }, { strokeDashoffset: 1 }], d(240), { easing: EASE_IN });
	if (document.activeElement === sInput) sInput.blur();
	if (root.classList.contains('reading')) $('#reader').focus({ preventScroll: true });
	else focusActive();
}

const labels = new Map(lists.map((list) => [
	list.dataset.cat,
	((list.dataset.zhLabel ?? '') + ' ' + (list.dataset.enLabel ?? '')).toLowerCase(),
]));

/** 相关度：标题命中最重（开头命中再加分），分类其次，简介最轻；每个词都要命中 */
function score(p: Entry, terms: string[]) {
	const t = p.title.toLowerCase();
	const c = labels.get(p.category) ?? '';
	const s = p.desc.toLowerCase();
	let total = 0;
	for (const w of terms) {
		let k = 0;
		if (t.includes(w)) k += 8 + (t.startsWith(w) ? 4 : 0) + (t === w ? 4 : 0);
		if (c.includes(w)) k += 4;
		if (s.includes(w)) k += 2 + Math.min(2, s.split(w).length - 2);
		if (!k) return 0;
		total += k;
	}
	return total;
}

/** 按查询重建「搜索」那一列：按相关度排序 */
function fillSearch(q: string) {
	const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
	const hits = searchEntries()
		.map((p) => ({ p, s: score(p, terms) }))
		.filter((h) => h.s > 0)
		.sort((a, b) => b.s - a.s);
	renderList(lists[0], hits.map(({ p }) => p));
	searchCard.querySelector('.cat-count')!.textContent = String(hits.length);
}

export function restoreSearch() {
	if (!S.query) return;
	sInput.value = S.query;
	fillSearch(S.query);
}

export function showSearch(query: string) {
	S.query = sInput.value = query;
	fillSearch(query);
	S.selBy.search = 0;
	closeSearch();
	showResults();
}

export function bindSearch(submit: (query: string) => Promise<void>) {
	function submitSearch() {
		const q = sInput.value.trim();
		if (!q || S.stage !== 'home' || S.entering) return;
		void submit(q);
	}

	$('#search-close').addEventListener('click', closeSearch);
	sForm.addEventListener('submit', (e) => {
		e.preventDefault();
		submitSearch();
	});
	$('#search-btn').addEventListener('click', () => {
		if (!sOpen) openSearch();
		else if (sInput.value.trim()) submitSearch();
		else closeSearch();
	});
	sForm.addEventListener('keydown', (e) => {
		if (sOpen && e.key === 'Escape' && !e.isComposing) {
			e.preventDefault();
			closeSearch();
		}
	});
}
