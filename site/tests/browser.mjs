import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { loadContent } from '../scripts/load-content.mjs';
import { article, base, boot, headers, launch, makePage, posts, read } from './browser-page.mjs';

let browser;
before(async () => { browser = await launch(); });
after(async () => browser?.close());

async function page(t, options = {}, path = '/') {
	const p = await makePage(browser, options);
	t.after(async () => {
		await p.close();
		assert.deepEqual(p.errors, []);
	});
	await p.open(path);
	return p;
}

const href = article && '/' + article.slug + '/';
const articleTest = { skip: !article };

test('友链只出现在关于页末尾，首页进入和无脚本直达一致，空列表不占位', async (t) => {
	const { config: { friends, links, email, defaultLang } } = loadContent();
	const home = await page(t, { home: true });
	await home.ready();
	assert.equal(await home.locator('.friends').count(), 0);
	await home.locator('#avatar-btn').click();
	await home.read();
	const direct = await page(t, { js: false, width: 320 }, '/about/');
	for (const p of [home, direct]) {
		if (await p.locator('.about-head').count()) {
			assert.equal(await p.locator('.ah-links a').count(), links.length + Number(!!email));
		}
		assert.equal(await p.locator('.friends').count(), Number(friends.length > 0));
		if (!friends.length) continue;
		assert.equal(await p.locator('.about-empty').count(), 0);
		const list = p.locator('.reader-doc > .doc-body + .friends:last-child .friend-list');
		assert.deepEqual(await list.locator('.friend-name').allTextContents(), friends.map((f) => f.name[defaultLang]));
		assert.deepEqual(await list.locator('a[target="_blank"][rel~="noopener"]').evaluateAll((items) => items.map((a) => a.href)),
			friends.map((f) => f.href));
		await list.scrollIntoViewIfNeeded();
		await list.locator('img').evaluateAll((images) => Promise.all(images.map((img) => img.decode())));
		assert.equal(await list.locator('.friend-avatar').count(), friends.length);
		assert.ok(await list.evaluate((el) => el.scrollWidth <= el.clientWidth));
		assert.ok(await list.locator('a').first().isVisible());
	}
	for (const { slug } of posts) {
		if (slug !== 'about') assert.doesNotMatch(read(slug + '/index.html'), /<section class="friends"/);
	}
});

const mathPost = posts.find((p) => p.slug !== 'about' && read(p.slug + '/index.html').includes('class="katex"'));
test('从首页点入和无脚本直达都可阅读公式，首页不预载数学字体', { skip: !mathPost }, async (t) => {
	const { slug } = mathPost;
	const home = await page(t, { home: true, selected: slug });
	await home.ready();
	assert.ok(!home.requests.some((name) => name.includes('KaTeX_')));
	await home.active.click();
	await home.read();
	assert.equal(await home.locator('.reader-doc').getAttribute('data-slug'), slug);
	const direct = await page(t, { js: false, width: 360 }, '/' + slug + '/');
	for (const p of [home, direct]) {
		const formula = p.locator('.doc-body .katex').first();
		assert.equal(await formula.locator('.katex-mathml').evaluate((el) => el.offsetWidth), 1);
		assert.match(await formula.evaluate((el) => getComputedStyle(el).fontFamily), /KaTeX_Main/);
		assert.equal(await formula.locator('.katex-html').getAttribute('aria-hidden'), 'true');
	}
});

test('没有脚本或主模块加载失败时，首页和直达文章仍可读', articleTest, async (t) => {
	for (const options of [
		{ js: false },
		{ intercept: ({ route, name }) => name.endsWith('.js') && route.abort().then(() => true) },
	]) {
		const p = await page(t, options);
		await p.locator('#post-links a').filter({ hasText: article.title }).first().click();
		await p.waitForURL((url) => decodeURIComponent(url.pathname) === href);
		await p.locator('.plain-home').waitFor();
		assert.equal(await p.locator('#reader').evaluate((el) => getComputedStyle(el).opacity), '1');
		assert.ok(await p.locator('.doc-info').isVisible());
		await p.locator('.plain-home').click();
		await p.locator('#post-links').waitFor();
	}
});

test('索引失败时普通文章入口仍然存在', articleTest, async (t) => {
	const p = await page(t, { home: true, width: 568, height: 320, intercept: ({ route, name }) => name === boot.indexURL && route.abort().then(() => true) });
	await p.locator('html.fallback #post-links').waitFor();
	assert.equal(await p.locator('#post-links a').count(), posts.length);
	await p.waitForLoadState('load');
	const last = p.locator('#post-links a').last();
	await last.focus();
	// 有长列表时，浏览器为了让焦点可见而产生的滚动不能被增强界面复位。
	await p.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
	assert.ok(await last.evaluate((a) => a.getBoundingClientRect().top < innerHeight && a.getBoundingClientRect().bottom > 0));
});

test('入场时后退、退场时前进，最终地址、正文、焦点和分享信息一致', articleTest, async (t) => {
	const p = await page(t, { home: true, reduce: false });
	await p.ready();
	const meta = () => p.evaluate(() => Object.fromEntries([
		['title', document.title], ['canonical', document.querySelector('link[rel=canonical]').href],
		...Array.from(document.head.querySelectorAll('meta[property], meta[name=description], meta[name^="twitter:"]'),
			(el) => [el.name || el.getAttribute('property'), el.content]),
	]));
	const home = await meta();
	await p.active.click();
	await p.waitForSelector('html.reading #reader[inert] .reader-doc');
	const slug = await p.locator('.reader-doc').getAttribute('data-slug');
	const original = await meta();
	await p.goBack();
	await p.ready();
	assert.equal(new URL(p.url()).pathname, '/');
	assert.deepEqual(await meta(), home);
	assert.equal(await p.active.evaluate((a) => a === document.activeElement), true);
	await p.goForward();
	await p.read();
	await p.goBack();
	await p.waitForSelector('html.reading #reader[inert]');
	await p.goForward();
	await p.read();
	assert.equal(decodeURIComponent(new URL(p.url()).pathname), '/' + slug + '/');
	assert.deepEqual(await meta(), original);
	await p.reload();
	await p.read();
	assert.deepEqual(await meta(), original);
	await p.locator('#reader-home').click();
	await p.ready();
	assert.deepEqual(await meta(), home);
	assert.equal(await p.active.evaluate((a) => a.parentElement.dataset.slug), slug);
});

test('慢请求可以取消，迟到的旧正文不会打开，失败后可重试', articleTest, async (t) => {
	let release;
	const delayed = new Promise((done) => { release = done; });
	let requests = 0;
	const p = await page(t, {
		home: true,
		intercept: async ({ route, name, req }) => {
			if (!name.endsWith('/') || req.resourceType() !== 'fetch') return;
			requests++;
			if (requests === 1) await delayed;
			else if (requests === 2) {
				await route.abort();
				return true;
			}
		},
	});
	await p.ready();
	await p.keyboard.press('Enter');
	await p.locator('#load-cancel').waitFor();
	assert.ok(await p.locator('#load-link').isVisible());
	assert.equal(await p.active.evaluate((el) => getComputedStyle(el).opacity), '1');
	await p.keyboard.press('Escape');
	release();
	await p.ready();
	assert.equal(p.url(), base + '/');
	await p.keyboard.press('Enter');
	await p.locator('#load-retry').waitFor();
	assert.ok(await p.locator('#load-link').isVisible());
	assert.equal(decodeURIComponent(new URL(await p.locator('#load-link').getAttribute('href'), base).pathname), href);
	const notice = await p.locator('#load-notice').boundingBox();
	const title = await p.active.locator('.title').boundingBox();
	assert.ok(notice.x + notice.width < title.x || notice.y + notice.height < title.y || notice.y > title.y + title.height);
	await p.locator('#load-retry').click();
	await p.read();
	assert.equal(requests, 3);
	assert.ok(await p.locator('#load-notice').isHidden());
});

test('从直达页首次回主页时仍可取消并继续阅读', articleTest, async (t) => {
	let release;
	const delay = new Promise((done) => { release = done; });
	let first = true;
	const p = await page(t, { intercept: async ({ name }) => {
		if (name === boot.indexURL && first) {
			first = false;
			await delay;
		}
	} }, href);
	await p.read();
	assert.ok(!p.requests.includes(boot.indexURL));
	await p.locator('#reader-home').click();
	await p.locator('#load-cancel').click();
	assert.ok(await p.locator('#reader-home').isVisible());
	assert.equal(decodeURIComponent(new URL(p.url()).pathname), href);
	release();
	await p.locator('#reader-home').click();
	await p.ready();
	assert.equal(p.url(), base + '/');
});

test('收框途中进入主页再回封面，保存的图片和台词同步', { skip: boot.slides.length < 2 }, async (t) => {
	const p = await page(t, { reduce: false });
	await p.cover();
	await p.keyboard.press('ArrowRight');
	await p.waitForTimeout(200);
	await p.keyboard.press('Enter');
	await p.ready();
	await p.locator('#back-cover').click();
	await p.cover();
	const state = await p.evaluate(() => ({
		index: JSON.parse(sessionStorage.getItem('home:v2')).slide,
		src: document.querySelector('.bg img').getAttribute('src'),
		line: document.querySelector('#line').textContent,
	}));
	assert.equal(state.src, boot.slides[state.index].src);
	assert.equal(state.line, boot.slides[state.index].body.zh);
});

test('页面显示的日期不随阅读时区变化，列表、站内打开与刷新一致', articleTest, async (t) => {
	const results = [];
	for (const timezoneId of ['Asia/Shanghai', 'America/Los_Angeles']) {
		const p = await page(t, { home: true, timezoneId });
		await p.ready();
		const listDate = await p.active.locator('time').innerText();
		await p.active.click();
		await p.read();
		const dates = () => p.locator('#read-info time').allInnerTexts();
		const opened = await dates();
		assert.equal(listDate, opened.at(-1));
		await p.reload();
		await p.read();
		assert.deepEqual(await dates(), opened);
		results.push(opened);
	}
	assert.deepEqual(results[0], results[1]);
});

test('读完再打开可从进度线左下角回到文首，中途续读不显示重读入口', articleTest, async (t) => {
	const p = await page(t, { width: 390, height: 844, intercept: async ({ name, route, file }) => {
		if (name !== href) return;
		// 固定为有足够滚动空间的长文，让很短的文章和示例站也能复用同一套测试。
		const body = readFileSync(file, 'utf8').replace(/(<div class="prose doc-body[^"]*">)/, '$1' + '<p>段落</p>'.repeat(95));
		await route.fulfill({ body, headers, contentType: 'text/html' });
		return true;
	} }, href);
	await p.read();
	const key = 'reading:v1:' + article.slug;
	const reader = p.locator('#reader');
	const restart = p.locator('#read-start');
	await p.evaluate(() => document.fonts.ready);
	assert.ok(await restart.isHidden());
	await reader.evaluate((r) => { r.scrollTop = r.scrollHeight; });
	await p.waitForFunction((key) => JSON.parse(localStorage.getItem(key))?.ratio === 1, key);
	assert.ok(await restart.isHidden());
	await p.reload();
	await p.read();
	await restart.waitFor();
	const widths = {};
	for (const [width, height] of [[320, 568], [568, 320], [844, 390], [720, 840], [721, 840], [1080, 840],
		[1081, 840], [1366, 768], [1920, 1080], [390, 844]]) {
		await p.setViewportSize({ width, height });
		await p.waitForFunction(() => {
			const rail = document.querySelector('.toc-view').getBoundingClientRect();
			const cat = document.querySelector('.cat.active').getBoundingClientRect();
			const x = parseFloat(getComputedStyle(document.querySelector('#stage')).getPropertyValue('--rail-x'));
			return Math.abs(rail.x + rail.width / 2 - x) < 1 && Math.abs(cat.left - x) < 1;
		});
		const layout = await p.evaluate(() => {
			const rect = (sel) => document.querySelector(sel).getBoundingClientRect();
			const body = rect('.reader-doc'), rail = rect('.toc-view'), restart = rect('#read-start');
			const info = rect('#read-info'), box = rect('#reader'), cat = rect('.cat.active');
			return {
				width: body.width,
				clear: body.right <= innerWidth && body.left > rail.right && info.left > cat.right &&
					info.top >= box.bottom && info.bottom <= innerHeight,
				restart: restart.width > 0 && restart.left >= 0 && restart.right < rail.left + rail.width / 2 &&
					restart.bottom <= box.bottom && restart.top >= box.top,
			};
		});
		assert.ok(layout.clear && layout.restart, JSON.stringify({ width, height, layout }));
		assert.ok(await reader.evaluate((r) => Math.abs(r.scrollHeight - r.clientHeight - r.scrollTop) <= 1));
		widths[width] = layout.width;
	}
	for (const width of [720, 1080]) assert.ok(Math.abs(widths[width] - widths[width + 1]) < 2);
	await restart.click();
	assert.equal(await reader.evaluate((r) => r.scrollTop), 0);
	assert.equal(await p.evaluate((key) => localStorage.getItem(key), key), null);
	assert.ok(await restart.isHidden());
	await reader.evaluate((r) => { r.scrollTop = (r.scrollHeight - r.clientHeight) * 0.4; });
	await p.waitForFunction((key) => JSON.parse(localStorage.getItem(key))?.ratio > 0, key);
	await p.reload();
	await p.read();
	await p.evaluate(() => document.fonts.ready);
	assert.ok(await restart.isHidden());
	assert.ok(await reader.evaluate((r) => Math.abs(r.scrollTop / (r.scrollHeight - r.clientHeight) - 0.4) < 0.02));
});

test('搜索后进文章、返回、进关于、再返回仍保留结果和选中项', { skip: !article || !posts.some((p) => p.slug === 'about') }, async (t) => {
	const p = await page(t, { home: true, width: 390, height: 844 });
	await p.ready();
	await p.locator('#search-btn').click();
	await p.locator('#search-input').fill(article.title);
	await p.keyboard.press('Enter');
	const results = p.locator('.list[data-cat="search"]:not([hidden])[data-open="1"]:not([inert]) .block.active a');
	await results.click();
	await p.read();
	const slug = await p.locator('.reader-doc').getAttribute('data-slug');
	await p.locator('#reader-home').click();
	await results.waitFor();
	await p.locator('#avatar-btn').click();
	await p.read();
	assert.equal(await p.locator('.reader-doc').getAttribute('data-slug'), 'about');
	assert.ok(await p.locator('#read-start').isHidden());
	await p.locator('.ah-av').click();
	await results.waitFor();
	assert.equal(await results.evaluate((a) => a.parentElement.dataset.slug), slug);
});

test('减弱动态效果时停止轮播，手动切图可用，损坏图片不会推进错误的台词', { skip: boot.slides.length < 3 }, async (t) => {
	const p = await page(t, { intercept: async ({ name, route, file }) => {
		if (name === '/') {
			const body = readFileSync(file, 'utf8').replace(/"interval":\d+/, '"interval":100');
			await route.fulfill({ body, headers, contentType: 'text/html' });
			return true;
		}
		const second = boot.slides[1];
		if (name === decodeURIComponent(second.src) || second.srcset?.includes(encodeURI(name))) {
			await route.abort();
			return true;
		}
	} });
	await p.cover();
	await p.waitForTimeout(350);
	const index = () => p.evaluate(() => JSON.parse(sessionStorage.getItem('home:v2')).slide);
	assert.equal(await index(), 0);
	await p.keyboard.press('ArrowRight');
	await p.waitForFunction(() => JSON.parse(sessionStorage.getItem('home:v2')).slide === 2);
	await p.cover();
	assert.equal(await p.locator('#line').textContent(), boot.slides[2].body.zh);
	assert.equal(await p.locator('.bg img').getAttribute('src'), boot.slides[2].src);
	await p.keyboard.press('Enter');
	await p.ready();
	assert.ok(await p.locator('#back-cover').isVisible());
	assert.equal(await p.locator('.veil').evaluate((el) => Number(getComputedStyle(el).opacity)), 1 - boot.dim);
});

test('直达文章时重试继续搜索，旧索引下线则用新主页恢复搜索', articleTest, async (t) => {
	for (const status of [503, 404, 410]) {
		let requests = 0;
		const p = await page(t, { intercept: async ({ name, route }) => {
			if (status === 410 && name === href) {
				await route.fulfill({ body: read(href.slice(1) + 'index.html'), contentType: 'text/html',
					headers: { ...headers, 'Referrer-Policy': 'no-referrer' } });
				return true;
			}
			if (name !== boot.indexURL || ++requests > 1) return;
			await route.fulfill({ status, body: 'unavailable' });
			return true;
		} }, href + '?frame=vault-echo');
		await p.read();
		await p.locator('#search-btn').click();
		await p.locator('#search-input').fill(article.title);
		await p.keyboard.press('Enter');
		if (status === 503) {
			await p.locator('#load-retry').click();
		} else {
			await p.waitForURL(base + '/?frame=vault-echo');
			if (status === 410) assert.equal(await p.evaluate(() => document.referrer), '');
		}
		await p.locator('.list[data-cat="search"]:not([hidden])[data-open="1"]:not([inert]) .block.active').waitFor();
		assert.equal(await p.locator('#search-input').inputValue(), article.title);
		assert.equal(await p.evaluate(() => JSON.parse(sessionStorage.getItem('home:v2')).q), article.title);
		assert.equal(p.requests.filter((path) => path === '/').length, status === 503 ? 0 : 1);
		assert.equal(await p.locator('#load-notice').isHidden(), true);
	}
});

test('失效的文章索引只跳转一次，主页仍然提供静态入口', articleTest, async (t) => {
	const p = await page(t, { intercept: async ({ name, route }) => {
		if (name !== boot.indexURL) return;
		await route.fulfill({ status: 404, body: 'missing' });
		return true;
	} }, href);
	await p.read();
	await p.locator('#reader-home').click();
	await p.locator('html.fallback #post-links').waitFor();
	assert.equal(p.requests.filter((path) => path === '/').length, 1);
	assert.equal(await p.locator('#post-links a').count(), posts.length);
});

test('嵌套折叠的锚点、展开状态和阅读位置随文章恢复，直达锚点优先', articleTest, async (t) => {
	const content = '<a id="jump" href="#fold-target">跳转</a>' +
		'<details class="fold" id="start-open" open><summary>初始展开</summary><div class="fold-body"><p>正文</p></div></details>' +
		'<p>上文</p>'.repeat(30) +
		'<details class="fold" id="outer"><summary>外层</summary><div class="fold-body">' +
		'<details class="fold" id="inner"><summary>内层</summary><div class="fold-body">' +
		'<p>前</p>'.repeat(15) + '<h2 id="fold-target">嵌套标题</h2>' + '<p>后</p>'.repeat(35) +
		'</div></details></div></details><p>下文</p>';
	for (const width of [390, 1366]) {
		const p = await page(t, { width, height: 750, intercept: async ({ name, route, file }) => {
			if (name !== href) return;
			const body = readFileSync(file, 'utf8').replace(/(<div class="prose doc-body[^"]*">)/, '$1' + content);
			await route.fulfill({ body, headers, contentType: 'text/html' });
			return true;
		} }, href);
		const check = async () => {
			await p.read();
			await p.evaluate(() => document.fonts.ready);
			await p.locator('#outer[open] #inner[open] #fold-target').waitFor();
			await p.waitForFunction(() => {
				const h = document.querySelector('#fold-target').getBoundingClientRect();
				const r = document.querySelector('#reader').getBoundingClientRect();
				return h.top >= r.top && h.bottom <= r.bottom;
			});
			assert.equal(await p.locator('.toc-item[href="#fold-target"]').count(), 1);
		};
		await p.read();
		await p.locator('#start-open summary').click();
		await p.locator('#start-open:not([open])').waitFor();
		await p.locator('#jump').click();
		await check();
		assert.equal(new URL(p.url()).hash, '');
		await p.reload();
		await check();
		assert.ok(await p.locator('#start-open:not([open])').count());
		await p.locator('#reader-home').click();
		await p.ready();
		await p.open(href + '#fold-target');
		await check();
	}
});

test('缩放滚轮和多指手势不导航，单指上滑仍能选择文章', { skip: posts.filter((post) => post.slug !== 'about').length < 2 }, async (t) => {
	const p = await page(t, { home: true, width: 390, height: 844 });
	await p.ready();
	const selected = () => p.active.getAttribute('href');
	const first = await selected();
	for (const key of ['ctrlKey', 'metaKey']) {
		await p.locator('#stage').dispatchEvent('wheel', { bubbles: true, deltaY: 110, [key]: true });
		assert.equal(await selected(), first);
	}
	const swipe = (multi) => p.evaluate((multi) => {
		const target = document.querySelector('#stage');
		const touch = (identifier, clientY) => new Touch({ target, identifier, clientY, clientX: 130 });
		const event = (type, touches, changedTouches) => target.dispatchEvent(new TouchEvent(type, { bubbles: true, touches, changedTouches }));
		const a = touch(1, 420), b = touch(2, 300), c = touch(1, 180);
		event('touchstart', [a], [a]);
		if (multi) {
			event('touchstart', [a, b], [b]);
			event('touchend', [c], [b]);
		}
		event('touchend', [], [c]);
	}, multi);
	await swipe(true);
	assert.equal(await selected(), first);
	await swipe(false);
	assert.notEqual(await selected(), first);
});

test('鼠标停留在台词或出处时暂停，移开后继续，返回入口只有文字', { skip: boot.slides.length < 2 }, async (t) => {
	const p = await page(t, { reduce: false, intercept: async ({ name, route, file }) => {
		if (name !== '/') return;
		const body = readFileSync(file, 'utf8').replace(/"interval":\d+/, '"interval":550')
			.replace(/"speed":[\d.]+/, '"speed":10').replace(/"coverSpeed":[\d.]+/, '"coverSpeed":10');
		await route.fulfill({ body, headers, contentType: 'text/html' });
		return true;
	} });
	await p.cover();
	const slide = () => p.evaluate(() => JSON.parse(sessionStorage.getItem('home:v2')).slide);
	// 模拟下一张图解码很慢。自动切图已经开始等待时，悬停仍应让当前台词留在原位。
	await p.evaluate(() => {
		const decode = HTMLImageElement.prototype.decode;
		HTMLImageElement.prototype.decode = async function () {
			HTMLImageElement.prototype.decode = decode;
			await new Promise((resolve) => { window.resumeDecode = resolve; });
			return decode.call(this);
		};
	});
	await p.waitForFunction(() => !!window.resumeDecode);
	const quote = p.locator('#line:visible, #source:visible').first();
	if (await quote.count()) await quote.hover();
	await p.evaluate(() => window.resumeDecode());
	for (const selector of ['#line', '#source']) {
		const target = p.locator(selector);
		if (!await target.isVisible()) continue;
		await target.hover();
		await p.waitForTimeout(900);
		assert.equal(await slide(), 0);
	}
	if (await quote.count()) {
		await p.keyboard.press('ArrowRight');
		await p.waitForFunction(() => JSON.parse(sessionStorage.getItem('home:v2')).slide === 1);
		await p.cover();
	}
	const expected = ((await slide()) + 1) % boot.slides.length;
	await p.mouse.move(640, 120);
	await p.waitForFunction((expected) => JSON.parse(sessionStorage.getItem('home:v2')).slide === expected, expected);
	await p.keyboard.press('Enter');
	await p.ready();
	assert.equal(await p.locator('.reader-home svg').count(), 0);
	assert.equal(await p.locator('#back-cover').innerText(), '回到封面');
	await p.setViewportSize({ width: 390, height: 844 });
	assert.equal(await p.locator('#back-cover').innerText(), '封面');
	const box = await p.locator('#back-cover').boundingBox();
	assert.ok(box.width >= 44 && box.height >= 44);
});
