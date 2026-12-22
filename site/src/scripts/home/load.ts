import { UI } from '../../lib/ui';
import { $, root, S } from './core';
import { railX, stageEl } from './list';

const notice = $('#load-notice');
const status = $('[role=status]', notice);
const retry = $<HTMLButtonElement>('#load-retry');
const link = $<HTMLAnchorElement>('#load-link');
const cancel = $('#load-cancel');
let active: AbortController | undefined;
let onCancel: (() => void) | undefined;
let timer = 0;

/** 宽屏放在标示线左侧，窄屏用离选中项较远的一端，避免遮住正在打开的标题。 */
function placeNotice() {
	if (notice.hidden) return;
	const stage = stageEl.getBoundingClientRect();
	const card = !root.classList.contains('reading') && S.stage === 'home'
		? stageEl.querySelector('.list:not([hidden]) .block.active')?.getBoundingClientRect()
		: null;
	const half = notice.offsetHeight / 2 + 4;
	const space = railX() - 18;
	const center = card ? (card.top + card.bottom) / 2 : stage.bottom;
	if (card && space >= notice.offsetWidth + 10) {
		notice.style.top = `${center}px`;
		notice.style.left = `${space - notice.offsetWidth / 2}px`;
	} else {
		const above = center >= stage.top + stage.height / 2;
		notice.style.top = `${above ? stage.top + half : stage.bottom - half}px`;
		notice.style.left = '50%';
	}
}

window.addEventListener('resize', placeNotice);

/** 加载和退场分开。取消时只中止正在等待的请求，迟到的响应不能触发导航。 */
export function cancelLoad(restore = true) {
	if (!active) return false;
	clearTimeout(timer);
	active.abort();
	active = undefined;
	notice.hidden = true;
	retry.onclick = null;
	if (restore) onCancel?.();
	onCancel = undefined;
	return true;
}

cancel.addEventListener('click', () => cancelLoad());

export async function waitForPage<T>(
	href: string,
	load: (signal: AbortSignal) => Promise<T | null>,
	again: () => void,
	restore?: () => void,
): Promise<T | null> {
	const visible = !notice.hidden;
	cancelLoad(false);
	const task = new AbortController();
	active = task;
	onCancel = restore;
	link.href = href;
	retry.hidden = true;
	retry.onclick = null;
	const show = () => {
		if (active !== task) return;
		status.textContent = UI.loading[S.lang];
		notice.hidden = false;
		placeNotice();
	};
	if (visible) show();
	else timer = window.setTimeout(show, 300);
	const result = await load(task.signal).catch(() => null);
	if (active !== task) return null;
	clearTimeout(timer);
	if (result) {
		active = undefined;
		onCancel = undefined;
		notice.hidden = true;
	} else {
		status.textContent = UI.loadError[S.lang];
		retry.hidden = notice.hidden = false;
		retry.onclick = again;
		placeNotice();
	}
	return result;
}
