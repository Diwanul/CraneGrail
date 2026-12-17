import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { buildFonts } from '../scripts/build-fonts.mjs';
import { loadContent } from '../scripts/load-content.mjs';

function fixture(t) {
	const dir = mkdtempSync(join(tmpdir(), 'cranegrail-'));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	mkdirSync(join(dir, 'posts'));
	return dir;
}

test('连续读取配置时清空旧警告，忽略空链接和旧缩略图选项', (t) => {
	const dir = fixture(t);
	const previous = process.env.CONTENT_DIR;
	process.env.CONTENT_DIR = dir;
	t.after(() => {
		if (previous === undefined) delete process.env.CONTENT_DIR;
		else process.env.CONTENT_DIR = previous;
	});
	const file = join(dir, 'site.json');
	writeFileSync(file, JSON.stringify({
		layout: { blockHeight: 'invalid', blockImageRatio: 1.5, blockGap: 0 },
		links: [{}, { href: '   ' }, { href: ' /rss.xml ' }],
	}));
	const { config, warnings } = loadContent();
	assert.equal(warnings.length, 1);
	assert.deepEqual(loadContent().warnings, warnings);
	assert.equal(config.layout.blockGap, 0);
	assert.ok(!('blockImageRatio' in config.layout));
	assert.deepEqual(config.links.map((link) => link.href), ['/rss.xml']);
	writeFileSync(file, '{}');
	assert.deepEqual(loadContent().warnings, []);
});

test('字体裁剪复用相同产物，处理字形变化、源文件替换和损坏的缓存', async (t) => {
	const dir = fixture(t);
	mkdirSync(join(dir, 'src', 'styles'), { recursive: true });
	copyFileSync(new URL('../package-lock.json', import.meta.url), join(dir, 'package-lock.json'));
	const src = join(dir, 'sample.woff');
	const post = join(dir, 'posts', 'sample.md');
	const dest = join(dir, 'public', 'site-fonts', 'bodyEn.woff2');
	const build = () => buildFonts(dir, dir, { bodyEn: 'sample.woff' });
	copyFileSync(new URL('../src/assets/fonts/atkinson-regular.woff', import.meta.url), src);
	writeFileSync(post, 'Hello');
	await build();
	const original = readFileSync(dest);
	// 设置一个已知时间戳，确保命中时没有重写文件。
	utimesSync(dest, 1000000000, 1000000000);
	const stamp = statSync(dest).mtimeMs;
	await build();
	assert.equal(statSync(dest).mtimeMs, stamp);

	writeFileSync(dest, 'broken');
	await build();
	assert.deepEqual(readFileSync(dest), original);
	writeFileSync(post, 'Café');
	await build();
	const changed = readFileSync(dest);
	assert.ok(!changed.equals(original));
	copyFileSync(new URL('../src/assets/fonts/atkinson-bold.woff', import.meta.url), src);
	await build();
	assert.ok(!readFileSync(dest).equals(changed));

	await buildFonts(dir, dir, {});
	assert.ok(!existsSync(dest));
	assert.doesNotMatch(readFileSync(join(dir, 'src', 'styles', 'fonts.generated.css'), 'utf8'), /@font-face/);
});
