#!/usr/bin/env node
// 给文章里的图片瘦身：手机/相机原图动辄 5MB+，留着只会拖慢构建、占满磁盘。
// Astro 构建时本来就会生成优化过的 webp，这里瘦的是**源文件**。
//
//   npm run tidy            只体检，报告能省多少，不改任何文件
//   npm run tidy -- --write 只覆盖 posts/ 下 *.assets/ 中的文章配图副本。操作前请备份。
// 永远不改站点封面、头像和图标，展示用的小图由构建生成。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { loadContent } from './load-content.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BLOG_DIR = path.resolve(HERE, '..', '..');
const { contentDir } = loadContent();

const MAX_WIDTH = 2400;
const JPEG_QUALITY = 82;
const EXTS = new Set(['.jpg', '.jpeg', '.png']);

const WRITE = process.argv.includes('--write');

function walk(dir, out = [], inAssets = false) {
	if (!fs.existsSync(dir)) return out;
	for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
		const p = path.join(dir, e.name);
		if (e.isDirectory()) walk(p, out, inAssets || e.name.endsWith('.assets'));
		else if (inAssets && e.isFile() && EXTS.has(path.extname(e.name).toLowerCase())) out.push(p);
	}
	return out;
}

const files = walk(path.join(contentDir, 'posts'));
if (files.length === 0) {
	console.log('没有可处理的文章配图。封面、头像和图标始终保留原图。');
	process.exit(0);
}

let savedTotal = 0;
let touched = 0;
const kb = (n) => `${(n / 1024).toFixed(0)}kB`;

for (const file of files) {
	const { size: before, nlink } = fs.statSync(file);
	// 硬链接可能与站点原图共用同一个文件。
	if (nlink > 1) continue;
	const ext = path.extname(file).toLowerCase();

	let pipeline;
	try {
		const img = sharp(file);
		const meta = await img.metadata();
		const needResize = (meta.width ?? 0) > MAX_WIDTH;
		pipeline = img.autoOrient();
		if (needResize) pipeline.resize({ width: MAX_WIDTH, withoutEnlargement: true });
		pipeline = ext === '.png' ? pipeline.png({ compressionLevel: 9 }) : pipeline.jpeg({ quality: JPEG_QUALITY, mozjpeg: true });
	} catch (err) {
		console.log(`  跳过（读不出来）${path.relative(BLOG_DIR, file)}: ${err.message}`);
		continue;
	}

	const buf = await pipeline.toBuffer();
	const saved = before - buf.length;
	// 省不到 10% 就别动，避免无意义的重编码损失画质
	if (saved <= 0 || saved / before < 0.1) continue;

	touched++;
	savedTotal += saved;
	console.log(`  ${WRITE ? '压缩' : '可压缩'} ${path.relative(BLOG_DIR, file)}  ${kb(before)} → ${kb(buf.length)}`);
	if (WRITE) fs.writeFileSync(file, buf);
}

console.log(
	`\n扫了 ${files.length} 张图，${touched} 张值得压，合计${WRITE ? '已省下' : '可省下'} ${kb(savedTotal)}。` +
		(WRITE || touched === 0 ? '' : '\n要真的压缩：npm run tidy -- --write'),
);
