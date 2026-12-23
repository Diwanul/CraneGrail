import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import sharp from 'sharp';
import { buildCovers, losslessWebp } from '../scripts/build-covers.mjs';
import { buildFonts } from '../scripts/build-fonts.mjs';
import { loadContent } from '../scripts/load-content.mjs';

function fixture(t) {
	const dir = mkdtempSync(join(tmpdir(), 'cranegrail-'));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	mkdirSync(join(dir, 'posts'));
	return dir;
}

function configFile(t) {
	const dir = fixture(t);
	const previous = process.env.CONTENT_DIR;
	process.env.CONTENT_DIR = dir;
	t.after(() => {
		if (previous === undefined) delete process.env.CONTENT_DIR;
		else process.env.CONTENT_DIR = previous;
	});
	return join(dir, 'site.json');
}

test('连续读取配置时清空旧警告，忽略空链接和旧缩略图选项', (t) => {
	const file = configFile(t);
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
	assert.deepEqual(loadContent().config.friends, []);
});

test('友链只保留有效网址，按顺序去重，支持双语、域名回退和本地头像', (t) => {
	const file = configFile(t);
	const assets = join(dirname(file), 'assets');
	mkdirSync(assets);
	writeFileSync(join(assets, 'avatar.svg'), '<svg xmlns="http://www.w3.org/2000/svg" />');
	writeFileSync(file, JSON.stringify({ friends: [
		null, {}, { href: '  ', avatar: 'assets/missing.jpg' },
		{ href: ' HTTPS://Example.org ', name: { zh: ' 远山 ', en: 'Hills' }, description: ' 游记 ', avatar: './assets/avatar.svg' },
		{ href: 'https://example.org/', name: '不重复' },
		{ href: 'http://example.net/blog/', description: { zh: '随笔' }, avatar: 'assets/missing.jpg' },
		{ href: 'javascript:alert(1)' }, { href: '//example.com/' }, { href: 'https://bad name/' },
		{ href: 'https://user:password@example.net/' },
		{ href: 'https://example.org/blog', name: { zh: '  ', en: 'Blog' }, avatar: 'assets/../site.json' },
	] }));
	const { config, warnings } = loadContent();
	assert.deepEqual(config.friends, [
		{ href: 'https://example.org/', name: { zh: '远山', en: 'Hills' }, description: { zh: '游记', en: '游记' }, avatar: 'assets/avatar.svg' },
		{ href: 'http://example.net/blog/', name: { zh: 'example.net', en: 'example.net' }, description: { zh: '随笔', en: '随笔' }, avatar: null },
		{ href: 'https://example.org/blog', name: { zh: 'example.org', en: 'Blog' }, description: { zh: '', en: '' }, avatar: null },
	]);
	assert.equal(warnings.length, 6);
	assert.doesNotMatch(warnings.join(' '), /password/);
	writeFileSync(file, JSON.stringify({ friends: [{ name: '预留', href: '   ' }] }));
	assert.deepEqual(loadContent().config.friends, []);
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

test('补充字形按需更新，首页字库保持原版本，草稿不影响公开字体', async (t) => {
	const dir = fixture(t);
	mkdirSync(join(dir, 'src', 'styles'), { recursive: true });
	copyFileSync(new URL('../package-lock.json', import.meta.url), join(dir, 'package-lock.json'));
	copyFileSync(new URL('../src/assets/fonts/atkinson-regular.woff', import.meta.url), join(dir, 'sample.woff'));
	const post = join(dir, 'posts', 'sample.md');
	const build = async (body, friends = []) => {
		writeFileSync(post, '---\r\ntitle: Café\r\ndescription: À propos\r\n---\r\n' + body);
		await buildFonts(dir, dir, { titleZh: 'sample.woff', bodyZh: 'sample.woff' }, { friends });
		const css = readFileSync(join(dir, 'src', 'styles', 'fonts.generated.css'), 'utf8');
		assert.match(css, /unicode-range: .*U\+e9/);
		return Object.fromEntries([...css.matchAll(/\/site-fonts\/(\w+)\.woff2\?v=([\da-f]{16})/g)].map(([, key, version]) => [key, version]));
	};
	const a = await build('ß');
	const b = await build('ß ñ');
	assert.equal(a.titleZh, b.titleZh);
	assert.equal(a.bodyZh, b.bodyZh);
	assert.ok(a.bodyZhText && b.bodyZhText && a.bodyZhText !== b.bodyZhText);
	writeFileSync(join(dir, 'posts', 'draft.md'), '---\ntitle: Ü\ndraft: true\n---\nÇ');
	assert.deepEqual(await build('ß ñ'), b);
	const c = await build('ß ñ', [{ name: 'Über', description: 'Ç' }]);
	assert.equal(c.titleZh, b.titleZh);
	assert.equal(c.bodyZh, b.bodyZh);
	assert.notEqual(c.titleZhText, b.titleZhText);
	assert.notEqual(c.bodyZhText, b.bodyZhText);
});

test('无损封面保留尺寸和透明像素，跳过带 ICC 的 PNG 和其他格式，缓存损坏时重新验证', async (t) => {
	const dir = fixture(t);
	const img = sharp({ create: { width: 96, height: 64, channels: 4, background: { r: 127, g: 25, b: 52, alpha: 0.5 } } });
	const source = await img.clone().png({ compressionLevel: 0 }).toBuffer();
	const result = await losslessWebp(source);
	assert.ok(result && result.length < source.length);
	const raw = (bytes) => sharp(bytes).ensureAlpha().raw().toBuffer();
	const meta = await sharp(result).metadata();
	assert.deepEqual([meta.width, meta.height], [96, 64]);
	assert.deepEqual(await raw(result), await raw(source));
	assert.equal(await losslessWebp(await img.clone().withIccProfile('srgb').png().toBuffer()), null);
	assert.equal(await losslessWebp(await img.clone().jpeg().toBuffer()), null);
	const path = join(dir, 'original.png');
	writeFileSync(path, source);
	const slides = [{ image: 'original.png' }, { image: 'original.png' }];
	const files = await buildCovers(dir, dir, slides);
	assert.deepEqual(Object.keys(files), ['original.png']);
	const cover = files['original.png'];
	assert.equal(cover.bytes, result.length);
	writeFileSync(cover.file, 'broken');
	assert.deepEqual(await buildCovers(dir, dir, slides), files);
	assert.deepEqual(readFileSync(cover.file), result);
	assert.deepEqual(readFileSync(path), source);
});
