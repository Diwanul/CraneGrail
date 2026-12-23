// 站点字体：按 site.json 的 fonts 取字体文件，按全站实际用到的字裁成小 woff2，
// 写到 public/site-fonts/（单独一个目录，不会被 load-content 清 public/site/ 时误删），
// 并生成 src/styles/fonts.generated.css（@font-face）。
//
// 字体都是商业字体，所以不进仓库：放在内容目录（content/ 已 gitignore）里由你自己提供。
// site.json 的 fonts.titleZh / titleEn / bodyZh / bodyEn 写路径（相对内容目录）；
// 没写的那一项，再到 assets/fonts/ 里按文件名关键字找（不区分大小写）：
//   标题 · 中文   含 "yongle" / "永乐" 且含 "m"（如 FZWenQinYongLeDaDianM.ttf、方正文沁永乐大典体M简.ttf）
//   正文 · 中文   同上且含 "r"
//   标题 · 西文   含 "trajan"
//   正文 · 西文   含 "perpetua"
// 缺哪个就跳过哪个，页面会回退到系统字体，不会报错。
//
// 中文字体有几万字、十几 MB，必须裁剪：收集 site.json、全部文章、界面文字里出现过的字符，
// 只保留这些（再加上 ASCII 和常用标点）。源字体、字符集或裁剪依赖变化时才重新裁。

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'yaml';

const ROLES = [
	{ key: 'titleZh', family: 'Site Title ZH', test: (n) => /(yongle|永乐)/i.test(n) && /(^|[^a-z])m([^a-z]|$)|m简|m\.|_m|-m|medium/i.test(n) },
	{ key: 'bodyZh', family: 'Site Body ZH', test: (n) => /(yongle|永乐)/i.test(n) && /(^|[^a-z])r([^a-z]|$)|r简|r\.|_r|-r|regular/i.test(n) },
	{ key: 'titleEn', family: 'Site Title EN', test: (n) => /trajan/i.test(n) },
	{ key: 'bodyEn', family: 'Site Body EN', test: (n) => /perpetua/i.test(n) },
];

const EXT = /\.(ttf|otf|woff2?|ttc)$/i;
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

function walk(dir, out = []) {
	if (!fs.existsSync(dir)) return out;
	for (const n of fs.readdirSync(dir)) {
		const p = path.join(dir, n);
		const st = fs.statSync(p);
		if (st.isDirectory()) walk(p, out);
		else out.push(p);
	}
	return out;
}

// 只把封面、导航、标题和简介用到的字放入首屏字体。其余字形仍从同一份原文件生成。
function charsets(contentDir, siteDir, config) {
	const common = '，。、；：？！“”‘’（）《》〈〉【】—…·～　©→←↑↓年月日' +
		Array.from({ length: 95 }, (_, i) => String.fromCharCode(i + 32)).join('');
	const title = new Set(common);
	const body = new Set(common);
	const all = new Set();
	const add = (set, value) => {
		for (const ch of String(value ?? '')) if (ch.codePointAt(0) >= 32) set.add(ch);
	};
	const ui = path.join(siteDir, 'src', 'lib', 'ui.ts');
	if (fs.existsSync(ui)) {
		const titleLabels = new Set(['back', 'home', 'backToCover', 'cover', 'restart', 'friends', 'notFoundTitle', 'notFoundBack']);
		for (const [, key, label] of fs.readFileSync(ui, 'utf8').matchAll(/(\w+):\s*\{\s*zh:\s*'([^']*)'/gu)) {
			add(titleLabels.has(key) ? title : body, label);
		}
	}
	add(title, JSON.stringify([config?.site?.title, config?.site?.author, config?.categories, config?.searchCategory,
		config?.about?.author?.titles, config?.about?.blog?.titles]));
	add(body, JSON.stringify([config?.cover?.slides, config?.copyright, config?.site?.author]));
	add(all, JSON.stringify([config?.site, config?.about, config?.links]));
	for (const { name, description } of config?.friends ?? []) add(all, JSON.stringify([name, description]));
	for (const f of walk(path.join(contentDir, 'posts'))) {
		if (!/\.mdx?$/i.test(f)) continue;
		const source = fs.readFileSync(f, 'utf8');
		const yaml = source.match(/^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/)?.[1];
		const post = yaml ? parse(yaml) : null;
		if (post?.draft === true) continue;
		add(title, post?.title);
		// 正文标题也用于目录。常见标题和折叠块直接进标题集，其他写法仍由补充字库覆盖。
		for (const [, label] of source.matchAll(/^[ \t]{0,3}(?:#{1,6}[ \t]+|:::fold\[)(.+)$/gm)) add(title, label);
		add(body, post?.description);
		add(all, source);
	}
	for (const set of [title, body]) for (const ch of set) all.add(ch);
	const sorted = (set) => [...set].sort().join('');
	const rest = (set) => sorted([...all].filter((ch) => !set.has(ch)));
	const latin = sorted(all).replace(/[^ -ɏ -⁯©]/gu, '');
	return {
		titleZh: sorted(title), bodyZh: sorted(body), titleEn: latin, bodyEn: latin,
		titleZhText: rest(title), bodyZhText: rest(body),
	};
}

// 同一个字族中后声明的字形优先。只列较小的首屏集合，避免把全站码点都塞进 CSS。
function unicodeRange(text) {
	const ranges = [];
	for (const n of Array.from(text, (ch) => ch.codePointAt(0)).sort((a, b) => a - b)) {
		const last = ranges.at(-1);
		if (last && last[1] + 1 === n) last[1] = n;
		else ranges.push([n, n]);
	}
	return ranges.map(([a, b]) => 'U+' + a.toString(16) + (a === b ? '' : '-' + b.toString(16))).join(',');
}

/**
 * @returns 生成了哪些角色（给 CSS 变量用）
 */
export async function buildFonts(contentDir, siteDir, cfg = {}, config) {
	const outDir = path.join(siteDir, 'public', 'site-fonts');
	const cssFile = path.join(siteDir, 'src', 'styles', 'fonts.generated.css');
	const files = walk(path.join(contentDir, 'assets', 'fonts')).filter((f) => EXT.test(f));
	const found = {};
	for (const r of ROLES) {
		const want = cfg[r.key];
		if (want) {
			const p = path.resolve(contentDir, want);
			if (fs.existsSync(p)) found[r.key] = p;
			else console.warn(`  ⚠️  fonts.${r.key} 指向的文件不存在：${want}`);
			continue;
		}
		const f = files.find((x) => r.test(path.basename(x)));
		if (f) found[r.key] = f;
	}
	// 缓存记录不随站点发布。输出也校验哈希，文件缺失或损坏时自动重建。
	const cacheFile = path.join(siteDir, '.astro', 'font-subsets.json');
	let prevCache = {};
	try {
		prevCache = JSON.parse(fs.readFileSync(cacheFile, 'utf8')) ?? {};
	} catch {
		// 首次构建或缓存不可读。
	}
	const cache = {};
	const deps = digest(fs.readFileSync(path.join(siteDir, 'package-lock.json')));
	const chars = Object.keys(found).length ? charsets(contentDir, siteDir, config) : {};
	const urls = {};
	async function subset(role, src, source, hash) {
		const keep = chars[role];
		const name = `${role}.woff2`;
		const dest = path.join(outDir, name);
		if (!keep || !source) {
			fs.rmSync(dest, { force: true });
			return;
		}
		const key = digest(JSON.stringify([deps, hash, keep, 'woff2']));
		const old = prevCache[role];
		if (old?.key === key && fs.existsSync(dest) && digest(fs.readFileSync(dest)) === old.hash) {
			cache[role] = old;
			console.log(`  字体 ${role}：复用 ${name}`);
		} else {
			const { default: subsetFont } = await import('subset-font');
			const out = await subsetFont(source, keep, { targetFormat: 'woff2' });
			fs.mkdirSync(outDir, { recursive: true });
			fs.writeFileSync(dest, out);
			cache[role] = { key, hash: digest(out) };
			console.log(`  字体 ${role}：${path.basename(src)} → ${(out.length / 1024).toFixed(0)} KB`);
		}
		urls[role] = `/site-fonts/${name}?v=${cache[role].hash.slice(0, 16)}`;
	}
	for (const { key } of ROLES) {
		const src = found[key];
		const roles = key.endsWith('Zh') ? [key, key + 'Text'] : [key];
		try {
			const source = src && fs.readFileSync(src);
			const hash = source && digest(source);
			for (const role of roles) await subset(role, src, source, hash);
		} catch (e) {
			for (const role of roles) {
				delete urls[role];
				delete cache[role];
				fs.rmSync(path.join(outDir, role + '.woff2'), { force: true });
			}
			console.warn(`  ⚠️  字体 ${path.basename(src)} 裁剪失败（${e.message}），跳过`);
		}
	}
	if (JSON.stringify(cache) !== JSON.stringify(prevCache)) {
		fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
		fs.writeFileSync(cacheFile, JSON.stringify(cache));
	}

	// 用 unicode-range 把两种字体拼成一个字族，同一段话里中文、西文自动用各自的字体：
	//   Site Title  中文模式的标题：汉字用永乐大典 M，拉丁字母和数字用 Trajan
	//   Site Body   中文模式的正文：汉字和数字用永乐大典 R，拉丁字母用 Perpetua
	//   Site Trajan / Site Perpetua  英文模式整段用西文字体（汉字回退到上面两个）
	// 同一个字族里，后声明的 face 优先，所以覆盖全部字符的中文字体写在前面。
	// 西文字体覆盖全部 ASCII 标点和空格（不然中文模式下 "Tom's Blog" 里的空格、撇号会落到中文字体，和英文模式宽度不同、位置跳动）。
	// 正文的数字仍用中文字体（LATIN 不含 0-9）；标题的数字用西文（LATIN_NUM）。
	const LATIN = 'U+0020-002F, U+003A-007E, U+00A0-024F, U+2010-201F, U+2026';
	const LATIN_NUM = `U+0030-0039, ${LATIN}`;
	const face = (family, url, range) =>
		`@font-face {
	font-family: '${family}';
	src: url('${url}') format('woff2');
	font-display: swap;${range ? `
	unicode-range: ${range};` : ''}
}`;
	const faces = [];
	if (urls.titleZhText) faces.push(face('Site Title', urls.titleZhText));
	if (urls.titleZh) faces.push(face('Site Title', urls.titleZh, unicodeRange(chars.titleZh)));
	if (urls.titleEn) faces.push(face('Site Title', urls.titleEn, LATIN_NUM), face('Site Trajan', urls.titleEn));
	if (urls.bodyZhText) faces.push(face('Site Body', urls.bodyZhText));
	if (urls.bodyZh) faces.push(face('Site Body', urls.bodyZh, unicodeRange(chars.bodyZh)));
	if (urls.bodyEn) faces.push(face('Site Body', urls.bodyEn, LATIN), face('Site Perpetua', urls.bodyEn));
	const body = `/* 由 scripts/build-fonts.mjs 生成，别手改。已 gitignore。 */\n${faces.join('\n')}\n`;
	const prev = fs.existsSync(cssFile) ? fs.readFileSync(cssFile, 'utf8') : null;
	if (prev !== body) fs.writeFileSync(cssFile, body);
	if (!faces.length) console.log('  字体：内容目录 assets/fonts/ 里没有站点字体，用系统字体');
	return Object.keys(urls);
}
