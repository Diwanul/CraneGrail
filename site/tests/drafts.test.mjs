import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { readBoot } from '../scripts/release-check.mjs';

// 连续两次真实构建，复用 Astro 缓存。只复制代码并向上解析依赖，不碰作者的内容和 dist。
test('构建跳过草稿专属图片，撤回最后一篇正文时清理旧页面和资源', async (t) => {
	const site = fileURLToPath(new URL('../', import.meta.url));
	const cache = join(site, '.astro');
	mkdirSync(cache, { recursive: true });
	const root = mkdtempSync(join(cache, 'publication-'));
	t.after(() => rmSync(root, { recursive: true, force: true }));
	const cwd = join(root, 'site');
	const content = join(root, 'content');
	const dist = join(cwd, 'dist');
	const posts = join(content, 'posts');
	mkdirSync(cwd);
	for (const item of ['astro.config.mjs', 'package.json', 'package-lock.json', 'tsconfig.json', 'plugins', 'scripts',
		'src', 'public/staticwebapp.config.json']) {
		cpSync(join(site, item), join(cwd, item), {
			recursive: true,
			filter: (file) => !['content-assets', 'site.generated.ts', 'fonts.generated.css'].includes(basename(file)),
		});
	}
	const run = (script) => {
		const result = spawnSync(process.execPath, script, {
			cwd, encoding: 'utf8', timeout: 60000,
			env: { ...process.env, CONTENT_DIR: content, ASTRO_TELEMETRY_DISABLED: '1' },
		});
		assert.equal(result.status, 0, result.stdout + result.stderr);
	};
	const build = () => {
		run(['scripts/load-content.mjs']);
		run([join(site, 'node_modules', 'astro', 'bin', 'astro.mjs'), 'build']);
		const home = readBoot(readFileSync(join(dist, 'index.html'), 'utf8'));
		const index = JSON.parse(readFileSync(join(dist, home.indexURL.slice(1)), 'utf8'));
		assert.equal(index.posts.length, Number(existsSync(join(dist, 'article/index.html'))));
		return readdirSync(join(dist, '_astro')).join(' ');
	};
	mkdirSync(join(posts, 'article.assets'), { recursive: true });
	mkdirSync(join(content, 'assets'));
	const img = (background) => sharp({ create: { width: 30, height: 40, channels: 3, background } });
	writeFileSync(join(content, 'site.json'), JSON.stringify({
		site: { url: 'https://test.invalid' },
		cover: { slides: [{ image: 'assets/cover.JPG' }] },
		friends: [{ href: 'https://example.org', avatar: 'assets/friend.JpG' }],
	}));
	writeFileSync(join(content, 'assets/cover.JPG'), await img('red').jpeg().toBuffer());
	writeFileSync(join(content, 'assets/friend.JpG'), await img('blue').jpeg().toBuffer());
	writeFileSync(join(content, 'assets/unused.jpg'), await img('yellow').jpeg().toBuffer());
	writeFileSync(join(posts, 'article.assets/published.png'), await img('teal').png().toBuffer());
	writeFileSync(join(posts, 'draft-only.jpg'), await img('orange').jpeg().toBuffer());
	writeFileSync(join(posts, 'draft.md'), '---\ndraft: true\n---\n![图](./draft-only.jpg)');
	writeFileSync(join(posts, 'unfinished.mdx'), '---\ndraft: true\n---\n<Unfinished');
	const article = join(posts, 'article.md');
	const body = '\n---\n![图](./article.assets/published.png)';
	writeFileSync(article, '---\ntitle: 文章\npubDate: 2026-01-01' + body);
	const first = build();
	assert.match(first, /published\./);
	assert.match(first, /cover\./);
	assert.match(readFileSync(join(dist, 'about/index.html'), 'utf8'), /<img [^>]*class="friend-avatar"/);
	assert.doesNotMatch(first, /unused\.|draft-only\./);
	writeFileSync(article, '---\ndraft: true' + body);
	assert.doesNotMatch(build(), /unused\.|draft-only\.|published\./);
	assert.ok(!existsSync(join(dist, 'article/index.html')));
});
