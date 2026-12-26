import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import sax from 'sax';

export function readBoot(html) {
	const match = html.match(/<script[^>]+id="boot"[^>]*>(.*?)<\/script>/s);
	if (!match) throw new Error('找不到站点启动数据');
	return JSON.parse(match[1]);
}

// 严格解析 XML，只保留验证要用的字段，不复制全文。
function readFeed(xml) {
	const parser = sax.parser(true, { strictEntities: true });
	parser.onerror = (error) => { throw error; };
	const channel = { link: '', items: [] };
	const stack = [];
	let text = '';
	parser.onopentag = ({ name }) => {
		stack.push(name);
		text = '';
		if (stack.join('/') === 'rss/channel/item') channel.items.push({});
	};
	parser.ontext = parser.oncdata = (value) => { text += value; };
	parser.onclosetag = (name) => {
		stack.pop();
		const parent = stack.join('/');
		if (parent === 'rss/channel' && name === 'link') channel.link = text.trim();
		if (parent === 'rss/channel/item' && ['link', 'title', 'pubDate'].includes(name)) channel.items.at(-1)[name] = text.trim();
		text = '';
	};
	try {
		parser.write(xml).close();
		if (stack.length) throw new Error('缺少结束标签 ' + stack.at(-1));
	} catch (err) {
		throw new Error('RSS 格式错误 ' + err.message);
	}
	return channel;
}

/** 上传前以源文件为准，避免只在已经缺文章的索引和 RSS 之间互相校验。 */
export function checkPublication(content, home, index, xml) {
	const { config, posts: { published } } = content;
	const origin = new URL('/', config.site.url).href;
	if (home.home.url !== origin) throw new Error('产物域名与 site.url 不一致');
	const expected = new Map(published.map(({ slug, data }) => [slug, data]));
	const actual = index.posts.map(({ slug }) => slug);
	if (actual.length !== expected.size || new Set(actual).size !== actual.length || actual.some((slug) => !expected.has(slug))) {
		throw new Error('索引与已发布文章清单不一致，请检查缺失、重复或多余的地址');
	}
	if (JSON.stringify(index.pinned) !== JSON.stringify(config.pinned)) throw new Error('置顶顺序与配置不一致');
	const { link, items } = readFeed(xml);
	if (link !== origin) throw new Error('RSS 站点地址与 site.url 不一致');
	const articles = actual.filter((slug) => slug !== 'about');
	if (items.length !== articles.length) throw new Error('RSS 文章数量与发布清单不一致');
	for (const [i, slug] of articles.entries()) {
		const link = new URL('/' + slug + '/', origin).href;
		const item = items[i];
		const post = expected.get(slug);
		if (item.link !== link || !item.title || item.title !== post.title.trim() ||
			Date.parse(item.pubDate) !== Math.floor(new Date(post.pubDate).getTime() / 1000) * 1000) {
			throw new Error('RSS 条目缺失或地址、标题、发布日期与源文件不符 ' + slug);
		}
	}
	return articles.length;
}

/** 生产域名必须属于当前应用。令牌部署没有 Azure 查询权限时可独立指定预期域名。 */
export function checkTarget(url, { expectedHost, hosts } = {}) {
	const site = new URL(url);
	if (site.protocol !== 'https:' || site.pathname !== '/' || site.search || site.hash || site.username || site.password ||
		site.port || /(^|\.)(localhost|example\.(com|org|net))$/.test(site.hostname)) {
		throw new Error('请把 site.url 设置为正式站点的 HTTPS 根地址');
	}
	if (expectedHost && site.hostname !== expectedHost.trim().toLowerCase()) {
		throw new Error('site.url 与预期域名不符 ' + expectedHost);
	}
	if (hosts && !hosts.some((host) => host.toLowerCase() === site.hostname)) {
		throw new Error('域名 ' + site.hostname + ' 未绑定到所选 Azure 应用，请检查内容目录和上传目标');
	}
	return site.origin;
}

/** 只在上传成功后访问刚部署的站点。避免把旧缓存和返回 200 的错误页当作上线成功。 */
export async function verifyDeployment(origin, dist, { request = fetch, attempts = 5, delay = 3000 } = {}) {
	const read = (path) => readFileSync(join(dist, path), 'utf8');
	const html = read('index.html');
	const boot = readBoot(html);
	const index = read(boot.indexURL.slice(1));
	const slug = JSON.parse(index).posts.find((post) => post.slug !== 'about')?.slug ?? 'about';
	const rss = read('rss.xml');
	const assets = [...html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="(\/_astro\/[^"]+\.(?:js|css))"/g)].map((m) => m[1]);
	async function get(path) {
		const url = new URL(path, origin);
		const res = await request(url, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
		if (!res.ok) throw new Error(path + ' HTTP ' + res.status);
		if (res.url && new URL(res.url).origin !== url.origin) throw new Error(path + ' 跳转到了其他域名');
		return res.text();
	}
	for (let i = 1; i <= attempts; i++) {
		try {
			const home = await get('/');
			const current = readBoot(home);
			if (JSON.stringify(current) !== JSON.stringify(boot) || assets.some((asset) => !home.includes(asset))) {
				throw new Error('首页仍是旧版本或站点地址错误');
			}
			const [catalog, page, feed] = await Promise.all([get(boot.indexURL), get('/' + slug + '/'), get('/rss.xml')]);
			if (catalog !== index) throw new Error('文章索引与本次构建不符');
			const article = readBoot(page);
			if (article.open !== slug || article.indexURL !== boot.indexURL || !page.includes('class="reader-doc')) {
				throw new Error('文章页异常 /' + slug + '/');
			}
			if (feed.trim() !== rss.trim()) throw new Error('RSS 与本次构建不符');
			return;
		} catch (err) {
			if (i === attempts) throw err;
			await new Promise((resolve) => setTimeout(resolve, delay));
		}
	}
}
