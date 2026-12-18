// 默认框线为 N4。按实际尺寸生成笔画，封面、列表和阅读页共用。
import { Ink, InkGroup, type Plan, type Pt, type Seg, smooth } from '../ink';
import type { Artwork } from './frame-art';
import type { FrameStudy } from './frame-studies';
import { vaultEcho } from './frame-vault';

let study: FrameStudy = vaultEcho;
export let artwork: Artwork | undefined;
export function setFrameStudy(value?: FrameStudy | Artwork) {
	study = value && 'corner' in value ? value : vaultEcho;
	artwork = value && 'tile' in value ? value : undefined;
}

export const P = (x: number, y: number): Pt => ({ x, y });

export type Strand = {
	pts: Pt[];
	/** 默认经过所有点。需要精确控制曲率时可指定曲线构造函数。 */
	curve?: (points: Pt[]) => Seg[];
	/** 最大半宽（px） */
	w: number;
	from: number;
	to: number;
	grow?: number;
	lead?: number;
	origin?: number;
	/** 双臂角的横、竖笔分别配对，避免选中态新增的横笔挤占竖笔的位置。 */
	vertical?: boolean;
};

export function place(svg: SVGSVGElement | SVGGElement, strands: Strand[], map: (q: Pt) => Pt, cls = 'ink', wk = 1) {
	return strands.map((s) => ({
		ink: new Ink(
			svg,
			{
				segs: (s.curve ?? smooth)(s.pts.map(map)),
				width: s.w * wk,
				grow: s.grow === undefined ? undefined : s.grow * wk,
				lead: s.lead === undefined ? undefined : s.lead * wk,
				origin: s.origin,
			},
			cls,
		),
		from: s.from,
		to: s.to,
	}));
}

export type CornerSpec = {
	/** 横边长 */
	top: number;
	/** 竖边长 */
	side: number;
	/** 角尖长度，依次用于封面、选中文章、普通文章和章节。 */
	tip: 22 | 12 | 9 | 8;
};

/**
 * 把一个角放到 (x, y)，dx / dy = ±1 表示横边、竖边伸展的方向
 * （右上角：dx = -1, dy = 1；右下角：dx = -1, dy = -1）。
 */
export function placeCorner(svg: SVGSVGElement | SVGGElement, c: CornerSpec, x: number, y: number, dx: 1 | -1, dy: 1 | -1, cls = 'ink'): Plan[] {
	return place(svg, study.corner(c, dx, dy), (q) => P(x + dx * q.x, y + dy * q.y), cls);
}

export function pendant(): Strand[] {
	return study.pendant();
}

/**
 * 挂在竖线上的标记：尖朝左，底边压在竖线上（原点 = 竖线上那一点）。
 * level：'big' 当前文章，'cat' 当前章节，'small' 非当前文章，'tiny' 非当前章节
 */
export function marker(level: 'big' | 'cat' | 'small' | 'tiny'): Strand[] {
	return study.marker(level);
}

export const dialogCorner = (top: number, side: number): CornerSpec => ({ top, side, tip: 22 });
export const activeCardCorner = (top: number, side: number): CornerSpec => ({ top, side, tip: 12 });
export const cardCorner = (top: number, side: number): CornerSpec => ({ top, side, tip: 9 });
export const catCorner = (top: number, side: number): CornerSpec => ({ top, side, tip: 8 });

/** 左边的标示线，由下往上写。 */
export function railStroke(svg: SVGSVGElement, x: number, top: number, foot: number, width: number) {
	const w = (width / 2 + .5) * (artwork ? .62 : study.railWeight ?? 1.6);
	return place(svg, [{
		w, from: 0, to: 1, grow: Math.max(60, (foot - top) * .2), lead: 30,
		pts: [P(x, foot), P(x, top)],
	}], (q) => q);
}

/** 右角有两个独立的量。进出场控制书写和横移，换选只控制笔形。 */
function cardCorners(svg: SVGSVGElement, w: number, h: number, morph: boolean) {
	const right = document.createElementNS('http://www.w3.org/2000/svg', 'g');
	svg.appendChild(right);
	const base = cardCorner(Math.min(w * .2, 150), h * .24);
	const accent = activeCardCorner(Math.min(w * .36, 300), h * .24);
	const off = new InkGroup();
	const on = new InkGroup();
	const shape = new InkGroup();
	for (const dy of [1, -1] as const) {
		const map = (q: Pt) => P(w - q.x, (dy === 1 ? 0 : h) + dy * q.y);
		const normal = study.corner(base, -1, dy);
		const selected = study.corner(accent, -1, dy);
		const plain = place(right, normal, map);
		const full = place(right, selected, map);
		off.plans.push(...plain);
		on.plans.push(...full);
		if (!morph) continue;
		// 同一臂上先画共用的主线，选中时才有的肋线和尖角排在后面。
		let j = 0;
		for (const [i, stroke] of full.entries()) {
			if (normal[j] && normal[j].vertical === selected[i].vertical) {
				const draw = plain[j++].ink.transitionTo(stroke.ink);
				shape.plans.push({ ink: { draw }, from: 0, to: 1 });
			} else {
				// 保留错开的起笔时间，跟主线同时收锋，避免内肋一度长过主线。
				shape.plans.push({ ...stroke, to: 1 });
			}
		}
	}
	return (active: boolean, progress: number, speed: number) => {
		if (morph && speed && progress === 1) {
			// 和 home-main.css 里卡片的位移、缩放同时结束。中途反向从当前形态接着走。
			shape.to(Number(active), 340 / speed);
			return;
		}
		shape.stop();
		shape.g = Number(active);
		(active ? off : on).draw(0);
		(active ? on : off).draw(progress);
		right.setAttribute('transform', `translate(${((1 - progress) ** 3 * (12 - w)).toFixed(1)} 0)`);
	};
}

/** 左边标记沿用原有的书写时序，整幅构图试稿仍在原位展开。 */
export function cardStrokes(svg: SVGSVGElement, w: number, h: number, inset: number) {
	const art = artwork;
	const ms = study.selectionMs;
	const corners = art ? null : cardCorners(svg, w, h, !!ms);
	function paint(active: boolean) {
		if (art) return new InkGroup(art.tile(svg, w, h, inset, active, false));
		return new InkGroup(place(svg, marker(active ? 'big' : 'small'), (q) => P(-inset + q.x, h * .5 + q.y)));
	}
	const on = paint(true);
	const off = paint(false);
	return (active: boolean, progress: number, speed = 0) => {
		corners?.(active, progress, speed);
		const show = active ? on : off;
		const hide = active ? off : on;
		if (ms && speed > 0 && progress === 1 && corners) {
			hide.to(0, ms * .52 / speed);
			show.to(1, ms / speed);
			return;
		}
		hide.stop();
		show.stop();
		if (hide.g) hide.draw(0);
		show.draw(progress);
	};
}
