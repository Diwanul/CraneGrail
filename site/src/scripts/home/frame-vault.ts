// 穹拱。N4 是正式版，沿用 N″ 的双肋和标记、N‴ 的内凹倒三角。
import type { Pt, Seg } from '../ink';
import type { Strand } from './frame';
import { arms, line, pair, pen, type Point } from './frame-pen';

// N′ 减一层内肋，N″ 从 N 的双肋出发，去掉远端的刺和横线下的短斜笔。
export const vault = (variant: 'original' | 'light' | 'clean' = 'original') => line(1.08, 580,
	(a, b, fine, _, cover) => {
		const t = cover ? 11 : 7;
		// 两道内弧共用同一个起点，即使卡片的竖边比横边短也能对齐。
		const joint = 14 * Math.min(1, b / 56);
		return arms(a, b, (l) => {
			const r = Math.min(l * .78, 63);
			const h = Math.min(1, l / 56);
			const rib: Point[] = variant === 'clean'
				? [[joint, joint], [r * .4, 12 * h], [r * .7, 6.8 * h], [l * .73, 4.5 * h], [l * .95, 4 * h]]
				: [[5, 5], [r * .27, 15 * h], [r * .53, 9 * h], [r * .88, 5], [l * .95, 4]];
			return [
				pen(1.58, 0, .91, [[-t, -t], [0, -.6], [r * .34, 0], [l * .66, .2], [l, 0]], t * 1.92, l * .31),
				pen(1.22, .1, .84, [[-t, -t], [-1, 6 * h], [r * .22, 10 * h], [r * .61, 3 * h], [r, .1]], 14, r * .4),
				...fine ? [] : [
					...variant === 'light' ? [] : [pen(1.05, .18, .88, rib, 9, l * .36)],
					pen(1.2, .09, .56, [[-4, -1], [r * .12, -1], [r * .24, -4], [r * .29, -t * 1.1]], 8, 7),
					pen(.89, .25, .76, [[r * .29, -t * 1.1], [r * .39, -4], [r * .63, -.5], [r * .97, 0]], 8, r * .4),
					...variant === 'clean' || l < 79 ? [] : [
						pen(.84, .37, 1, [[r * .38, 4], [l * .48, -.2], [l * .56, -2.2], [l * .59, -10]], 16, 9),
						pen(.91, .41, 1, [[l * .59, -10], [l * .63, -2], [l * .79, 3], [l, 4]], 10, l * .29),
					],
				],
			];
		});
	},
	(l, d, fine) => {
		const x = Math.min(l, 68);
		// N″ 的下框与标示线标记都只留两笔，从两端向中间收尖。
		if (variant === 'clean') return pair([
			pen(1.63, 0, 1, [[l, 0], [x * .82, 0], [x * .46, 1.8], [x * .2, d * .35], [0, d]], l * .42, d * (fine ? .28 : .43)),
		]);
		return pair([
			pen(1.6, 0, .95, [[l, 0], [x * .75, .5], [x * .36, 3], [x * .13, d * .43], [0, d * 1.13]], x * .33, d * .52),
			pen(1.34, .14, .84, [[x * .72, 1], [x * .28, 1], [x * .09, 3], [0, d * .54]], 8, 9),
			...fine ? [] : [
				pen(1.06, .12, .74, [[x * 1.05, 0], [x * .83, -1], [x * .64, -8]], 7, 7),
				pen(1.21, .29, .94, [[x * .64, -8], [x * .55, 1], [x * .36, d * .52], [0, d * 1.13]], 9, x * .29),
				...variant === 'light' ? [] : [pen(.85, .38, 1, [[l, 5], [x * .85, 4], [x * .55, 6], [x * .46, d * .69]], 9, d * .68)],
			],
		]);
	},
);

// 三角形每条边都只用一个朝内的控制点，避免插值在顶点附近反弯。
// 将二次贝塞尔等价升为 Ink 使用的三次贝塞尔。
function inwardArc([start, control, end]: Pt[]): Seg[] {
	const handle = (p: Pt) => ({ x: (p.x + 2 * control.x) / 3, y: (p.y + 2 * control.y) / 3 });
	return [[start, handle(start), handle(end), end]];
}

// N‴ 只替换封面下框。上边从中间展开，两腰同步收至下尖。
export function pointedPendant(): Strand[] {
	const half = 38;
	const top = -3;
	const tip = 27;
	const rim = pen(1.24, 0, .56, [[-half, top], [0, 4], [half, top]], undefined, 9);
	const side = pen(1.64, .32, 1, [[half, top], [8, 6], [0, tip]], 10, 12);
	return [
		{ ...rim, curve: inwardArc, origin: .5 },
		...pair([
			pen(1.52, .18, .86, [[half, top], [74, top], [146, top]], 12, 39),
			{ ...side, curve: inwardArc },
		]),
	];
}

// N4 在长横下方补一对细弧，沿三角外侧向下收尖。
function layeredPendant(): Strand[] {
	const under = pen(1.04, .56, 1, [[117, -3], [23, 0], [7, 21]], 28, 15);
	return [...pointedPendant(), ...pair([{ ...under, curve: inwardArc }])];
}

export const vaultClean = vault('clean');
export const vaultEcho = { ...vaultClean, pendant: layeredPendant };
