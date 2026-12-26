// 键盘、鼠标、滚轮和触屏共用同一组导航动作。
import { ABOUT } from '../../lib/post-rules';
import { ident, root, S } from './core';
import { canSlide, dialog, nextSlide, onEdge } from './cover';
import { cancelLoad } from './load';
import { blocksOf, layout, lists, stageEl } from './list';
import { activeLink, move, phase, switchCat } from './navigation';
import { openArticle, closeArticle, glide, homeButton, jump, readBusy, readerEl, reading } from './reading';
import { openSearch } from './search';
import { save } from './session';
import { cats, neighbor } from './track';

function open() {
	const a = activeLink();
	if (!a) return;
	save();
	openArticle(a.href);
}

export function bindInput(enterHome: () => void, backToCover: () => void) {
	addEventListener('keydown', (e) => {
		if (root.dataset.stage === 'boot' || root.classList.contains('fallback')) return;
		if (e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
		const k = e.key;
		const target = e.target;
		if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select'))) return;
		if (k === 'Escape' && cancelLoad()) {
			e.preventDefault();
			return;
		}
		if (S.stage === 'cover') {
			if (k === 'Enter' || k === ' ' || k === 'ArrowDown' || k === 'PageDown') {
				e.preventDefault();
				enterHome();
			} else if (k === 'ArrowRight' || k === 'ArrowLeft') {
				e.preventDefault();
				if (canSlide()) nextSlide(k === 'ArrowRight' ? 1 : -1);
			}
			return;
		}
		if (S.stage !== 'home') {
			if (k.startsWith('Arrow') || k === ' ') e.preventDefault();
			return;
		}
		const handled = (fn: () => unknown) => {
			e.preventDefault();
			fn();
		};
		if (reading || readBusy) {
			// 阅读时：↑ ↓ 按住平滑滑行，← → 一大段（大半屏）；空格、PageUp/Down 留给浏览器；Esc 回主页
			if (k === 'Escape') handled(() => closeArticle());
			else if (reading && !readBusy) {
				if (k === 'ArrowDown' || k === 'ArrowUp') handled(() => !e.repeat && glide(k === 'ArrowDown' ? 1 : -1));
				else if (k === 'ArrowRight' || k === 'ArrowLeft') handled(() => jump((k === 'ArrowRight' ? 0.8 : -0.8) * readerEl.clientHeight));
			}
			return;
		}
		if (k.startsWith('Arrow') || k === '/') cancelLoad();
		if (k === 'ArrowRight') handled(() => switchCat(neighbor(S.catI, 1), 1));
		else if (k === 'ArrowLeft') handled(() => switchCat(neighbor(S.catI, -1), -1));
		else if (k === 'ArrowDown') handled(() => move(1));
		else if (k === 'ArrowUp') handled(() => move(-1));
		// 按钮、链接用原生 Enter 激活；卡片链接的 click 走下方同一套打开逻辑。
		else if (k === 'Enter' && (target === document.body || target === document.documentElement)) handled(open);
		// 输入框获得焦点时 Esc 由它自己处理（收起搜索框）；其余时候 Esc = 回封面
		else if (k === 'Escape') handled(backToCover);
		else if (k === '/') handled(openSearch);
	});

	homeButton.addEventListener('click', () => closeArticle());
	document.getElementById('back-cover')?.addEventListener('click', () => {
		if (readBusy || reading) return;
		cancelLoad();
		backToCover();
	});

	// 封面上点头像或名字 = 进主页；主页上点头像 = 进 About（回封面用 Esc）
	ident.addEventListener('click', () => {
		if (S.stage === 'cover') enterHome();
		else if (S.stage === 'home') {
			if (cancelLoad()) return;
			if (reading || readBusy) closeArticle();
			else {
				save();
				openArticle(`/${ABOUT}/`);
			}
		}
	});

	// About 卷首的大头像 = banner 上的头像搬下来了，点它同样回主页
	readerEl.addEventListener('click', (e) => {
		if ((e.target as HTMLElement).closest('.ah-av') && reading) closeArticle();
	});

	dialog.addEventListener('click', (e) => {
		if (S.stage === 'cover' && !onEdge()) enterHome();
		e.stopPropagation();
	});

	// 点右边的章节就向右滚到它（哪怕向左绕更近），点左边那一格就向左：和眼睛看到的方向一致
	cats.forEach((c, i) =>
		c.addEventListener('click', () => {
			if (reading || readBusy) return;
			cancelLoad();
			const here = cats[S.catI].getBoundingClientRect().left;
			switchCat(i, c.getBoundingClientRect().left >= here ? 1 : -1);
		}),
	);

	// 点文章块：没选中的先选中，已选中的才进入文章
	stageEl.addEventListener('click', (e) => {
		const li = (e.target as HTMLElement).closest<HTMLElement>('.block');
		if (!li || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
		e.preventDefault();
		if (readBusy || reading || phase !== 'idle' || S.entering || S.stage !== 'home') return;
		const l = lists[S.catI];
		const idx = blocksOf(l).indexOf(li);
		if (idx < 0) return;
		const id = l.dataset.cat!;
		if (idx !== (S.selBy[id] ?? 0)) {
			cancelLoad();
			S.selBy[id] = idx;
			layout(l);
			save();
			return;
		}
		open();
	});

	// 滚轮：封面上向下 = 进主页；主页上文章区上下选，章节行左右切。
	// 滚动量累计起来，每满一格（鼠标滚轮的一格 ≈ 100px）走一步：滚得多就走得多，触控板的小增量也能攒起来。
	// 停下超过一会儿、或者换了方向，就清零，免得上次剩下的零头算进下一次。
	const WHEEL_STEP = 100;
	let wheelAcc = 0;
	let wheelAt = 0;
	addEventListener(
		'wheel',
		(e) => {
			if (e.ctrlKey || e.metaKey) {
				wheelAcc = 0;
				return;
			}
			if (reading || readBusy) return; // 阅读时滚轮用来滚正文
			const now = performance.now();
			if (now - wheelAt > 280) wheelAcc = 0;
			wheelAt = now;
			let dy = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
			if (e.deltaMode === 1) dy *= 40;
			else if (e.deltaMode === 2) dy *= innerHeight;
			if (S.stage === 'cover') {
				if (dy > 8) enterHome();
				return;
			}
			if (S.stage !== 'home') return;
			if (Math.sign(dy) !== Math.sign(wheelAcc)) wheelAcc = 0;
			wheelAcc += dy;
			const n = Math.trunc(wheelAcc / WHEEL_STEP);
			if (!n) return;
			cancelLoad();
			wheelAcc -= n * WHEEL_STEP;
			const s = Math.sign(n) as 1 | -1;
			if ((e.target as HTMLElement).closest('#cats')) {
				let to = S.catI;
				for (let k = 0; k < Math.abs(n); k++) to = neighbor(to, s);
				switchCat(to, s);
			} else move(n);
		},
		{ passive: true },
	);

	// 触屏：上滑 = 下一篇 / 进主页，左右滑 = 切分类（封面上左右滑 = 切幻灯片）
	let start: Touch | undefined;
	addEventListener(
		'touchstart',
		(e) => {
			start = e.touches.length === 1 ? e.touches[0] : undefined;
		},
		{ passive: true },
	);
	addEventListener('touchcancel', () => { start = undefined; }, { passive: true });
	addEventListener(
		'touchend',
		(e) => {
			const first = start;
			start = undefined;
			const end = e.changedTouches[0];
			if (!first || !end || first.identifier !== end.identifier || e.touches.length || e.changedTouches.length !== 1 ||
				reading || readBusy || (window.visualViewport?.scale ?? 1) > 1) return;
			const dx = end.clientX - first.clientX;
			const dy = end.clientY - first.clientY;
			if (Math.max(Math.abs(dx), Math.abs(dy)) < 36) return;
			const horiz = Math.abs(dx) > Math.abs(dy);
			if (S.stage === 'cover') {
				if (!horiz && dy < 0) enterHome();
				else if (horiz && canSlide()) nextSlide(dx < 0 ? 1 : -1);
			} else if (S.stage === 'home') {
				cancelLoad();
				if (horiz) switchCat(neighbor(S.catI, dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
				else move(dy < 0 ? 1 : -1);
			}
		},
		{ passive: true },
	);
}
