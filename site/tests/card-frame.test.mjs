import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

// 编译实际使用的框线模块，在可逐帧推进的时钟下检查生成的 SVG。
function renderer(t) {
	const dir = mkdtempSync(join(tmpdir(), 'cranegrail-frame-'));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const entry = fileURLToPath(new URL('../src/scripts/home/frame.ts', import.meta.url));
	ts.createProgram([entry], {
		target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, outDir: dir,
		noCheck: true, noLib: true, types: [],
	}).emit();
	return createRequire(import.meta.url)(join(dir, 'home/frame.js')).cardStrokes;
}

function element() {
	return {
		children: [],
		appendChild(node) { this.children.push(node); },
		setAttribute(key, value) { this[key] = value; },
	};
}

test('N4 右上、右下角在换选和中途反向时都保持完整，收场后恢复原轮廓', (t) => {
	const cardStrokes = renderer(t);
	let now = 0;
	const frames = [];
	t.mock.method(performance, 'now', () => now);
	globalThis.document = { createElementNS: element };
	globalThis.requestAnimationFrame = (fn) => frames.push(fn);
	t.after(() => {
		delete globalThis.document;
		delete globalThis.requestAnimationFrame;
	});
	const svg = element();
	const draw = cardStrokes(svg, 800, 140, 26);
	const right = svg.children[0];
	const paths = () => right.children.map(p => p.d).filter(Boolean);
	// 两个角各自最左端的 x。主横缩回或消失时，这个值会超过普通框。
	const tips = () => {
		const xy = paths().flatMap(d => [...d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)]);
		return [true, false].map(top => Math.min(...xy.filter(p => (+p[2] < 70) === top).map(p => +p[1])));
	};
	draw(true, 1);
	const selected = paths(), [long] = tips();
	draw(false, 1);
	const normal = paths(), [short] = tips();
	assert.ok(long < short);
	function advance(ms) {
		for (let dt = 0; dt < ms; dt += 20) {
			now += 20;
			for (const frame of frames.splice(0)) frame(now);
			const [top, bottom] = tips();
			assert.equal(top, bottom);
			assert.ok(long <= top && top <= short, `右角端点越界 x=${top}`);
		}
	}
	draw(true, 1, 1);
	advance(160);
	const [mid] = tips();
	assert.ok(long < mid && mid < short);
	draw(false, 1, 1);
	advance(20);
	assert.ok(tips()[0] > mid && tips()[0] < short);
	advance(600);
	assert.deepEqual(paths(), normal);
	draw(true, 1, 1);
	advance(600);
	assert.deepEqual(paths(), selected);
	draw(false, 1, 1);
	advance(120);
	draw(false, 0);
	now += 1000;
	for (const frame of frames.splice(0)) frame(now);
	assert.deepEqual(paths(), []);
});
