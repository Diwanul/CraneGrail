// 直接用构建产物和实际 CSP，应答仅限模拟站点本身。无需起服务器。
import { readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

export const base = 'https://blog.test';
const dist = fileURLToPath(new URL('../dist/', import.meta.url));
export const read = (path) => readFileSync(resolve(dist, path), 'utf8');
export const boot = JSON.parse(read('index.html').match(/id="boot"[^>]*>(.*?)<\/script>/s)[1]);
export const { posts } = JSON.parse(read(boot.indexURL.slice(1)));
export const article = posts.find((p) => p.slug !== 'about');
export const headers = JSON.parse(read('staticwebapp.config.json')).globalHeaders;
export const launch = () => chromium.launch(process.env.CHROME_PATH
	? { executablePath: process.env.CHROME_PATH }
	: { channel: process.env.CHROME_CHANNEL || 'chrome' });

export async function makePage(browser, {
	width = 1366, height = 810, reduce = true, timezoneId = 'Asia/Shanghai', js = true, home = false,
	slide = 0, mobile = width < 721, intercept, dpr = 1, selected,
} = {}) {
	const p = await browser.newPage({
		viewport: { width, height }, deviceScaleFactor: dpr, isMobile: mobile, hasTouch: mobile,
		javaScriptEnabled: js, timezoneId, reducedMotion: reduce ? 'reduce' : 'no-preference',
	});
	p.setDefaultTimeout(8500);
	p.errors = [];
	p.on('pageerror', (e) => p.errors.push(e.message));
	p.requests = [];
	await p.route('**/*', async (route) => {
		const req = route.request();
		const url = new URL(req.url());
		const name = decodeURIComponent(url.pathname);
		const file = resolve(dist, '.' + name + (name.endsWith('/') ? 'index.html' : ''));
		if (url.origin !== base || !file.startsWith(resolve(dist) + sep)) return route.abort();
		p.requests.push(name);
		if (await intercept?.({ route, req, name, file })) return;
		await route.fulfill({ path: file, headers });
	});
	await p.addInitScript(({ home, slide, count, selected }) => {
		if (!sessionStorage.getItem('cover:deck')) {
			sessionStorage.setItem('cover:deck', JSON.stringify(Array.from({ length: count }, (_, i) => (i + slide) % count)));
		}
		if (home && !sessionStorage.getItem('home:v2')) {
			sessionStorage.setItem('home:v2', JSON.stringify({ cat: 'latest', sel: { latest: selected }, q: '', slide }));
		}
	}, { home, slide, count: boot.slides.length, selected });
	p.open = async (path = '/') => {
		await p.goto(base + path, { waitUntil: 'domcontentloaded' });
		if (home && path === '/') await p.reload({ waitUntil: 'domcontentloaded' });
	};
	p.ready = () => p.waitForSelector('html.show-home:not(.reading) #home:not([inert]) .list:not([hidden])[data-open="1"]:not([inert])');
	p.read = () => p.waitForSelector('html.show-home.reading #reader:not([inert]) .reader-doc');
	p.cover = () => p.waitForSelector('html[data-stage="cover"] #next[tabindex="0"]');
	p.active = p.locator('.list:not([hidden]) .block.active a');
	return p;
}
