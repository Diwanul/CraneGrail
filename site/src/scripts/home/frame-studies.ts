// 框线试稿。坐标沿用 frame.ts，站点和对比稿共用同一套曲线及书写动画。
import type { CornerSpec, Strand } from './frame';

type Level = 'big' | 'cat' | 'small' | 'tiny';
export interface FrameStudy {
	corner: (c: CornerSpec, dx: 1 | -1, dy: 1 | -1) => Strand[];
	pendant: () => Strand[];
	marker: (level: Level) => Strand[];
	railWeight?: number;
	/** 已展开的文章切换选中项时，左侧标记的书写时长。 */
	selectionMs?: number;
}
type Point = [number, number];
const stroke = (w: number, pts: Point[], from = 0, to = 1, grow?: number): Strand => ({
	pts: pts.map(([x, y]) => ({ x, y })), w, from, to, grow,
});

// 在折点两侧加短控制段，保留硬折角和笔锋。
function fold(w: number, pts: Point[], from = 0, to = 1) {
	const path: Point[] = [pts[0]];
	for (let i = 1; i < pts.length; i++) {
		const [x, y] = pts[i - 1];
		const [u, v] = pts[i];
		const d = Math.min(.25, 1.5 / Math.hypot(u - x, v - y));
		path.push([x + d * (u - x), y + d * (v - y)], [u + d * (x - u), v + d * (y - v)], [u, v]);
	}
	return stroke(w, path, from, to, 4);
}

function diamond(x: number, y: number, r: number) {
	return [-1, 1].map((s) => fold(.95, [[x, y - r], [x + s * r * .78, y], [x, y + r]], .12, .72));
}

function star(x: number, y: number, r: number): Strand[] {
	return [-1, 1].flatMap((s) => [
		stroke(.24 * r, [[x, y + s * r], [x, y + s * r * .3], [x, y - s * r * .15]], .08, .62, r * .38),
		stroke(.2 * r, [[x + s * .8 * r, y], [x, y], [x - s * .15 * r, y]], .08, .62, r * .35),
	]);
}

function mirror(fn: (s: number) => Strand[]) {
	return [-1, 1].flatMap(fn);
}

// 卡片角、窄分类角和封面角共用控制点，只缩放花纹，横竖延伸至实际边缘。
type Corner = (a: number, b: number, fine: boolean) => Strand[];
function study(corner: Corner, jewel: (fine: boolean) => Strand[], rule: (s: number) => Strand[]): FrameStudy {
	return {
		corner({ top, side, tip }) {
			if (top <= 0 || side <= 0) return [];
			const k = Math.min(tip / 12, 1.28, top / 58, side / 26);
			return corner(top / k, side / k, tip < 10).map((p) => ({
				...p, w: p.w * Math.sqrt(k), pts: p.pts.map(({ x, y }) => ({ x: x * k, y: y * k })),
			}));
		},
		pendant: () => [...jewel(false), ...mirror(rule)],
		marker(level) {
			const k = { big: .97, cat: .8, small: .54, tiny: .43 }[level];
			return jewel(k < .6).map((p) => ({
				...p, w: p.w * Math.sqrt(k), pts: p.pts.map(({ x, y }) => ({ x: -y * k, y: x * k })),
			}));
		},
	};
}

// 折玉。用切角与内层短线留出菱形空隙。
const jade = study(
	(a, b, fine) => [
		stroke(1.15, [[12, 0], [a * .5, 0], [a, 0]], .08),
		stroke(1.15, [[0, 12], [0, b]], .08, .8),
		fold(1.2, [[34, 0], [14, 0], [0, 14], [0, 28]], 0, .58),
		...diamond(1, 1, 6),
		...fine ? [] : [
			fold(.74, [[Math.max(48, a * .47), 5], [18, 5], [5, 18], [5, b * .86]], .21, .92),
			fold(1, [[37, -4], [32, 0], [37, 4]], .25, .7),
			fold(.9, [[43, -4], [38, 0], [43, 4]], .32, .75),
		],
	],
	(fine) => [
		...diamond(0, 12, fine ? 12 : 8),
		...mirror((s) => [
			fold(1.35, [[s * 27, -2], [s * 14, 5], [s * 14, 11], [0, 26]], 0, .88),
			...fine ? [] : [fold(.75, [[s * 24, 8], [s * 6, 26], [0, 29]], .22)],
		]),
	],
	(s) => [
		fold(1.15, [[s * 10, 9], [s * 25, 0], [s * 145, 0]]),
		fold(.7, [[s * 22, 10], [s * 32, 4], [s * 80, 4]], .12, .85),
	],
);

// 兰叶。长笔向外掠出，叶片顺着两边的弧度生长。
const orchid = study(
	(a, b, fine) => [
		stroke(1.6, [[-5, -8], [4, 3], [19, 5], [a * .55, -1], [a, 1]], 0, 1, a * .34),
		stroke(1.4, [[18, 4], [6, 7], [1, 15], [-1, b * .8], [2, b]], 0, .85),
		stroke(2.35, [[8, 4], [17, -3], [30, -6], [46, -5]], .14, .72, 17),
		stroke(1.85, [[6, 4], [-2, 9], [-6, 18], [-5, 27]], .12, .72, 9),
		...fine ? [] : [
			stroke(.8, [[12, 4], [26, 9], [42, 7], [a * .64, 2.2]], .2, .92),
			stroke(2.15, [[17, 5], [27, 10], [39, 12], [55, 10]], .22, .82, 15),
			stroke(1.65, [[3, 11], [10, 12], [15, 18], [16, 23]], .28, .74, 7),
			stroke(.85, [[18, 4], [36, -2], [56, -5], [a * .8, -2]], .15, .94),
		],
	],
	(fine) => mirror((s) => [
		stroke(1.65, [[s * 24, -3], [s * 19, 3], [s * 7, 10], [0, 27]], 0, .9),
		stroke(2.4, [[s * 22, 12], [s * 12, 14], [s * 5, 19], [0, 27]], .12, .95, 11),
		...fine ? [] : [stroke(1.55, [[0, 18], [s * 3, 8], [s * 9, 3], [s * 16, 1]], .18, .8, 10)],
	]),
	(s) => [
		stroke(1.22, [[0, 26], [s * 23, 8], [s * 54, 2], [s * 146, -1]]),
		stroke(1.65, [[s * 17, 9], [s * 38, 4], [s * 56, 6], [s * 84, 5]], .14),
	],
);

// 星轨。角上留出一颗十字星，两条弧线以不同的曲率绕过它。
const orbit = study(
	(a, b, fine) => [
		stroke(1.03, [[0, b], [2, 21], [9, 10], [27, 3], [a * .64, 0], [a, 0]], 0, 1, a * .26),
		...star(0, 0, 12),
		...fine ? [] : [
			stroke(.72, [[-8, 25], [2, 11], [25, -1], [54, -5], [a * .62, -4]], .1, .88),
			...star(39, -3, 5.5),
			stroke(1.6, [[19, 8], [19, 13]], .3, .74, 1.5),
			stroke(1.35, [[55, -.5], [55, 3.5]], .38, .82, 1),
		],
	],
	(fine) => [
		...star(0, 15, 12),
		...mirror((s) => [
			stroke(1.14, [[s * 24, -3], [s * 17, 4], [s * 12, 17], [0, 30]], 0, .95),
			...fine ? [] : [stroke(.82, [[s * 21, 12], [s * 13, 20], [0, 24]], .16, .91)],
		]),
	],
	(s) => [
		stroke(.96, [[0, 29], [s * 30, 9], [s * 69, 2], [s * 146, 0]]),
		stroke(.64, [[s * 14, 10], [s * 40, 2], [s * 99, -3]], .12, .9),
		...star(s * 58, 3, 6),
	],
);

export const studies = new Map<string, FrameStudy>([['jade', jade], ['orchid', orchid], ['orbit', orbit]]);
