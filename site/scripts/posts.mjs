import fs from 'node:fs';
import path from 'node:path';
import { parseFrontmatter } from '@astrojs/internal-helpers/frontmatter';
import { slug as githubSlug } from 'github-slugger';
import { globSync } from 'tinyglobby';

// 和 Astro 的默认网址一致。手写 slug 优先，子目录的 index.md 对应目录本身。
export function postSlug(file, data) {
	const slug = data.slug ? String(data.slug)
		: file.replace(/\.mdx?$/, '').split('/').map((s) => githubSlug(s)).join('/').replace(/\/index$/, '');
	if (slug.split('/').some((s) => !s || s === '.' || s === '..') || /[?#%\\\s]/.test(slug) ||
		/^(?:404|rss\.xml|robots\.txt|sitemap-index\.xml|sitemap-\d+\.xml|index\.html)(?:\/|$)/i.test(slug)) {
		throw new Error('posts/' + file + ' 的网址「/' + slug + '/」无效或与站点文件冲突，请修改文件名或 slug');
	}
	return slug;
}

/** 在渲染正文、收集图片和校验发布日期之前筛掉草稿。同一份清单也用于核对发布产物。 */
export function scanPosts(dir) {
	const published = [];
	const seen = new Map();
	let drafts = 0;
	const files = fs.existsSync(dir) ? globSync('**/*.{md,mdx}', { cwd: dir, followSymbolicLinks: false }).sort() : [];
	for (const file of files) {
		const source = fs.readFileSync(path.join(dir, file), 'utf8');
		let data;
		try {
			// 与 Astro 使用同一解析器，包括文件开头的空行、BOM、YAML 注释与 TOML。
			data = parseFrontmatter(source, { frontmatter: 'preserve' }).frontmatter;
		} catch (err) {
			throw new Error('posts/' + file + ' 的 YAML/TOML 无法解析\n' + err.message);
		}
		if (data.draft === true) {
			drafts++;
			continue;
		}
		const slug = postSlug(file, data);
		// Windows 的构建目录不区分大小写，保留原网址但不能让两篇文章写入同一文件。
		const key = slug.normalize('NFC').toLowerCase();
		if (seen.has(key)) {
			throw new Error('文章网址冲突 /' + slug + '/\n  posts/' + seen.get(key) + '\n  posts/' + file + '\n请修改文件名或指定不同的 slug');
		}
		seen.set(key, file);
		published.push({ file, slug, data, source });
	}
	return { published, drafts };
}
