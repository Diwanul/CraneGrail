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
};

export function place(svg: SVGSVGElement | SVGGElement, strands: Strand[], map: (q: Pt) => Pt, cls = 'ink', wk = 1): Plan[] {
	return strands.map((s) => ({
		ink: new Ink(
			svg as SVGSVGElement,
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

/** 整幅构图在原位展开。笔画式的右角单独分组，跟随书写进度向右移动。 */
export function cardStrokes(svg: SVGSVGElement, w: number, h: number, inset: number) {
	const art = artwork;
	const right = art ? null : document.createElementNS('http://www.w3.org/2000/svg', 'g');
	if (right) svg.appendChild(right);
	function paint(active: boolean) {
		if (art) return new InkGroup(art.tile(svg, w, h, inset, active, false));
		const spec = active
			? activeCardCorner(Math.min(w * .36, 300), h * .24)
			: cardCorner(Math.min(w * .2, 150), h * .24);
		return new InkGroup([
			...placeCorner(right!, spec, w, 0, -1, 1),
			...placeCorner(right!, spec, w, h, -1, -1),
			...place(svg, marker(active ? 'big' : 'small'), (q) => P(-inset + q.x, h * .5 + q.y)),
		]);
	}
	const on = paint(true);
	const off = paint(false);
	const ms = study.selectionMs;
	return (active: boolean, progress: number, speed = 0) => {
		const show = active ? on : off;
		const hide = active ? off : on;
		// 只有整张已经展开时才单独换笔。折叠、重排、减少动态效果时直接接管当前帧。
		if (ms && speed > 0 && progress === 1 && right) {
			hide.to(0, ms * .52 / speed);
			show.to(1, ms / speed);
			return;
		}
		hide.stop();
		show.stop();
		if (hide.g) hide.draw(0);
		show.draw(progress);
		right?.setAttribute('transform', `translate(${((1 - progress) ** 3 * (12 - w)).toFixed(1)} 0)`);
	};
}
