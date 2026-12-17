import { isArticle } from '../../lib/post-rules';

// 只保存位置。宽度或字号改变时优先回到原段落，正文结构变化时按全文进度恢复。
type Position = { ratio: number; count: number; index: number; offset: number };

function load(key: string): Position | null {
	try {
		const p = JSON.parse(localStorage.getItem(key) ?? 'null');
		if (p && Number.isFinite(p.ratio) && p.ratio > 0 && p.ratio <= 1) return p;
	} catch {
		// 浏览器禁用存储，或记录已损坏。
	}
	return null;
}

function capture(box: HTMLElement, blocks: HTMLCollection, max: number): Position {
	const ratio = Math.min(1, box.scrollTop / max);
	const top = box.getBoundingClientRect().top;
	// 用段首到下一段段首的距离，包含段落之间的空白。
	let index = -1;
	let start = top - box.scrollTop;
	let end = start + box.scrollHeight;
	for (let i = 0; i < blocks.length; i++) {
		const y = blocks[i].getBoundingClientRect().top;
		if (y > top) {
			end = y;
			break;
		}
		index = i;
		start = y;
	}
	return { ratio, count: blocks.length, index, offset: (top - start) / Math.max(1, end - start) };
}

function restore(box: HTMLElement, blocks: HTMLCollection, p: Position) {
	const max = box.scrollHeight - box.clientHeight;
	const { index, offset } = p;
	if (p.ratio === 1 || p.count !== blocks.length || !Number.isInteger(index) || index < -1 || index >= blocks.length ||
		!Number.isFinite(offset) || offset < 0 || offset > 1) {
		box.scrollTop = p.ratio * max;
		return;
	}
	const origin = box.getBoundingClientRect().top - box.scrollTop;
	const start = blocks[index]?.getBoundingClientRect().top ?? origin;
	const end = blocks[index + 1]?.getBoundingClientRect().top ?? origin + box.scrollHeight;
	box.scrollTop = start - origin + offset * (end - start);
}

/** 列表进入和直达页共用。关闭文章前调用返回的函数，避免把下一篇的位置记到这一篇。 */
export function rememberPosition(box: HTMLElement, doc: HTMLElement, reflow: () => void) {
	const slug = doc.dataset.slug;
	const key = slug && isArticle(slug) ? 'reading:v1:' + slug : null;
	const blocks = doc.querySelector('.doc-body')!.children;
	const saved = key && !location.hash ? load(key) : null;
	const controller = new AbortController();
	const { signal } = controller;
	let timer = 0;
	let moved = false;
	let last = box.scrollTop;

	function resume() {
		if (saved && !moved && box.scrollTop === last) {
			restore(box, blocks, saved);
			last = box.scrollTop;
		}
	}

	function save() {
		clearTimeout(timer);
		if (!key || (timer === 0 && box.scrollTop === last)) return;
		timer = 0;
		last = box.scrollTop;
		const max = box.scrollHeight - box.clientHeight;
		if (max <= 0) return;
		try {
			if (box.scrollTop <= 0) localStorage.removeItem(key);
			else localStorage.setItem(key, JSON.stringify(capture(box, blocks, max)));
		} catch {
			// 无存储权限或配额不足时，继续正常阅读。
		}
	}

	function refresh() {
		if (signal.aborted) return;
		resume();
		reflow();
	}

	// 字体加载时浏览器自身的滚动锚定会再次移动正文，和段落定位叠加。读者接手后恢复默认行为。
	if (saved) box.style.overflowAnchor = 'none';
	resume();
	document.fonts.ready.then(refresh);
	doc.addEventListener('load', (event) => {
		if (event.target instanceof HTMLImageElement) refresh();
	}, { capture: true, signal });
	if (key) {
		box.addEventListener('scroll', () => {
			if (box.scrollTop === last) return;
			moved = true;
			box.style.overflowAnchor = '';
			last = box.scrollTop;
			clearTimeout(timer);
			timer = window.setTimeout(save, 250);
		}, { passive: true, signal });
		window.addEventListener('pagehide', save, { signal });
		document.addEventListener('visibilitychange', () => { if (document.hidden) save(); }, { signal });
	}
	return () => {
		save();
		controller.abort();
		box.style.overflowAnchor = '';
	};
}
