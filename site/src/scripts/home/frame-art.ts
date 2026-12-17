// 整幅框线试稿。卡片坐标从标示线起算，文字和实际点击区域由页面原样保留。
// 每笔仍交给 InkGroup 排时序。线条沿路径书写，色块渐显，收回时按相同进度反放。
import type { Plan } from '../ink';

type Surface = SVGSVGElement | SVGGElement;
const NS = 'http://www.w3.org/2000/svg';
const white = '#f2eee3';
const gold = '#dfbe80';
const red = '#ce4936';

function pen(svg: Surface, transform = '', plans: Plan[] = []) {
	const g = document.createElementNS(NS, 'g');
	if (transform) g.setAttribute('transform', transform);
	g.setAttribute('aria-hidden', 'true');
	svg.appendChild(g);

	function path(d: string, color: string, width: number, alpha: number, from: number, to: number) {
		const el = document.createElementNS(NS, 'path');
		el.setAttribute('d', d);
		el.setAttribute('fill', width ? 'none' : color);
		if (width) {
			el.setAttribute('stroke', color);
			el.setAttribute('stroke-width', String(width));
			el.setAttribute('stroke-linecap', 'round');
			el.setAttribute('stroke-linejoin', 'round');
			el.setAttribute('pathLength', '1');
			el.setAttribute('stroke-dasharray', '1 1');
		}
		el.setAttribute('opacity', '0');
		g.appendChild(el);
		let last = 0;
		plans.push({
			from, to,
			ink: { draw(t) {
				if (last === t) return;
				last = t;
				if (width) el.setAttribute('stroke-dashoffset', String(1 - t));
				el.setAttribute('opacity', String(alpha * (width ? Math.min(1, t * 10) : t)));
			} },
		});
	}

	return {
		plans,
		line: (d: string, color = white, width = 1, alpha = 1, from = 0, to = 1) => path(d, color, width, alpha, from, to),
		fill: (d: string, color = white, alpha = 1, from = .14, to = .82) => path(d, color, 0, alpha, from, to),
		at: (x: number, y: number, k = 1, sy = k) => pen(g, `translate(${x} ${y}) scale(${k} ${sy})`, plans),
	};
}

type Pen = ReturnType<typeof pen>;
type Art = {
	mark: (p: Pen) => void;
	card: (p: Pen, w: number, h: number, small: boolean) => void;
	idle: (p: Pen, w: number, h: number) => void;
	cover: (p: Pen, w: number, h: number) => void;
	next: (p: Pen) => void;
};

function design(art: Art) {
	return {
		tile(svg: Surface, width: number, height: number, inset: number, selected: boolean, small: boolean) {
			const p = pen(svg, `translate(${-inset} 0)`);
			const w = width + inset;
			if (selected) art.card(p, w, height, small);
			else if (!small) art.idle(p, w, height);
			art.mark(p.at(0, height / 2, (small ? .72 : 1) * (selected ? 1 : .42)));
			return p.plans;
		},
		cover(svg: Surface, w: number, h: number) {
			const p = pen(svg);
			art.cover(p, w, h);
			return p.plans;
		},
		next(svg: Surface) {
			const p = pen(svg, 'translate(150 6)');
			art.next(p);
			return p.plans;
		},
		mark(svg: Surface, x: number, y: number, k: number) {
			const p = pen(svg, `translate(${x} ${y}) scale(${k})`);
			art.mark(p);
			return p.plans;
		},
	};
}

export type Artwork = ReturnType<typeof design>;

function dot(p: Pen, x: number, y: number, r: number, color = white, alpha = 1) {
	p.fill(`M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`, color, alpha, .22, .74);
}

// 钤印。落款用「空」字，收笔处留出飞白。
function seal(p: Pen) {
	p.fill('M-13-13L-6-14 -5-13 12-13 13-9 12-6 13-5 13 11 10 13 3 12 1 13 -12 13 -13 7 -12 5 -13 1Z', red, 1, .48, .76);
	p.line('M-10-10L10-10 10 10 -10 10 -10-10 M0-8V-6 M-7-3V-6H7V-3 M-3-5Q-3-1-7 0 M3-5Q3-1 7 0 M-5 2H5 M0 2V7 M-7 7H7', '#ffead0', 1.55, .98, .58, .93);
}

function brush(p: Pen, width: number) {
	const b = p.at(0, 0, width / 500, 1);
	b.fill('M0 1Q6-3 19-2L15-2.7 71-2Q181-1 257-2L411 0 310 .1 488 2Q312 1 214 1L87 .7 98 1.6 40 .6 23 2 24 1Z', white, .88, .05, .58);
	b.fill('M9 3L0 2 33 2 21 3.6ZM48 2L238 2.3 87 3.2ZM409 .6L500 2 477 2.4Z', white, .58, .2, .97);
	b.line('M8 0C104-5 366 4 492 2', white, .8, .75);
}

const vermilion = design({
	mark(p) {
		p.fill('M-6-11L4-10 5 10 -4 12 -5 7Z', red);
		p.line('M-2-7L2-7 2 6 -2 6 -2-2', '#ffe4bf', 1.2);
	},
	card(p, w, h, small) {
		brush(p.at(0, h - 3), w - (small ? 24 : 42));
		seal(p.at(w - (small ? 9 : 16), h - (small ? 7 : 11), small ? .54 : 1.04));
	},
	idle(p, w, h) {
		p.line(`M0 ${h - 4}q${w / 3} -1 ${w * .62} 0`, white, .9, .42);
	},
	cover(p, w, h) {
		brush(p.at(12, 17), w * .58);
		p.fill('M12 14Q7 24 10 52L12 41 13 142 16 44 19 19Z', white, .9);
		const y = h - 37;
		brush(p.at(w - 49, y, -1, 1), w * .36);
		seal(p.at(w - 25, y - 8, 1.2));
	},
	next(p) {
		p.fill('M-13 1Q0 5 13 1L0 12Z');
		p.fill('M-6 15Q0 18 6 15L0 22Z', red, 1, .48, .96);
	},
});

// 远岫。远山、近山用不同的明度分层，水线始终贴底，山峰只占右端。
function hills(p: Pen) {
	dot(p, 158, -32, 10, '#f4c989');
	p.fill('M4 0L21-3 33-8 48-7 56-11 61-10 80-19 86-16 99-20 113-17 141-30 155-22 169-27 181-22 185-23 203-15 230-12 245-7 270-5 300 0Z', '#acbcb5', .44, .08, .6);
	p.fill('M0 0L58-3 90-8 108-19 113-18 119-21 144-9 158-17 169-15 188-28 194-25 204-32 211-28 226-35 237-25 241-26 250-17 258-18 269-12 277-13 287-7 300-5V0Z', '#516467', .91);
	p.line('M0 0L58-3 90-8 108-19 113-18 119-21 144-9 158-17 169-15 188-28 194-25 204-32 211-28 226-35 237-25 241-26 250-17 258-18 269-12 277-13 287-7 300-5', '#e9e8d7', 1.25, .94, .12);
	p.fill('M83-1L125-5 136-9 155-6 167-8 176-6 194-14 204-13 215-18 225-15 233-19 246-10 265-8 277-4 300-5V0Z', '#233638', .95, .25);
	p.line('M76-1L125-5 136-9 155-6 167-8 176-6 194-14 204-13 215-18 225-15 233-19 246-10 265-8 277-4 300-5 M222-31l-17 12 5-7 M123-17l11 9 M235-16l8 7', '#c4d1c3', .85, .8, .23);
	p.line('M46 3H167 M132 6h64 M196 2h88 M212 5h35', '#ece3c5', .9, .78, .35);
	p.fill('M72-31q5-2 8 0q2-5 9-5q-6 2-8 8q-4-3-9-3M95-38q4-1 6 1q3-4 7-4q-4 1-7 6q-3-2-6-3Z', white, .96, .58, 1);
}

const ridge = design({
	mark(p) {
		dot(p, 0, 0, 5, gold);
		p.line('M-14 2Q-7 3 0 0T14-2 M-9 6Q-2 7 6 4', white, 1.35);
	},
	card(p, w, h, small) {
		const k = small ? Math.min(.3, w / 475) : Math.min(1, w / 505, Math.max(.35, (h - 98) / 48));
		p.line(`M0 ${h}H${w}`, '#ece4cb', 1, .84);
		hills(p.at(w - 300 * k, h, k));
	},
	idle(p, w, h) {
		p.line(`M0 ${h}H${w * .68}m9 0H${w * .86}`, white, .78, .45);
	},
	cover(p, w, h) {
		const k = Math.min(1.15, (w - 48) / 320);
		hills(p.at((w - 300 * k) / 2, 27, k));
		p.line(`M12 27H${w - 12}M12 ${h - 39}H${w / 2 - 30} M${w - 12} ${h - 39}H${w / 2 + 30}`, white, 1, .82);
	},
	next(p) {
		dot(p, 0, 2, 5, gold);
		p.line('M-30-1Q-17-1 0 14Q17-1 30-1 M-9 14L0 21 9 14', white, 1.45);
	},
});

// 线装。左侧四眼穿线，封面用双栏书口和鱼尾。
function binding(p: Pen, h: number, edge: number) {
	const y = [0, h * .27, h * .73, h];
	p.line(`M0 0V${h}`, '#f3d7a0', 1.35, .94, .02, .86);
	y.forEach((v, i) => {
		const at = p.at(0, v);
		at.line(`M${-edge} -1L0 0 ${-edge} 1`, white, 1, .91, i * .15, i * .15 + .46);
		dot(at, 0, 0, edge > 8 ? 2.5 : 1.65, '#dfba7c');
		dot(at, 0, 0, 1, '#49382b');
	});
}

function fishtail(p: Pen) {
	p.fill('M-9-12H9V-4L0 3-9-4Z', gold);
	p.fill('M-9 0L0 7 9 0V5L0 12-9 5Z', white, .94, .36, .93);
}

const folio = design({
	mark(p) { fishtail(p.at(-6, 0, .85)); },
	card(p, w, h, small) {
		const gutter = small ? 8 : 14;
		p.fill(`M0 0H${w}V${h}H0Z`, '#140f0a', .34);
		p.line(`M0 0H${w}V${h}H0`, '#ebd7ae', 1.4, .96);
		p.line(`M0 4H${w - 4}V${h - 4}H0`, gold, .73, .74, .13);
		binding(p.at(-gutter, 3, -1, 1), h - 6, gutter);
	},
	idle(p, w, h) {
		p.line(`M0 4H${w} M0 ${h - 4}H${w}`, white, .76, .35);
	},
	cover(p, w, h) {
		const b = h - 39;
		p.line(`M${w / 2 - 24} ${b}H19V15H${w - 15}V${b}H${w / 2 + 24}`, white, 1.8);
		p.line(`M${w / 2 - 24} ${b - 5}H24V20H${w - 20}V${b - 5}H${w / 2 + 24}`, gold, .85, 1, .11);
		binding(p.at(7, 20, -1, 1), b - 25, 12);
	},
	next(p) {
		fishtail(p.at(0, 6, 1.28));
		p.line('M-25-1H-18V17H-13 M25-1H18V17H13', gold, 1.15);
	},
});

// 蝶梦。蝴蝶栖在上缘，长触须和飘带向左回旋。
function butterfly(p: Pen) {
	for (const sign of [-1, 1]) {
		const wing = p.at(0, 0, sign, 1);
		wing.fill('M0 0C6-15 19-22 33-23C31-16 33-8 25-3Q20 1 9 1C23 1 23 9 17 13Q11 15 14 22Q5 18 3 11L0 3Z', '#a6c7cd', .52);
		wing.line('M0 0C6-15 19-22 33-23C31-16 33-8 25-3Q20 1 9 1C23 1 23 9 17 13Q11 15 14 22Q5 18 3 11L0 3', '#f6f3e6', 1.24, 1, .05, .85);
		wing.fill('M3-2Q11-16 29-20Q16-14 11-4L3-2 M13-2Q19-10 29-15Q25-6 13-2 M4 3Q16 3 15 8Q12 13 4 3', '#faf6de', .88, .24, .8);
		wing.line('M0-4Q1-11 6-14M4 5Q10 15 9 19', white, .9, .97, .4);
		dot(wing, 23, -6, 1.5);
		dot(wing, 8, 11, 1);
	}
	p.fill('M0-7Q4-5 0 11Q-4-5 0-7Z');
}

function flight(p: Pen) {
	p.line('M0 0 C-22 10-48 7-61 0S-67-16-57-11C-41-2-71 11-111 4S-172-4-213 1', '#e6f3ee', 1.15, 1, .03, .95);
	p.line('M-6 2C-49 16-72-5-109-2S-149 9-183 4', '#c8e1dd', .8, .9, .12);
	for (const [x, y, r] of [[-31, -1, 1.4], [-80, 9, 1.5], [-91, 10, 1], [-117, -3, 1.85], [-139, -5, .85]]) dot(p, x, y, r);
}

const dream = design({
	mark(p) {
		butterfly(p.at(-3, 0, .51));
	},
	card(p, w, h, small) {
		const k = small ? .44 : Math.min(1, w / 360);
		const x = w - 17 * k;
		const y = small ? 4 : 9;
		flight(p.at(x, y, k));
		const wing = p.at(x, y, k * .88);
		butterfly(wing);
		p.line(`M${x} ${y + 4} Q${w + 9} ${h * .37} ${w} ${h * .68} T${w - 21} ${h - 1}`, '#eff8ef', .96, .78, .21);
		dot(p, w - 21, h - 1, 1.65);
	},
	idle(p, w) {
		dot(p, w - 4, 8, 1.8);
		dot(p, w - 13, 8, 1);
		p.line(`M${w - 21} 8h-54`, '#d5e4e2', .85, .57);
	},
	cover(p, w, h) {
		const k = Math.min(1.12, (w - 72) / 430);
		const center = w / 2;
		butterfly(p.at(center, 16, 1.05));
		for (const s of [1, -1]) {
			flight(p.at(center + 12 * s, 19, -k * s, k));
			const side = p.at(center, 19, s, 1);
			const a = center - 15;
			side.line(`M${215 * k} 1Q${a} 0 ${a} 42T${a} ${h - 86}`, '#e5f5ed', 1.15, .88, .22);
			dot(side, a, h - 78, 2);
			dot(side, a, h - 69, 1);
		}
	},
	next(p) {
		for (const s of [-1, 1]) p.at(0, 0, s, 1).line('M0 13C18-13 24 7 66 0Q26 13 12 7L0 13', '#effbf3', 1.16);
		dot(p, 0, 20, 2.2);
	},
});

export const designs = new Map<string, Artwork>([
	['ridge', ridge], ['vermilion', vermilion], ['folio', folio], ['dream', dream],
]);
