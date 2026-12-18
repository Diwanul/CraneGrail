import { applyLang } from '../i18n';
import { UI } from '../../lib/ui';
import { Reader } from '../reader';
import { aboutIn, aboutInstant, aboutOut, aboutPrep, aboutReset, isAbout } from '../about';
import { $, avatarBtn, boot, catsEl, d, EASE_IN, ident, reduce, root, run, S } from './core';
import { ensureList, loadCatalog } from './catalog';
import { blocksIn, blocksOut, lists, noTrans, park, railGrow, railInstant, railShrink, railX, stageEl } from './list';
import { focusActive, phase } from './navigation';
import { rememberPosition } from './progress';
import { closeSearch, restoreSearch } from './search';
import { catIndex, cats, emphasize, emphasizeNow, jumpTo, markCat, slideTo } from './track';

// 在主页里就地打开文章：背景、banner、头像、标示线都不动，只换内容区——
//   收文章卡片（和切章节一样向左收过标示线）→ 章节行淡出 → 标示线拉长到底
//   → 正文在线右边淡入，目录挂到线上。
// 地址栏换成 /<slug>/（history.pushState），返回按钮、后退、Esc 和头像共用退出流程。
// 文章 HTML 取自 /<slug>/ 这一页的 .reader-doc，和直达时看到的是同一份。

export const readerEl = $('#reader');
const tocEl = $('#toc');
export const homeButton = $<HTMLButtonElement>('#reader-home');
// 试看的框线跟随本次站内导航，刷新文章和返回列表都保留。
const scheme = new URLSearchParams(location.search).get('frame');
const preview = scheme ? '?frame=' + encodeURIComponent(scheme) : '';
export let reading: Reader | null = null;
let releasePosition: (() => void) | undefined;
export let readBusy = false;
/** 这次阅读是不是从主页点进来的（决定回主页时是后退还是改地址） */
let openedFromHome = true;
const docCache = new Map<string, Promise<HTMLElement | null>>();

function fetchDoc(href: string) {
	const url = new URL(href, location.href).pathname;
	let p = docCache.get(url);
	if (!p) {
		p = fetch(url)
			.then((r) => (r.ok ? r.text() : Promise.reject(r.status)))
			.then((html) => {
				const doc = new DOMParser().parseFromString(html, 'text/html');
				const article = doc.querySelector<HTMLElement>('.reader-doc');
				// 只缓存正文，释放页面外壳。
				return article ? document.importNode(article, true) : null;
			})
			.catch(() => null);
		docCache.set(url, p);
		// 悬停预取失败后，点击时仍可重试。
		p.then((doc) => {
			if (!doc) docCache.delete(url);
		});
	}
	return p;
}

/** 标示线在阅读时覆盖的纵向范围（目录排在里面） */
// 章节行阅读时也留着，所以目录和正文一样只占文章区（stage）这一段，下面不多留白
const tocSpan = (): [number, number] => {
	const r = stageEl.getBoundingClientRect();
	return [r.top + 40, r.bottom - 24];
};

const infoEl = $('#read-info');
/** 阅读时章节行停在哪一格：文章所属的普通分类（从置顶、最新、搜索进来的也换成它） */
export let readCat = -1;

/** 章节行从 from 换到 to：先收强调、再滑、再放强调（和切章节同一套时序） */
async function ringTo(from: number, to: number) {
	if (to < 0 || to === from) return;
	await emphasize(from, 0);
	markCat(to);
	const here = cats[from].getBoundingClientRect().left;
	await slideTo(to, cats[to].getBoundingClientRect().left >= here ? 1 : -1);
	await emphasize(to, 1);
}

/** 把文章的 .doc-info（标题、日期）挪到章节卡片右边 */
function fillInfo(node: HTMLElement) {
	const src = node.querySelector<HTMLElement>('.doc-info');
	infoEl.replaceChildren(...(src ? [...src.childNodes].map((n) => n.cloneNode(true)) : []));
	readerEl.setAttribute('aria-label', node.dataset.title ?? '');
	avatarBtn.setAttribute('aria-label', UI.back[S.lang]);
}

function focusReader() {
	readerEl.inert = tocEl.inert = false;
	homeButton.hidden = false;
	// 退场卡片在本帧结束前仍可能是 activeElement。只保留用户主动移到搜索框的焦点。
	if (!document.activeElement?.closest('#search')) readerEl.focus({ preventScroll: true });
}

function attachReader(node: HTMLElement) {
	releasePosition = rememberPosition(readerEl, node, () => reading?.build());
	reading = new Reader(readerEl, node, tocEl, railX, tocSpan, reduce);
}

export async function openArticle(href: string, push = true) {
	if (S.stage !== 'home' || S.entering || readBusy) return;
	// 章节还在切换：等它停下再打开，不吞掉这次点击
	while (phase !== 'idle') await new Promise((r) => setTimeout(r, 50));
	if (S.stage !== 'home' || readBusy || reading) return;
	readBusy = true;
	const docP = fetchDoc(href);
	closeSearch();
	catsEl.inert = tocEl.inert = true;
	// 收卡片，同时取文章；其余章节卡片淡去（CSS：html.reading），只留当前这一格
	root.classList.add('reading');
	await blocksOut(lists[S.shownI]);
	const doc = await docP;
	if (!doc) {
		// 取不到（离线等）：退回普通跳转
		location.href = href;
		return;
	}
	const node = doc.cloneNode(true) as HTMLElement;
	applyLang(S.lang, node);
	fillEmail(node);
	if (isAbout(node)) {
		// 上一篇退场时的横移不能影响头像的飞行落点。
		readerEl.style.transform = '';
		aboutPrep(node);
	}
	readerEl.replaceChildren(node);
	readerEl.scrollTop = 0;
	// 从特殊分类进来的：章节行换到文章所属的普通分类
	const want = node.dataset.cat ? catIndex(node.dataset.cat) : -1;
	readCat = want >= 0 ? want : S.catI;
	// About 整页居中，不要标示线：和章节行换格同时收掉
	await Promise.all([ringTo(S.catI, readCat), isAbout(node) && railShrink()]);
	fillInfo(node);
	document.title = `${node.dataset.title ?? ''} · ${document.title.split(' · ').pop()}`;
	if (push) history.pushState({ reading: node.dataset.slug }, '', new URL(href, location.href).pathname + preview);
	attachReader(node);
	// About 卷首：banner 上的头像和名字飞下来放大，称号、座右铭、图标随后淡入。
	// 和正文淡入同时开始；正文这时不横移，否则飞行的落点会差那一段
	const about = isAbout(node);
	await Promise.all([
		run(readerEl, about ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translateX(-18px)' }, { opacity: 1, transform: 'translateX(0)' }], d(420)),
		run(tocEl, [{ opacity: 0 }, { opacity: 1 }], d(420), { delay: d(120) }),
		run(infoEl, [{ opacity: 0, transform: 'translate(-12px, -50%)' }, { opacity: 1, transform: 'translate(0, -50%)' }], d(420), { delay: d(60) }),
		about && aboutIn(node, ident, d),
	]);
	readBusy = false;
	focusReader();
}

/**
 * 阅读区按键滚动，两种：
 *   ↑ ↓  按住滑行：按下起步加速到匀速，一直滑到松手，松手后缓缓停下（不管键盘连发）
 *   ← →  一大段：目标位置累加，朝目标指数逼近，连按也是连续的一条
 * 中途用滚轮或拖滚动条：放手，从当前位置重新算。
 */
const GLIDE_V = 0.75; // 匀速，px/ms
const GLIDE_UP = 220; // 起步到匀速的时间常数，ms
const GLIDE_DOWN = 160; // 松手后减速的时间常数，ms
let glideDir: 0 | 1 | -1 = 0;
let glideV = 0;
let jumpGoal: number | null = null;
let scrollRaf = 0;
/** 上一帧写进去的位置；和实际位置对不上 = 别人（滚轮、滚动条）动过 */
let scrollMine = 0;
let scrollPos = 0;
let scrollT = 0;

function scrollStop() {
	cancelAnimationFrame(scrollRaf);
	scrollRaf = 0;
	glideV = 0;
	jumpGoal = null;
}

function scrollFrame(now: number) {
	const dt = Math.min(50, now - scrollT);
	scrollT = now;
	if (Math.abs(readerEl.scrollTop - scrollMine) > 2) return scrollStop();
	const max = readerEl.scrollHeight - readerEl.clientHeight;
	if (jumpGoal !== null) {
		const left = jumpGoal - scrollPos;
		scrollPos = Math.abs(left) < 0.5 ? jumpGoal : scrollPos + left * (1 - Math.exp(-dt / 70));
		if (scrollPos === jumpGoal) jumpGoal = null;
	} else {
		const want = glideDir * GLIDE_V;
		glideV += (want - glideV) * (1 - Math.exp(-dt / (glideDir ? GLIDE_UP : GLIDE_DOWN)));
		scrollPos += glideV * dt;
	}
	scrollPos = Math.min(max, Math.max(0, scrollPos));
	readerEl.scrollTop = scrollPos;
	scrollMine = readerEl.scrollTop;
	const atEdge = (scrollPos <= 0 && glideV < 0) || (scrollPos >= max && glideV > 0);
	if (jumpGoal === null && !glideDir && (Math.abs(glideV) < 0.01 || atEdge)) return scrollStop();
	scrollRaf = requestAnimationFrame(scrollFrame);
}

function scrollKick() {
	if (scrollRaf) return;
	scrollPos = scrollMine = readerEl.scrollTop;
	scrollT = performance.now();
	scrollRaf = requestAnimationFrame(scrollFrame);
}

export function glide(dir: 0 | 1 | -1) {
	glideDir = dir;
	if (!dir) return;
	if (reduce) {
		readerEl.scrollTop += dir * 100;
		return;
	}
	jumpGoal = null;
	scrollKick();
}

export function jump(delta: number) {
	const max = readerEl.scrollHeight - readerEl.clientHeight;
	if (reduce) {
		readerEl.scrollTop = Math.min(max, Math.max(0, readerEl.scrollTop + delta));
		return;
	}
	glideV = 0;
	const from = scrollRaf ? (jumpGoal ?? scrollPos) : readerEl.scrollTop;
	jumpGoal = Math.min(max, Math.max(0, from + delta));
	scrollKick();
}

addEventListener('keyup', (e) => {
	if ((e.key === 'ArrowDown' && glideDir === 1) || (e.key === 'ArrowUp' && glideDir === -1)) glide(0);
});
addEventListener('blur', () => glide(0));

/** 正在读的是 About 版式（没有标示线） */
export const aboutNow = () => !!reading && isAbout(readerEl.querySelector<HTMLElement>('.reader-doc'));

export async function closeArticle(pop = false) {
	if (!reading || readBusy) return;
	readBusy = true;
	closeSearch();
	homeButton.hidden = true;
	// 直达正文时，无需等待或请求列表。首次返回主页再加载，失败则走普通首页。
	if (!openedFromHome) {
		if (!(await loadCatalog())) {
			location.assign('/');
			return;
		}
		restoreSearch();
		ensureList(S.shownI);
	}
	glideDir = 0;
	scrollStop();
	releasePosition?.();
	releasePosition = undefined;
	readerEl.inert = tocEl.inert = true;
	const doc = readerEl.querySelector<HTMLElement>('.reader-doc');
	const wasAbout = isAbout(doc);
	if (wasAbout && readerEl.scrollTop < 40) await aboutOut(doc, ident, d);
	await Promise.all([
		run(readerEl, [{ opacity: 1, transform: 'translateX(0)' }, { opacity: 0, transform: 'translateX(-18px)' }], d(300), { easing: EASE_IN }),
		run(tocEl, [{ opacity: 1 }, { opacity: 0 }], d(240), { easing: EASE_IN }),
		run(infoEl, [{ opacity: 1 }, { opacity: 0 }], d(240), { easing: EASE_IN }),
	]);
	infoEl.replaceChildren();
	// 卷首滚出屏幕了就不飞：头像和名字在 banner 上直接淡回来
	if (ident.style.visibility === 'hidden') {
		aboutReset(ident);
		run(ident, [{ opacity: 0 }, { opacity: 1 }], d(300));
	}
	reading.destroy();
	reading = null;
	readerEl.replaceChildren();
	readerEl.removeAttribute('aria-label');
	avatarBtn.setAttribute('aria-label', UI.about[S.lang]);
	root.classList.remove('reading');
	// 章节行回到进来之前的那一格
	await ringTo(readCat, S.catI);
	readCat = -1;
	document.title = document.title.split(' · ').pop() ?? document.title;
	if (!pop) {
		// 从主页点进来的：后退一格回到「/」。直达的文章页（刷新、外链）：没有可退的那一格，原地改地址
		if (openedFromHome) history.back();
		else history.replaceState(null, '', '/' + preview);
	}
	openedFromHome = true;
	catsEl.inert = false;
	const L = lists[S.shownI];
	park(L);
	if (wasAbout) await railGrow();
	await blocksIn(L);
	noTrans(L, false);
	readBusy = false;
	focusActive();
}

/** 邮箱：HTML 里只有占位，用户名和域名在 boot 里分开放，运行时才拼起来 */
function fillEmail(scope: ParentNode) {
	if (!boot.email) return;
	const addr = boot.email.user + '@' + boot.email.domain;
	for (const a of scope.querySelectorAll<HTMLAnchorElement>('a[data-email]')) {
		a.href = 'mailto:' + addr;
		const t = a.querySelector('[data-email-text]');
		if (t) t.textContent = addr;
	}
}

/** 文章页启动：阅读区里已经有服务端渲染好的文章，接上目录、标题和状态 */
export function startReading() {
	const node = readerEl.querySelector<HTMLElement>('.reader-doc');
	if (!node) return;
	fillEmail(node);
	root.classList.add('reading');
	if (isAbout(node)) {
		aboutInstant(ident);
		railInstant(0);
	}
	openedFromHome = false;
	history.replaceState({ reading: node.dataset.slug }, '', location.pathname + preview + location.hash);
	catsEl.inert = true;
	lists[S.shownI].inert = true;
	const want = node.dataset.cat ? catIndex(node.dataset.cat) : -1;
	readCat = want >= 0 ? want : S.catI;
	if (readCat !== S.catI) {
		markCat(readCat);
		jumpTo(readCat);
		emphasizeNow(readCat);
	}
	fillInfo(node);
	infoEl.style.opacity = '1';
	readerEl.style.opacity = '1';
	tocEl.style.opacity = '1';
	attachReader(node);
	focusReader();
}

// 浏览器后退 / 前进
addEventListener('popstate', (e) => {
	const st = e.state as { reading?: string } | null;
	if (reading && !st?.reading) closeArticle(true);
	else if (!reading && st?.reading) openArticle(`/${st.reading}/`, false);
});

// .stage 是 overflow: hidden，但文章卡片列会把它撑出可滚动的范围。浏览器的 scrollIntoView、
// 页内锚点、焦点移动都可能把它滚走，整个阅读区就被顶上去（下边界跑到屏幕中间）。它永远不该滚
stageEl.addEventListener('scroll', () => {
	if (stageEl.scrollTop || stageEl.scrollLeft) stageEl.scrollTo(0, 0);
});

// 鼠标悬停在已选中的卡片上时就先取文章，点开时几乎不用等
stageEl.addEventListener('pointerover', (e) => {
	const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('.block.active a');
	if (a) fetchDoc(a.href);
});
