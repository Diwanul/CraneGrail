import type { Strand } from './frame';
import type { FrameStudy } from './frame-studies';

export type Point = [number, number];
export function pen(w: number, from: number, to: number, pts: Point[], lead?: number, grow?: number): Strand {
	return { pts: pts.map(([x, y]) => ({ x, y })), w, from, to, lead, grow };
}

// 角点为 (0,0)，x 沿横边向内，y 沿竖边向内。上下或左右两角可以错拍。
type Edge = (a: number, b: number, fine: boolean, second: boolean, cover: boolean) => Strand[];
type End = (half: number, depth: number, fine: boolean) => Strand[];

export function line(railWeight: number, selectionMs: number, edge: Edge, end: End): FrameStudy {
	return {
		railWeight, selectionMs,
		corner({ top, side, tip }, dx, dy) {
			if (top <= 0 || side <= 0) return [];
			const cover = tip > 12;
			const fine = tip < 10;
			const scale = Math.min(cover ? 1.28 : tip / 12, top / 56, side / 24);
			// 笔压随尺寸开方缩放，保留窄屏与分类角的细线。
			const weight = Math.sqrt(scale) * (fine ? .85 : 1);
			return edge(top / scale, side / scale, fine, cover ? dx < 0 : dy < 0, cover).map((s) => ({
				...s, w: s.w * weight,
				lead: s.lead === undefined ? undefined : s.lead * scale,
				grow: s.grow === undefined ? undefined : s.grow * scale,
				pts: s.pts.map(({ x, y }) => ({ x: x * scale, y: y * scale })),
			}));
		},
		pendant: () => end(146, 26, false),
		marker(level) {
			const k = { big: 1, cat: .79, small: .54, tiny: .42 }[level];
			return end(31, 24, k < .6).map((s) => ({
				...s, w: s.w * Math.sqrt(k),
				pts: s.pts.map(({ x, y }) => ({ x: -y * k, y: x * k })),
			}));
		},
	};
}

/** 写好右半边，沿中轴反射，左右笔压和起止时间相同。 */
export function pair(half: Strand[]): Strand[] {
	return [...half, ...half.map((s) => ({
		...s, pts: s.pts.map(({ x, y }) => ({ x: -x, y })),
	}))];
}

// 同一组笔画沿角的两臂展开。角附近保持笔尖的尺寸，远端随着实际边长延伸。
export function arms(a: number, b: number, draw: (length: number) => Strand[]): Strand[] {
	const vertical = draw(b).map((s) => ({
		...s, vertical: true, pts: s.pts.map(({ x, y }) => ({ x: y, y: x })),
	}));
	return [...draw(a), ...vertical];
}
