// 章节环与文章列的切换时序。重复输入时接管当前动画。
import { $, avatarBtn, d, EASE, home, run, S } from './core';
import { ensureList } from './catalog';
import { blocksIn, blocksOf, blocksOut, bounceV, freezeBlocks, layout, lists, noTrans, park, railGrow, railShrink } from './list';
import { save } from './session';
import { addSearchCard, emphasize, markCat, searchCard, slideTo } from './track';

// 顺序：收文章 → 收标示线 → 章节行滑到目标 → 出标示线 → 出文章。
//   收的阶段再按：只改目标，收完直接滑向最新的目标；
//   滑的途中再按：小车改道，速度连续（见 track.ts）；
//   出的阶段再按：文章和标示线停在当前帧，从这里开始收。
export let phase: 'idle' | 'out' | 'emphOut' | 'slide' | 'emphIn' | 'in' = 'idle';
/** 当前这一列的内容被换掉了（新的搜索），即使目标没变也要收了再出 */
let dirty = false;
/** 切换循环里的额外工作（搜索卡片滑入）在滑动开始前要等它 */
let beforeSlide: Promise<void> | null = null;

/** 最近一次切换的方向：环上沿这个方向滑（-1 左、1 右、0 走近路） */
let dir = 0;

function interrupt() {
	if (phase === 'in') {
		freezeBlocks(lists[S.shownI]);
		railShrink(); // 接管还在长的标示线，循环里会接着收
	} else if (phase === 'slide') {
		// 还在滑：直接改道，速度连续
		markCat(S.catI);
		slideTo(S.catI, dir);
	} else if (phase === 'emphIn') {
		// 刚到站正在放大：不等它放完，从当前程度收回去，循环接着滑向新目标
		emphasize(S.shownI === S.catI ? S.catI : -1, 0);
	}
	// out / emphOut：只改目标，收完会直接滑向最新的目标
}

async function cycle() {
	if (phase !== 'idle') return interrupt();
	do {
		dirty = false;
		phase = 'out';
		const A = lists[S.shownI];
		await blocksOut(A);
		await railShrink();

		if (beforeSlide) await beforeSlide;
		// 当前章节先收起强调（缩小、去框），再滑；到了目标格再放大、加框——不和滑动同时进行。
		// 放大途中目标又变了：从当前程度收回、接着滑，直到放大完成时目标没再变
		let to = S.catI;
		for (;;) {
			phase = 'emphOut';
			await emphasize(-1, 0);
			phase = 'slide';
			do {
				to = S.catI;
				markCat(to);
				await slideTo(to, dir);
			} while (S.catI !== to);
			phase = 'emphIn';
			await emphasize(to, 1);
			if (S.catI === to) break;
		}

		ensureList(to);
		const B = lists[to];
		if (B !== A) A.hidden = true;
		B.hidden = false;
		S.shownI = to;
		park(B);

		phase = 'in';
		await railGrow();
		if (S.catI !== S.shownI || dirty) continue;
		await blocksIn(B);
	} while (S.catI !== S.shownI || dirty);
	noTrans(lists[S.shownI], false);
	phase = 'idle';
	focusActive();
}

/** 切到第 to 个章节；d = 方向（键盘、滚轮给 ±1，点卡片给 0 走近路） */
export function switchCat(to: number, d = 0) {
	if (S.stage !== 'home' || S.entering) return;
	if (to < 0 || to === S.catI) return;
	dir = d;
	S.catI = to;
	save();
	cycle();
}

export function move(dir: number) {
	if (S.stage !== 'home' || phase !== 'idle' || S.entering) return;
	const l = lists[S.catI];
	const id = l.dataset.cat!;
	const cur = S.selBy[id] ?? 0;
	const next = Math.max(0, Math.min(blocksOf(l).length - 1, cur + dir));
	if (next === cur) return bounceV(l, Math.sign(dir));
	S.selBy[id] = next;
	layout(l);
	focusActive();
	save();
}

export const activeLink = () => lists[S.catI].querySelector<HTMLAnchorElement>('.block.active a');

export function focusActive() {
	if (S.stage !== 'home' || document.activeElement === $('#search-input')) return;
	const a = activeLink();
	if (a && (document.activeElement === document.body || document.activeElement === avatarBtn ||
		home.contains(document.activeElement) || document.activeElement?.closest('#load-notice'))) a.focus({ preventScroll: true });
}

export function showResults() {
	if (searchCard.hidden) {
		// 「搜索」插进环里当前章节的前面一格（左边那格），从屏幕左边外滑进来；
		// 在收文章的同时进行，赶在章节行开始滑动前到位，滑动一口气直达「搜索」
		addSearchCard();
		const r = searchCard.getBoundingClientRect();
		beforeSlide = run(searchCard, [{ translate: `${-(r.right + 40)}px 0` }, { translate: '0 0' }], d(phase === 'idle' ? 380 : 260), { easing: EASE }).then(() => {
			beforeSlide = null;
		});
	}
	dirty = S.shownI === 0;
	dir = 0;
	S.catI = 0;
	save();
	cycle();
}
