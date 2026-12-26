import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import sharp from 'sharp';
import { loadContent, syncImages } from '../scripts/load-content.mjs';
import { checkPublication, checkTarget, verifyDeployment } from '../scripts/release-check.mjs';

function fixture(t) {
	const dir = mkdtempSync(join(tmpdir(), 'cranegrail-publish-'));
	const env = process.env.CONTENT_DIR;
	process.env.CONTENT_DIR = dir;
	t.after(() => {
		if (env === undefined) delete process.env.CONTENT_DIR;
		else process.env.CONTENT_DIR = env;
		rmSync(dir, { recursive: true, force: true });
	});
	const put = (file, body) => {
		const path = join(dir, file);
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, body);
		return path;
	};
	const post = (name, meta) => put('posts/' + name, '\uFEFF---\r\n' + meta + '\r\n---\r\n正文');
	return { dir, put, post };
}

test('正式文章用 YAML 解析分类和置顶，跳过没有日期的草稿并保留中文子目录', (t) => {
	const { post, put } = fixture(t);
	post('随笔/月（上）.md', 'category: "夜话" # 分类注释');
	post('abc/index.mdx', "category: 'life'");
	post('unpublished.md', 'draft: true # 写一半\ncategory: hidden\nslug: abc');
	put('posts/blank.md', '\r\n---\r\ndraft: true\r\n---\r\n正文');
	put('posts/partial.mdx', '+++\ndraft = true\n+++\n<Unfinished');
	put('site.json', JSON.stringify({ pinned: ['abc', ' abc ', '随笔/月上', 'unpublished', 'missing'] }));
	const { posts, config, warnings } = loadContent();
	assert.equal(posts.drafts, 3);
	assert.deepEqual(posts.published.map((p) => p.slug), ['abc', '随笔/月上']);
	assert.deepEqual(config.categories.map((c) => c.id), ['pinned', 'latest', 'life', '夜话', 'other']);
	assert.deepEqual(config.pinned, ['abc', '随笔/月上']);
	assert.match(warnings.join(' '), /重复.*unpublished.*missing/);
});

test('同网址的中文文件、手写 slug、目录 index 和站点保留地址在构建前被拒绝', (t) => {
	const { post } = fixture(t);
	post('男人与男孩（续）.md', 'title: A');
	post('男人与男孩续.md', 'title: B');
	assert.throws(loadContent, /男人与男孩续\.md[\s\S]*男人与男孩（续）\.md/);
	post('男人与男孩续.md', 'draft: true');
	post('folder/index.md', 'title: C');
	post('different.mdx', 'slug: folder');
	assert.throws(loadContent, /网址冲突.*folder/);
	post('different.mdx', 'slug: FOLDER');
	assert.throws(loadContent, /网址冲突.*folder/i);
	post('different.mdx', 'slug: rss.xml');
	assert.throws(loadContent, /rss\.xml/);
	post('different.mdx', 'title: [');
	assert.throws(loadContent, /different\.mdx.*YAML/);
});

test('图片按引用同步，支持大写扩展名、清除撤下图片、识别等长旧时间的文件', (t) => {
	const { dir, put } = fixture(t);
	const avatar = put('assets/faces/pic.JpG', 'aaa');
	put('assets/bg.PNG', 'bg');
	put('assets/links/social.SVG', 'icon');
	put('assets/hidden.PNG', 'hidden');
	put('assets/visible.PNG', 'visible');
	put('posts/hidden.md', '---\ndraft: true\ncategory: hidden\n---\n正文');
	put('posts/visible.md', '---\ncategory: visible\n---\n正文');
	put('assets/cover.jpg', 'unused');
	put('assets/not-an-image.pdf', 'pdf');
	put('site.json', JSON.stringify({
		avatar: 'assets/not-an-image.pdf',
		categories: [{ id: 'hidden', icon: 'assets/hidden.PNG' }, { id: 'visible', icon: 'assets/visible.PNG' }],
		friends: [{ href: 'https://example.org', avatar: 'assets/faces/pic.JpG' }],
		links: [{ href: '/rss.xml', icon: 'assets/links/social.SVG' }],
		cover: { slides: [{ image: 'assets/bg.PNG' }] },
	}));
	const dest = join(dir, 'copy');
	const content = loadContent();
	assert.equal(content.config.avatar, null);
	assert.equal(content.warnings.length, 1);
	syncImages(content, dest);
	const target = join(dest, 'faces/pic.JpG');
	assert.equal(readFileSync(target, 'utf8'), 'aaa');
	assert.equal(readFileSync(join(dest, 'bg.PNG'), 'utf8'), 'bg');
	assert.equal(readFileSync(join(dest, 'links/social.SVG'), 'utf8'), 'icon');
	assert.ok(!existsSync(join(dest, 'hidden.PNG')));
	assert.equal(readFileSync(join(dest, 'visible.PNG'), 'utf8'), 'visible');
	assert.ok(!existsSync(join(dest, 'cover.jpg')));
	writeFileSync(avatar, 'bbb');
	utimesSync(avatar, 10000, 10000);
	syncImages(content, dest);
	assert.equal(readFileSync(target, 'utf8'), 'bbb');
	put('site.json', '{}');
	syncImages(loadContent(), dest);
	assert.ok(!existsSync(target));
});

test('tidy --write 只改文章 .assets 副本，保留站点图片和其他源图', async (t) => {
	const { put } = fixture(t);
	const raw = await sharp({ create: { width: 2440, height: 12, channels: 3, background: 'red' } }).png({ compressionLevel: 0 }).toBuffer();
	const protectedFiles = ['assets/cover.png', 'assets/faces/avatar.png', 'assets/icon.png', 'posts/original.png'].map((name) => put(name, raw));
	const copy = put('posts/series/one.assets/copy.PNG', raw);
	const run = spawnSync(process.execPath, [fileURLToPath(new URL('../scripts/tidy-images.mjs', import.meta.url)), '--write'], { encoding: 'utf8' });
	assert.equal(run.status, 0, run.stderr);
	for (const file of protectedFiles) assert.deepEqual(readFileSync(file), raw);
	assert.equal((await sharp(copy).metadata()).width, 2400);
});

const origin = 'https://blog.test';
const home = { home: { url: origin + '/' }, indexURL: '/post-index/version.json', open: null };
const index = { posts: [{ slug: 'about' }, { slug: '文章' }], pinned: [] };
const rss = '<rss><channel><link>' + origin + '/</link><item><title>A &amp; B</title><link>' +
	new URL('/文章/', origin).href + '</link><pubDate>Thu, 01 Jan 2026 00:00:00 GMT</pubDate></item></channel></rss>';

test('发布前核对站点绑定、文章清单、RSS 地址、条目和 XML 完整性', () => {
	const published = index.posts.map(({ slug }) => ({ slug, data: { title: 'A & B', pubDate: '2026-01-01' } }));
	const content = { config: { site: { url: origin }, pinned: [] }, posts: { published } };
	assert.equal(checkTarget(origin, { hosts: ['blog.test'] }), origin);
	assert.throws(() => checkTarget(origin, { hosts: ['demo.test'] }), /未绑定/);
	assert.throws(() => checkTarget(origin, { expectedHost: 'other.test' }), /预期域名/);
	assert.throws(() => checkTarget('https://example.com'), /正式站点/);
	assert.equal(checkPublication(content, home, index, rss), 1);
	assert.throws(() => checkPublication(content, home, { ...index, posts: [] }, rss), /清单/);
	assert.throws(() => checkPublication(content, home, index, rss.replace(/<item>.*<\/item>/, '')), /数量/);
	assert.throws(() => checkPublication(content, home, index, rss.replace('blog.test', 'demo.test')), /地址/);
	assert.throws(() => checkPublication(content, home, index, rss.replace('A &amp; B', 'B')), /标题/);
	assert.throws(() => checkPublication(content, home, index, rss.replace('2026', '2025')), /发布日期/);
	assert.throws(() => checkPublication(content, home, index, rss.slice(0, -6)), /格式/);
});

test('上传后访问首页、索引、文章与 RSS，旧缓存会重试，错误页和失效链接会报告失败', async (t) => {
	const { dir, put } = fixture(t);
	const html = (data) => '<script type="application/json" id="boot">' + JSON.stringify(data) + '</script>';
	const files = {
		'/': html(home) + '<link rel="stylesheet" href="/_astro/new.css">',
		[home.indexURL]: JSON.stringify(index),
		'/文章/': html({ ...home, open: '文章' }) + '<section class="reader-doc"></section>',
		'/rss.xml': rss,
	};
	put('index.html', files['/']);
	put(home.indexURL.slice(1), files[home.indexURL]);
	put('rss.xml', rss);
	const visited = [];
	const request = async (url) => {
		const path = decodeURIComponent(url.pathname);
		visited.push(path);
		if (visited.length === 1) return new Response(html({ ...home, indexURL: '/old.json' }));
		return path in files ? new Response(files[path]) : new Response('missing', { status: 404 });
	};
	const verify = () => verifyDeployment(origin, dir, { request, attempts: 2, delay: 0 });
	await verify();
	assert.deepEqual(visited, ['/', '/', home.indexURL, '/文章/', '/rss.xml']);
	const current = files['/'];
	files['/'] = current.replace('new.css', 'old.css');
	await assert.rejects(verify, /旧版本/);
	files['/'] = current;
	files['/文章/'] = files['/'];
	await assert.rejects(verify, /文章页异常/);
	delete files['/rss.xml'];
	await assert.rejects(verify, /rss.xml HTTP 404/);
});
