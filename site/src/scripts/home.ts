// 组装各模块，负责启动、封面与主页之间的过渡、尺寸变化。
import { applyLang } from './i18n';
import { $$, boot, catsEl, d, EASE_IN, home, ident, root, run, S, setStage, wait } from './home/core';
import { ensureList, loadCatalog } from './home/catalog';
import { buildFrame, buildNext, coverHidden, coverIn, coverOut, firstCover, hasCover, initSlide, placeIdent, redrawCover, schedule, unschedule } from './home/cover';
import { setFrameStudy } from './home/frame';
import { bindInput } from './home/input';
import { waitForPage } from './home/load';
import { blocksIn, blocksOut, buildRail, cardsInstant, layout, lists, noTrans, park, railGrow, railInstant, railShrink, rebuildCards } from './home/list';
import { focusActive, phase } from './home/navigation';
import { aboutNow, closeArticle, readBusy, readCat, reading, startReading } from './home/reading';
import { bindSearch, closeSearch, restoreSearch, showSearch } from './home/search';
import { restoreSession, save, saved } from './home/session';
import { buildCatFrames, emphasizeNow, jumpTo, markCat, railFoot, searchCard } from './home/track';

const bannerLines = $$<SVGPathElement>('.bl');
const sides = $$('.side');

async function bannerIn() {
	await Promise.all(bannerLines.map((p) => run(p, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], d(440))));
	await Promise.all([
		...sides.map((s) => run(s, [{ opacity: 0, transform: 'translateY(-14px)' }, { opacity: 1, transform: 'translateY(0)' }], d(340))),
		run(catsEl, [{ opacity: 0 }, { opacity: 1 }], d(340)),
	]);
}

async function bannerOut() {
	await Promise.all([
		...sides.map((s) => run(s, [{ opacity: 1, transform: 'translateY(0)' }, { opacity: 0, transform: 'translateY(-14px)' }], d(300), { easing: EASE_IN })),
		run(catsEl, [{ opacity: 1 }, { opacity: 0 }], d(300), { easing: EASE_IN }),
	]);
	await Promise.all(bannerLines.map((p) => run(p, [{ strokeDashoffset: 0 }, { strokeDashoffset: 1 }], d(420), { easing: EASE_IN })));
}

// ---------------------------------------------------------------- 封面 ⇄ 主页

let ready: Promise<boolean> | undefined;

function fallback() {
	setStage('busy');
	root.classList.add('fallback');
	home.inert = false;
}

async function prepareHome() {
	// 已在首页时直接保留静态入口，失效的索引不能反复触发刷新。
	if (await loadCatalog() !== true) return false;
	restoreSearch();
	ensureList(S.catI);
	return true;
}

/** 刷新或站内返回时，索引尚未就绪也能浏览静态列表。 */
function restoreHome() {
	if (boot.open) return false;
	// 版本过期时直接回主页。来源被浏览器隐藏或禁用存储也不重播封面。
	if (location.hash === '#home') {
		history.replaceState(history.state, '', location.pathname + location.search);
		return true;
	}
	if (!saved) return false;
	const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
	if (nav?.type === 'reload' || nav?.type === 'back_forward') return true;
	try {
		return !!document.referrer && new URL(document.referrer).origin === location.origin;
	} catch {
		return false;
	}
}

async function enterHome() {
	if (S.stage !== 'cover') return;
	setStage('busy');
	unschedule();
	if (ready) {
		const ok = await waitForPage('/', async () => ({ indexed: await ready }), enterHome, () => {
			if (!hasCover) return fallback();
			setStage('cover');
			schedule();
		});
		if (!ok) return;
		if (!ok.indexed) return fallback();
		ready = undefined;
	}
	S.entering = true;
	const L = lists[S.catI];
	park(L);
	const dim = hasCover ? coverOut() : Promise.resolve();
	if (hasCover) await wait(d(330));
	setStage('home');
	const banner = bannerIn();
	root.classList.add('show-home');
	await wait(d(150));
	await Promise.all([dim, banner, railGrow(), blocksIn(L)]);
	home.inert = false;
	noTrans(L, false);
	S.entering = false;
	focusActive();
}

async function backToCover() {
	if (!hasCover || S.stage !== 'home' || phase !== 'idle' || S.entering) return;
	setStage('busy');
	closeSearch();
	home.inert = true;
	await blocksOut(lists[S.catI]);
	await railShrink();
	root.classList.remove('show-home');
	await bannerOut();
	setStage('cover');
	await coverIn();
}

/** 不放动画，直接摆成主页的样子（刷新、后退、站内返回） */
function instantHome() {
	if (hasCover) coverHidden();
	bannerLines.forEach((p) => (p.style.strokeDashoffset = '0'));
	sides.forEach((s) => (s.style.opacity = '1'));
	catsEl.style.opacity = '1';
	railInstant(1);
	root.classList.add('show-home');
	const L = lists[S.catI];
	noTrans(L, true);
	if (!boot.open) {
		layout(L);
		cardsInstant(L);
		requestAnimationFrame(() => noTrans(L, false));
	}
	home.inert = false;
	setStage('home');
	focusActive();
}

let resizeT = 0;
function resizeHome() {
	if (root.dataset.stage === 'boot' || root.classList.contains('fallback')) return;
	// 转屏可能恰好落在收框或滑动中途。等过渡结束再按最终尺寸重建整套框线。
	if (S.stage === 'busy' || S.entering || phase !== 'idle' || readBusy) {
		resizeT = window.setTimeout(resizeHome, 120);
		return;
	}
	// 阅读时展示文章所属的分类。S.catI 仍指向返回主页时要恢复的那一列。
	const current = readCat >= 0 ? readCat : S.catI;
	jumpTo(current);
	buildCatFrames();
	markCat(current);
	emphasizeNow(current);
	buildRail(railFoot());
	railInstant(S.stage === 'home' && !aboutNow() ? 1 : 0);
	if (reading) {
		reading.build();
		return;
	}
	const L = lists[S.catI];
	noTrans(L, true);
	layout(L);
	rebuildCards(L);
	requestAnimationFrame(() => noTrans(L, false));
}

addEventListener('resize', () => {
	clearTimeout(resizeT);
	resizeT = window.setTimeout(() => {
		redrawCover();
		resizeHome();
	}, 120);
});

// ---------------------------------------------------------------- 启动

async function start() {
	S.lang = 'zh';
	applyLang(S.lang);
	restoreSession();
	const scheme = new URLSearchParams(location.search).get('frame');
	// N4 随页面脚本加载，原先的 ?frame=vault-echo 链接无需再加载试稿。
	if (scheme && scheme !== 'vault-echo') {
		try {
			if (scheme === 'classic') {
				const { classic } = await import('./home/frame-classic');
				setFrameStudy(classic);
			} else if (['jade', 'orchid', 'orbit'].includes(scheme)) {
				const { studies } = await import('./home/frame-studies');
				setFrameStudy(studies.get(scheme));
			} else if (['cut', 'turn', 'chord', 'sweep'].includes(scheme)) {
				const { lines } = await import('./home/frame-lines');
				setFrameStudy(lines.get(scheme));
			} else if (['thorn', 'vault', 'vault-light', 'vault-clean', 'vault-point', 'eaves', 'fret'].includes(scheme)) {
				const { pairs } = await import('./home/frame-pairs');
				setFrameStudy(pairs.get(scheme));
			} else if (['ridge', 'vermilion', 'folio', 'dream'].includes(scheme)) {
				const { designs } = await import('./home/frame-art');
				setFrameStudy(designs.get(scheme));
			}
		} catch {
			// 预览资源不可用时继续使用 N4。
		}
	}
	bindInput(enterHome, backToCover);
	bindSearch(async (query) => {
		while (readBusy) await wait(30);
		if (reading) await closeArticle(false, query);
		else showSearch(query);
	});
	// 站内回来接着用原来那张；第一次进来随机挑一张
	const back = saved && Number.isInteger(saved.slide) && saved.slide >= 0 && saved.slide < boot.slides.length;
	if (hasCover) initSlide(back ? saved!.slide : null);
	S.shownI = S.catI;
	// 封面图与索引并行加载。恢复搜索时，在初始化章节环之前预留第 0 格。
	if (S.query) searchCard.hidden = false;
	if (!boot.open) ready = prepareHome().catch(() => false);
	const restore = restoreHome();
	if (restore && !(await ready)) return fallback();
	lists.forEach((x, i) => (x.hidden = i !== S.catI));
	home.inert = true;
	setStage('busy');
	placeIdent();
	buildFrame();
	buildNext();
	jumpTo(S.catI);
	buildCatFrames();
	markCat(S.catI);
	emphasizeNow(S.catI);
	buildRail(railFoot());

	if (boot.open) {
		// 文章页（/<slug>/、/about/）：文章已经在阅读区里，直接摆成主页 + 阅读模式，不放封面
		instantHome();
		startReading();
	} else if (restore) {
		instantHome();
	} else if (!hasCover) {
		setStage('cover');
		run(ident, [{ opacity: 0 }, { opacity: 1 }], d(600)).then(enterHome);
	} else {
		setStage('cover');
		firstCover(ident);
	}
	save();
}
start().catch((error) => {
	console.error(error);
	fallback();
});
