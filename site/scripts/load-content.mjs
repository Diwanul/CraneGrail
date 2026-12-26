#!/usr/bin/env node
// 内容层的唯一入口：找到内容目录 → 读 site.json → 与默认值合并 → 拷资源 → 生成 src/site.generated.ts。
//
// 内容目录（文章、配置、图片）与代码完全分离，查找顺序：
//   1. 环境变量 CONTENT_DIR（相对仓库根，或绝对路径）
//   2. 仓库根的 content/（gitignore，放你自己的东西）
//   3. 仓库根的 content.example/（进仓库，让别人 clone 下来就能跑）
//
// 默认值规则：可选项（链接、置顶、封面、邮箱…）不填就是「没有」；
// 必需项（名字、尺寸、动画速度…）不填给一个合理的默认。
//
// 所有文字都可以写中英两个版本：{ "zh": "…", "en": "…" }；只写一个字符串 = 两种语言相同。
// 某个版本缺省（不写或写 null）时用另一个版本；写空字符串 "" 表示这个语言下就是留空。
//
// 由 npm run dev / check / build 自动调用；单独跑：node scripts/load-content.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { scanPosts } from './posts.mjs';

const SITE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO = path.resolve(SITE, '..');
const GENERATED = path.join(SITE, 'src', 'site.generated.ts');
const ASSETS_OUT = path.join(SITE, 'src', 'content-assets');
const PUBLIC_OUT = path.join(SITE, 'public', 'site');

// ---------- 默认值 ----------

export const DEFAULTS = {
	site: {
		author: 'Author',
		title: 'Blog',
		description: '',
		/** 默认语言（zh-CN / en …）。访客在主页右上角切换后以访客的选择为准 */
		lang: 'zh-CN',
		url: 'http://localhost:4321',
	},
	/** 头像，相对内容目录。null = 用内置占位头像 */
	avatar: null,
	/** 浏览器标签页图标，相对内容目录。null = 内置图标 */
	favicon: null,
	/**
	 * 分类，按顺序排在主页底部。null = 只有特殊分类 + 文章里出现过的分类（按首次出现顺序）。
	 * 特殊分类没写会自动补上：pinned（置顶）在最前、latest（最新）其次、other（其他）在最后。
	 * id 写 search 的那一项只用来改「搜索」分类的名字和图标，它只在搜索之后才出现。
	 */
	categories: null,
	/** 「置顶」分类里的文章 slug，按这里的顺序排 */
	pinned: [],
	/** About 卷首头像下方的一排图标链接：[{ label, href, icon? }]。icon 不写按网址猜（github / x / bilibili / zhihu / weibo / steam / youtube / instagram / netease / rss / email / link） */
	links: [],
	/** /about/ 正文后的友链，按配置顺序显示。 */
	friends: [],
	/**
	 * About 卷首（文章 frontmatter 写 layout: about 时）：两侧名字上方竖着一串称号，下方一句座右铭。
	 * blog.motto 不写就用 site.description。
	 */
	about: {
		author: { titles: [], motto: '' },
		blog: { titles: [], motto: null },
	},
	/** 邮箱拆成两半，页面上运行时才拼起来。null = 不显示 */
	email: null,
	/**
	 * 字体。四个路径相对内容目录（商业字体放 content/ 里，不进仓库）；不写就按文件名在 assets/fonts/ 里找，
	 * 找不到用系统衬线体。字号单位 px。
	 */
	fonts: {
		titleZh: null,
		titleEn: null,
		bodyZh: null,
		bodyEn: null,
		titleSize: 24,
		bodySize: 16,
		lineSize: 25,
		categorySize: 20,
	},
	/** 主页最下方的版权行。null = 「© 年份 作者」；"" = 不显示 */
	copyright: null,
	cover: {
		/** [{ image, text, source?, zoom? }]。空 = 不要封面，直接进主页 */
		slides: [],
		/** 每张停留多久（毫秒） */
		interval: 7000,
		/** 切换幻灯片动画的速度倍率（背景、对话框、台词），乘在 motion.speed 上 */
		speed: 2,
		/** 进入主页后背景保留的亮度，0 = 全黑，1 = 不变暗 */
		dim: 0.23,
	},
	/** 电脑端尺寸（像素）；内容在一条 1360px 宽的居中栏里。手机端（≤ 720px 宽）用内置的紧凑布局 */
	layout: {
		bannerHeight: 84,
		avatarSize: 56,
		/** 文章卡片的最大宽度；实际宽度还受两侧留白限制 */
		blockWidth: 1040,
		blockHeight: 152,
		blockGap: 26,
		activeScale: 1.06,
		railWidth: 2,
		categoryWidth: 196,
		categoryHeight: 60,
		categoryGap: 30,
		categoryActiveScale: 1.32,
	},
	motion: {
		/** 所有动画的速度倍率。2 = 快一倍；系统开了「减少动态效果」时一律跳过动画 */
		speed: 1,
	},
	/** 本地预览（preview.mjs）用 */
	preview: {
		port: 4321,
		host: '127.0.0.1',
		/** 起来后自动打开浏览器 */
		open: true,
	},
	/**
	 * 上传目标（upload.mjs）用。null = 没配，upload.mjs 会拒绝执行。
	 * { provider: 'azure-swa', resourceGroup, staticWebApp, environment?: 'production', check?: true }
	 */
	upload: null,
};

/** 特殊分类的默认名字 */
const SPECIAL = {
	pinned: { zh: '置顶', en: 'Pinned' },
	latest: { zh: '最新', en: 'Latest' },
	other: { zh: '其他', en: 'Other' },
	search: { zh: '搜索', en: 'Search' },
};

/** 链接图标：按网址猜内置图标名 */
function guessIcon(href) {
	const h = String(href).toLowerCase();
	if (h.startsWith('mailto:')) return 'email';
	for (const [k, re] of [
		['github', /github\.com/],
		['x', /(^|\/\/|\.)(x|twitter)\.com/],
		['bilibili', /bilibili\.com|b23\.tv/],
		['zhihu', /zhihu\.com/],
		['weibo', /weibo\.(com|cn)/],
		['steam', /steam(community|powered)\.com/],
		['youtube', /youtube\.com|youtu\.be/],
		['instagram', /instagram\.com|instagr\.am/],
		['netease', /music\.163\.com|163cn\.tv/],
		['rss', /rss|atom|\.xml($|\?)/],
	])
		if (re.test(h)) return k;
	return 'link';
}

// ---------- 内容目录 ----------

export function resolveContentDir() {
	const env = process.env.CONTENT_DIR;
	if (env) {
		const dir = path.resolve(REPO, env);
		if (!fs.existsSync(dir)) throw new Error(`CONTENT_DIR 指向的目录不存在：${dir}`);
		return { dir, isExample: dir === path.join(REPO, 'content.example') };
	}
	const real = path.join(REPO, 'content');
	if (fs.existsSync(real)) return { dir: real, isExample: false };
	return { dir: path.join(REPO, 'content.example'), isExample: true };
}

// ---------- 合并与校验 ----------

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** 深合并：对象逐键合并，数组与标量整体替换，null/undefined 落回默认。 */
function merge(def, user) {
	if (user === undefined || user === null) return structuredClone(def);
	if (isObj(def) && isObj(user)) {
		const out = {};
		for (const k of new Set([...Object.keys(def), ...Object.keys(user)])) {
			if (k.startsWith('_')) continue;
			out[k] = k in def ? merge(def[k], user[k]) : user[k];
		}
		return out;
	}
	return user;
}

// ---------- 双语文字 ----------

const has = (v) => v !== undefined && v !== null;
const isLoc = (v) => isObj(v) && ('zh' in v || 'en' in v);

/**
 * 文字 → { zh, en }。字符串两种语言共用；对象里缺省（undefined / null）的版本用另一个，
 * 空字符串是有意的留空，原样保留。两个都没有就用 def。
 */
export function loc(v, def = '') {
	if (isLoc(v)) {
		const zh = has(v.zh) ? String(v.zh) : has(v.en) ? String(v.en) : def;
		const en = has(v.en) ? String(v.en) : has(v.zh) ? String(v.zh) : def;
		return { zh, en };
	}
	if (!has(v)) return { zh: def, en: def };
	return { zh: String(v), en: String(v) };
}

/**
 * 台词 → { body: {zh,en}, source: {work: {zh,en}, character: {zh,en}} }。
 * text 可以是一段文字，也可以是 [正文, 作品, 角色]；每一段、或者整个 text 都可以写成 { zh, en }。
 * 也可以把出处单独写在 source: { work, character } 里。
 */
function line(text, source) {
	const split = (value) => (Array.isArray(value) ? value : [value]);
	const part = (index) => isLoc(text)
		? loc({ zh: split(text.zh)[index], en: split(text.en)[index] })
		: loc(split(text)[index]);
	const body = part(0);
	let work = part(1);
	let character = part(2);
	if (has(source)) {
		const structured = isObj(source) && !isLoc(source);
		work = loc(structured ? source.work : source);
		character = loc(structured ? source.character : undefined);
	}
	return { body, source: { work, character } };
}

const warnings = [];
const warn = (m) => warnings.push(m);

function num(obj, key, def, min, max) {
	const v = obj[key];
	if (typeof v !== 'number' || !Number.isFinite(v)) {
		if (v !== undefined) warn(`${key} 不是数字（${JSON.stringify(v)}），已用默认值 ${def}`);
		obj[key] = def;
		return;
	}
	obj[key] = Math.min(max, Math.max(min, v));
}

function normalize(cfg, contentDir, published) {
	const L = cfg.layout;
	const D = DEFAULTS.layout;
	num(L, 'bannerHeight', D.bannerHeight, 40, 200);
	num(L, 'avatarSize', D.avatarSize, 20, 160);
	num(L, 'blockWidth', D.blockWidth, 240, 1600);
	num(L, 'blockHeight', D.blockHeight, 48, 400);
	// 忽略旧版 site.json 里的文章缩略图设置，避免写入生成的 SiteConfig。
	delete L.blockImageRatio;
	num(L, 'blockGap', D.blockGap, 0, 80);
	num(L, 'activeScale', D.activeScale, 1, 1.5);
	num(L, 'railWidth', D.railWidth, 0, 12);
	num(L, 'categoryWidth', D.categoryWidth, 40, 400);
	num(L, 'categoryHeight', D.categoryHeight, 24, 200);
	num(L, 'categoryGap', D.categoryGap, 0, 80);
	num(L, 'categoryActiveScale', D.categoryActiveScale, 1, 2);
	num(cfg.motion, 'speed', DEFAULTS.motion.speed, 0.1, 10);
	num(cfg.cover, 'interval', DEFAULTS.cover.interval, 1500, 120000);
	num(cfg.cover, 'speed', DEFAULTS.cover.speed, 0.1, 10);
	num(cfg.cover, 'dim', DEFAULTS.cover.dim, 0, 1);

	// 文字
	const S = cfg.site;
	S.author = loc(S.author, DEFAULTS.site.author);
	S.title = loc(S.title, DEFAULTS.site.title);
	S.description = loc(S.description);
	S.lang = String(S.lang || DEFAULTS.site.lang);
	// 英文模式已暂停：界面一律中文。site.lang 和各处的 { zh, en } 照常读入；恢复时换回下一行
	// cfg.defaultLang = /^en\b/i.test(S.lang) ? 'en' : 'zh';
	cfg.defaultLang = 'zh';

	// 分类：all 是旧名字，等同 latest
	const used = new Set(published.map(({ data }) => data.category).filter((id) => typeof id === 'string' && id));
	let cats = Array.isArray(cfg.categories)
		? cfg.categories.filter((c) => isObj(c) && typeof c.id === 'string' && c.id)
		: [...used].map((id) => ({ id }));
	cats = cats.map((c) => {
		const id = c.id === 'all' ? 'latest' : c.id;
		return { id, label: loc(has(c.label) ? c.label : (SPECIAL[id] ?? id)), icon: c.icon ?? null };
	});
	const seen = new Set();
	cats = cats.filter((c) => !seen.has(c.id) && seen.add(c.id));
	const search = cats.find((c) => c.id === 'search') ?? { id: 'search', label: SPECIAL.search, icon: null };
	cats = cats.filter((c) => c.id !== 'search');
	const special = (id) => ({ id, label: SPECIAL[id], icon: null });
	if (!seen.has('pinned')) cats.unshift(special('pinned'));
	if (!seen.has('latest')) cats.splice(cats.findIndex((c) => c.id === 'pinned') + 1, 0, special('latest'));
	if (!seen.has('other')) cats.push(special('other'));
	cfg.categories = cats;
	cfg.searchCategory = search;

	for (const id of used) {
		if (!cats.some((c) => c.id === id) || ['pinned', 'latest'].includes(id)) warn(`未配置文章分类「${id}」，已归入「其他」`);
	}
	const slugs = new Set(published.map((p) => p.slug));
	const pinned = new Set();
	for (const value of Array.isArray(cfg.pinned) ? cfg.pinned : []) {
		const slug = typeof value === 'string' ? value.trim() : '';
		if (!slug) continue;
		if (!slugs.has(slug)) warn(`置顶「${slug}」没有对应的已发布文章，已忽略`);
		else if (pinned.has(slug)) warn(`置顶「${slug}」重复，已保留第一项`);
		else pinned.add(slug);
	}
	cfg.pinned = [...pinned];
	// 空地址只在配置里占位，不生成链接、图标或动画位置。
	const trimText = (value) => typeof value === 'string' ? value.trim() : '';
	const links = Array.isArray(cfg.links) ? cfg.links : [];
	cfg.links = links.flatMap((link) => {
		const href = trimText(link?.href);
		if (!href) return [];
		return [{ label: loc(link.label, href), href, icon: trimText(link.icon) || guessIcon(href) }];
	});
	const user = trimText(cfg.email?.user);
	const domain = trimText(cfg.email?.domain);
	cfg.email = user && domain ? { user, domain } : null;
	const side = (v, motto) => ({
		titles: Array.isArray(v?.titles) ? v.titles.filter(has).map((x) => loc(x)) : has(v?.titles) ? [loc(v.titles)] : [],
		motto: has(v?.motto) ? loc(v.motto) : motto,
	});
	cfg.about = { author: side(cfg.about?.author, loc('')), blog: side(cfg.about?.blog, S.description) };
	cfg.copyright = has(cfg.copyright) ? loc(cfg.copyright) : null;
	const F = cfg.fonts;
	for (const k of ['titleZh', 'titleEn', 'bodyZh', 'bodyEn']) F[k] = typeof F[k] === 'string' && F[k] ? F[k] : null;
	num(F, 'titleSize', DEFAULTS.fonts.titleSize, 10, 72);
	num(F, 'bodySize', DEFAULTS.fonts.bodySize, 10, 40);
	num(F, 'lineSize', DEFAULTS.fonts.lineSize, 10, 60);
	num(F, 'categorySize', DEFAULTS.fonts.categorySize, 10, 60);
	cfg.cover.slides = Array.isArray(cfg.cover.slides)
		? cfg.cover.slides.filter((s) => isObj(s) && s.image).map((s) => {
				num(s, 'zoom', 1, 1, 3);
				return { image: String(s.image), zoom: s.zoom, ...line(s.text, s.source) };
			})
		: [];
	delete cfg.clock; // 时钟已经换成了语言切换

	// 引用到的资源必须在 assets/ 下，且确实存在
	const checkAsset = (p, what, favicon = false) => {
		if (!p) return null;
		const rel = String(p).replace(/^\.?\//, '');
		if (!rel.startsWith('assets/') || rel.includes('\\') || rel.split('/').some((part) => !part || part.startsWith('.'))) {
			warn(`${what}「${p}」必须放在内容目录的 assets/ 下，已忽略`);
			return null;
		}
		if (!fs.statSync(path.join(contentDir, rel), { throwIfNoEntry: false })?.isFile()) {
			warn(`${what}「${p}」不存在，已忽略`);
			return null;
		}
		if (!favicon && !/\.(png|jpe?g|webp|avif|gif|svg)$/i.test(rel)) {
			warn(`${what}「${p}」不是支持的图片格式，已忽略`);
			return null;
		}
		return rel;
	};
	cfg.avatar = checkAsset(cfg.avatar, '头像');
	cfg.favicon = checkAsset(cfg.favicon, '图标', true);
	for (const c of [...cfg.categories, cfg.searchCategory, ...cfg.links]) {
		if (typeof c.icon === 'string' && /^(?:\.?\/)?assets\//.test(c.icon)) c.icon = checkAsset(c.icon, '图标') ?? 'generic';
	}
	cfg.cover.slides = cfg.cover.slides
		.map((s) => ({ ...s, image: checkAsset(s.image, '封面图') }))
		.filter((s) => s.image);

	// 友链以完整网址去重，保留同一域名下的不同站点。只使用本站托管的头像。
	const friends = Array.isArray(cfg.friends) ? cfg.friends : [];
	const friendUrls = new Set();
	const friendText = (value, fallback = '') => {
		if (!isLoc(value)) return loc(trimText(value) || fallback);
		return {
			zh: trimText(value.zh ?? value.en) || fallback,
			en: trimText(value.en ?? value.zh) || fallback,
		};
	};
	cfg.friends = friends.flatMap((friend, i) => {
		const href = trimText(friend?.href);
		if (!href) return [];
		const url = URL.parse(href);
		if (!url || !/^https?:\/\/[^/]/i.test(href) || /[\s\\]/.test(href) || url.username || url.password) {
			warn(`第 ${i + 1} 条友链需要完整的 HTTP(S) 网址，已忽略`);
			return [];
		}
		if (friendUrls.has(url.href)) return [];
		friendUrls.add(url.href);
		return [{
			name: friendText(friend.name, url.hostname),
			href: url.href,
			description: friendText(friend.description),
			avatar: checkAsset(trimText(friend.avatar), `第 ${i + 1} 条友链的头像`),
		}];
	});
	cfg.site.url = String(cfg.site.url).replace(/\/+$/, '');

	num(cfg.preview, 'port', DEFAULTS.preview.port, 1, 65535);
	cfg.preview.host = String(cfg.preview.host || DEFAULTS.preview.host);
	cfg.preview.open = cfg.preview.open !== false;

	// 旧写法 deploy.azure 自动换成 upload
	if (!cfg.upload && isObj(cfg.deploy) && isObj(cfg.deploy.azure)) {
		cfg.upload = { provider: 'azure-swa', ...cfg.deploy.azure };
	}
	delete cfg.deploy;
	if (isObj(cfg.upload)) {
		cfg.upload = { provider: 'azure-swa', environment: 'production', check: true, ...cfg.upload };
		cfg.upload.provider = String(cfg.upload.provider);
	} else cfg.upload = null;
	return cfg;
}

// ---------- 资源 ----------

/** 只同步配置实际使用的图片。用字节比较识别恢复备份、切换内容目录等同尺寸旧时间戳的替换。 */
export function syncImages({ config, contentDir, posts: { published } }, dest = ASSETS_OUT) {
	// 只属于草稿的分类会从导航栏隐藏，分类图片也不应进入打包目录。
	const ordinary = new Set(config.categories.map((c) => c.id).filter((id) => !['pinned', 'latest'].includes(id)));
	const visible = new Set(published.map(({ data }) => ordinary.has(data.category) ? data.category : 'other'));
	if (!published.length || published.some((p) => p.slug !== 'about')) visible.add('latest');
	if (config.pinned.length) visible.add('pinned');
	const categories = config.categories.filter((c) => visible.has(c.id));
	const aboutHead = !published.some((p) => p.slug === 'about') || published.some((p) => p.data.layout === 'about');
	const images = new Set([
		config.avatar,
		...config.cover.slides.map((s) => s.image),
		...config.friends.map((f) => f.avatar),
		...[...categories, config.searchCategory, ...(aboutHead ? config.links : [])].map((c) => c.icon),
	].filter((p) => typeof p === 'string' && p.startsWith('assets/')));
	const keep = new Set([...images].map((p) => p.slice('assets/'.length)));
	function prune(dir, prefix = '') {
		for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
			const rel = prefix + entry.name;
			const file = path.join(dir, entry.name);
			if (entry.isDirectory()) {
				prune(file, rel + '/');
				if (!fs.readdirSync(file).length) fs.rmdirSync(file);
			} else if (!keep.has(rel) || entry.isSymbolicLink()) fs.unlinkSync(file);
		}
	}
	fs.mkdirSync(dest, { recursive: true });
	prune(dest);
	for (const rel of keep) {
		const file = path.join(dest, rel);
		const bytes = fs.readFileSync(path.join(contentDir, 'assets', rel));
		if (fs.existsSync(file) && bytes.equals(fs.readFileSync(file))) continue;
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(file, bytes);
	}
}

// ---------- 主流程 ----------

export function loadContent() {
	warnings.length = 0;
	const { dir, isExample } = resolveContentDir();
	const file = path.join(dir, 'site.json');
	let user = {};
	if (fs.existsSync(file)) {
		try {
			user = JSON.parse(fs.readFileSync(file, 'utf8'));
		} catch (e) {
			throw new Error(`${file} 不是合法的 JSON：${e.message}`);
		}
	}
	const posts = scanPosts(path.join(dir, 'posts'));
	const config = normalize(merge(DEFAULTS, user), dir, posts.published);
	return { contentDir: dir, isExample, config, posts, warnings: [...warnings] };
}

export function generate(content = loadContent(), covers = {}) {
	const { contentDir, isExample, config, warnings: w } = content;

	// assets/ 拷进 src/，让 Astro 能对封面图、头像做 webp 优化
	syncImages(content);

	// favicon 不走图片管线，直接放 public/
	fs.rmSync(PUBLIC_OUT, { recursive: true, force: true });
	let faviconHref = '/favicon.svg';
	if (config.favicon) {
		fs.mkdirSync(PUBLIC_OUT, { recursive: true });
		const name = 'favicon' + path.extname(config.favicon);
		fs.copyFileSync(path.join(contentDir, config.favicon), path.join(PUBLIC_OUT, name));
		faviconHref = `/site/${name}`;
	}
	const coverWebp = {};
	for (const [image, { file, src, bytes }] of Object.entries(covers)) {
		const dest = path.join(PUBLIC_OUT, 'covers', path.basename(src));
		fs.mkdirSync(path.dirname(dest), { recursive: true });
		fs.copyFileSync(file, dest);
		coverWebp[image] = { src, bytes };
	}

	// 上传与预览的配置只给根目录脚本用，不进页面
	const { upload, preview, ...pageConfig } = config;

	const body = `// 由 scripts/load-content.mjs 自动生成，别手改。改内容目录里的 site.json。
// 本文件已 gitignore。

import type { SiteConfig } from './lib/config-types';

export const isExampleContent = ${isExample};
export const postsDirHref = ${JSON.stringify(pathToFileURL(path.join(contentDir, 'posts')).href + '/')};
export const faviconHref = ${JSON.stringify(faviconHref)};
export const coverWebp: Record<string, { src: string; bytes: number }> = ${JSON.stringify(coverWebp)};

const config: SiteConfig = ${JSON.stringify(pageConfig, null, '\t')};

export default config;
`;
	const prev = fs.existsSync(GENERATED) ? fs.readFileSync(GENERATED, 'utf8') : null;
	if (prev !== body) fs.writeFileSync(GENERATED, body);

	const rel = path.relative(REPO, contentDir) || contentDir;
	console.log(`  内容目录：${rel}${isExample ? '（示例内容——建一个 content/ 换成你自己的）' : ''}`);
	const { published, drafts } = content.posts;
	console.log(`  已检查 ${published.length} 个页面的文章地址，跳过 ${drafts} 篇草稿，有效置顶 ${config.pinned.length} 篇`);
	for (const m of w) console.warn(`  ⚠️  ${m}`);
	return { contentDir, isExample, config };
}

/** generate() + 裁字体（字体要读全部文章，异步） */
export async function generateAll() {
	const content = loadContent();
	const { buildCovers } = await import('./build-covers.mjs');
	const covers = await buildCovers(content.contentDir, SITE, content.config.cover.slides);
	const r = generate(content, covers);
	const { buildFonts } = await import('./build-fonts.mjs');
	await buildFonts(r.contentDir, SITE, r.config.fonts, r.config, content.posts.published);
	return r;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	await generateAll();
}
