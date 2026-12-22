import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const dist = new URL('../dist/', import.meta.url);
const read = (path) => readFileSync(new URL(path, dist), 'utf8');
const boot = (html) => JSON.parse(html.match(/<script[^>]+id="boot"[^>]*>(.*?)<\/script>/s)[1]);

test('首页和每篇文章引用同一份索引，直达页不重复携带列表', () => {
	const home = read('index.html');
	const { indexURL, startCat } = boot(home);
	const json = read(indexURL.slice(1));
	const { posts, pinned } = JSON.parse(json);
	const version = createHash('sha256').update(json).digest('hex').slice(0, 16);
	assert.equal(indexURL, '/post-index/' + version + '.json');
	const categories = [...home.matchAll(/<ol class="list" data-cat="([^"]+)"/g)].map((m) => m[1]);
	const articles = posts.filter((p) => p.slug !== 'about');
	const initial = pinned.length ? 'pinned' : articles.length || !posts.length ? 'latest' : posts[0].category;
	assert.equal(categories[startCat + 1], initial);
	const slugs = new Set(posts.map((p) => p.slug));
	assert.equal(slugs.size, posts.length);
	assert.ok(pinned.every((slug) => slugs.has(slug)));
	const links = home.match(/<ol id="post-links"[^>]*>(.*?)<\/ol>/s)[1];
	assert.doesNotMatch(home, /id="(?:post-links|home)"[^>]*\b(?:inert|hidden)\b/);
	assert.equal(home.includes('id="back-cover"'), boot(home).slides.length > 0);
	assert.equal(/class="home-hint"[^>]*Esc 封面/.test(home), boot(home).slides.length > 0);
	assert.equal((links.match(/<a href=/g) ?? []).length, posts.length);
	assert.ok(!('search' in boot(home)));
	for (const post of posts) {
		assert.ok(categories.includes(post.category));
		const html = read(post.slug + '/index.html');
		const page = boot(html);
		assert.equal(page.open, post.slug);
		assert.equal(page.indexURL, indexURL);
		assert.match(html, /<a class="plain-home" href="\/"/);
		assert.doesNotMatch(html, /id="reader"[^>]*\binert\b/);
		assert.ok(!('search' in page));
		assert.doesNotMatch(html, /id="post-links"|<li class="block" data-slug=/);
	}
});

test('首页隐藏返回按钮，直达文章和关于页时显示返回按钮并提供阅读快捷键', () => {
	const home = read('index.html');
	const { posts } = JSON.parse(read(boot(home).indexURL.slice(1)));
	const button = (html) => html.match(/<button [^>]*id="reader-home"[^>]*>/)?.[0] ?? '';
	assert.match(button(home), /\shidden\b/);
	for (const slug of new Set(['about', ...posts.map((p) => p.slug)])) {
		const page = read(slug + '/index.html');
		assert.match(page, /<html [^>]*class="reading"/);
		assert.match(button(page), /aria-label="[^"]+"/);
		assert.doesNotMatch(button(page), /\shidden\b/);
		assert.match(page, /class="read-hint"[^>]*data-zh="[^"]*翻页[^"]*滚动[^"]*Esc 回到主页"/);
	}
});

test('分类按钮、计数和列表一一对应，空分类隐藏，空站保留入口', () => {
	const home = read('index.html');
	const { posts, pinned } = JSON.parse(read(boot(home).indexURL.slice(1)));
	const expected = new Map();
	for (const post of posts) expected.set(post.category, (expected.get(post.category) ?? 0) + 1);
	if (pinned.length) expected.set('pinned', pinned.length);
	const articles = posts.filter((p) => p.slug !== 'about');
	if (articles.length || !posts.length) expected.set('latest', articles.length);
	const lists = [...home.matchAll(/<ol class="list" data-cat="([^"]+)"/g)].map((m) => m[1]);
	const cards = [...home.matchAll(/<button class="cat"[^>]*data-cat="([^"]+)"[^>]*>(.*?)<\/button>/gs)];
	assert.deepEqual(lists, ['search', ...cards.map((m) => m[1])]);
	assert.equal(cards.length, expected.size);
	assert.deepEqual(new Map(cards.map(([, id, body]) => [id, Number(body.match(/class="cat-count">(\d+)</)[1])])), expected);
});

test('RSS 只列文章，关于页仍可直达', () => {
	const { posts } = JSON.parse(read(boot(read('index.html')).indexURL.slice(1)));
	const xml = read('rss.xml');
	const links = [...xml.matchAll(/<item>(.*?)<\/item>/gs)].map(([, item]) =>
		decodeURIComponent(new URL(item.match(/<link>(.*?)<\/link>/)[1]).pathname));
	assert.deepEqual(links, posts.filter((p) => p.slug !== 'about').map((p) => '/' + p.slug + '/'));
	assert.equal(boot(read('about/index.html')).open, 'about');
});
