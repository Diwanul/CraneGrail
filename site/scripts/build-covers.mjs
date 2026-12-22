import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');

// sharp 的原始像素比较不会反映浏览器对 PNG 附加色彩信息的处理。
// 只接受默认 sRGB 或常见的 0.45455 伽马，保守跳过其他声明和动画。
function standardPng(source) {
	for (let i = 8; i + 12 <= source.length;) {
		const size = source.readUInt32BE(i);
		const chunk = source.toString('ascii', i + 4, i + 8);
		if (i + size + 12 > source.length) return false;
		if (['acTL', 'iCCP', 'cICP', 'cHRM', 'mDCV', 'cLLI'].includes(chunk)) return false;
		if (chunk === 'gAMA' && (size !== 4 || source.readUInt32BE(i + 8) !== 45455)) return false;
		if (chunk === 'IEND') return true;
		i += size + 12;
	}
	return false;
}

/** 只处理普通的 8 位 sRGB 静态 PNG。带色彩配置、旋转或动画的图片沿用原文件。 */
export async function losslessWebp(source) {
	const meta = await sharp(source).metadata();
	if (meta.format !== 'png' || meta.space !== 'srgb' || meta.depth !== 'uchar' || meta.hasProfile ||
		(meta.orientation ?? 1) !== 1 || (meta.pages ?? 1) !== 1 || !standardPng(source)) return null;
	const bytes = await sharp(source).webp({ lossless: true, effort: 4 }).toBuffer();
	if (bytes.length >= source.length) return null;
	const rgba = (input) => sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
	const original = await rgba(source);
	const decoded = await rgba(bytes);
	if (original.info.width !== decoded.info.width || original.info.height !== decoded.info.height ||
		!original.data.equals(decoded.data)) return null;
	return bytes;
}

/** 逐张验证，重建时校验缓存。源图始终保留在内容目录，构建目录只复制当前用的版本。 */
export async function buildCovers(contentDir, siteDir, slides) {
	const covers = {};
	const folder = path.join(siteDir, '.astro', 'covers');
	const concurrency = sharp.concurrency();
	sharp.concurrency(Math.min(concurrency, 2));
	try {
		for (const image of new Set(slides.map((s) => s.image))) {
			if (!/\.png$/i.test(image)) continue;
			try {
				const source = fs.readFileSync(path.join(contentDir, image));
				const key = hash(source) + '-' + sharp.versions.sharp + '-v2';
				const cache = path.join(folder, key + '.json');
				let name;
				try {
					const saved = JSON.parse(fs.readFileSync(cache, 'utf8'));
					if (saved === null) continue;
					if (/^[a-f0-9]{64}$/.test(saved) && hash(fs.readFileSync(path.join(folder, saved + '.webp'))) === saved) name = saved;
				} catch {
					// 首次构建或缓存损坏，重新比较。
				}
				if (!name) {
					const bytes = await losslessWebp(source);
					fs.mkdirSync(folder, { recursive: true });
					name = bytes && hash(bytes);
					if (bytes) fs.writeFileSync(path.join(folder, name + '.webp'), bytes);
					fs.writeFileSync(cache, JSON.stringify(name));
					if (!name) continue;
				}
				const file = path.join(folder, name + '.webp');
				covers[image] = { file, src: '/site/covers/' + name.slice(0, 20) + '.webp', bytes: fs.statSync(file).size };
			} catch (err) {
				console.warn(`  封面 ${image} 保留原图（${err.message}）`);
			}
		}
	} finally {
		sharp.concurrency(concurrency);
	}
	return covers;
}
